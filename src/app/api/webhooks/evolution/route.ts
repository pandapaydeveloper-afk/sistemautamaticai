import { NextResponse, type NextRequest } from "next/server";
import { processAdminMessage } from "@/modules/ai/adminAgent";
import { transcribeAudioBuffer } from "@/modules/ai/llm";
import { generateNahueReply } from "@/modules/ai/responder";
import {
  appendActivityLog,
  appendCustomerThreadExchange,
  completeIncomingReplyTurn,
  confirmPendingAdminPhone,
  findClubMemberByPhoneOrCode,
  findCustomerProfileByPhone,
  flushNahueStateToCloud,
  getCustomerThreadTurns,
  isAuthorizedAdminPhone,
  isConfirmationForPendingAdmin,
  isCustomerPaused,
  normalizeInboundTimestampMs,
  recordCustomerInteraction,
  releaseIncomingReplyLock,
  syncNahueStateFromCloud,
  tryClaimIncomingReplyTurn,
} from "@/modules/ai/store";
import {
  getEvolutionApiConfig as getEvolutionConfig,
  sendEvolutionWhatsAppText as sendEvolutionText,
} from "@/modules/ai/whatsappSender";

export const maxDuration = 60;

interface EvolutionWebhookPayload {
  event?: string;
  instance?: string;
  apikey?: string;
  sender?: string;
  data?: {
    key?: {
      id?: string;
      remoteJid?: string;
      remoteJidAlt?: string;
      senderPn?: string;
      fromMe?: boolean;
      participant?: string;
    };
    pushName?: string;
    messageType?: string;
    messageTimestamp?: number | string;
    base64?: string;
    message?: {
      conversation?: string;
      extendedTextMessage?: { text?: string };
      imageMessage?: { caption?: string };
      videoMessage?: { caption?: string };
      audioMessage?: { mimetype?: string; seconds?: number; ptt?: boolean };
      base64?: string;
    };
  };
}

function extractPhoneFromJid(jid: string | undefined): string {
  if (!jid) return "";
  const raw = jid.split("@")[0] ?? "";
  return raw.replace(/\D/g, "");
}

async function fetchEvolutionAudioBase64(params: {
  url: string;
  apiKey: string;
  instance: string;
  key: NonNullable<NonNullable<EvolutionWebhookPayload["data"]>["key"]>;
}): Promise<{ base64: string; mimetype?: string } | null> {
  if (!params.url || !params.apiKey || !params.instance || !params.key.id) {
    return null;
  }
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    const res = await fetch(
      `${params.url}/chat/getBase64FromMediaMessage/${encodeURIComponent(params.instance)}`,
      {
        method: "POST",
        headers: {
          apikey: params.apiKey,
          "Content-Type": "application/json",
        },
        signal: controller.signal,
        body: JSON.stringify({
          message: { key: params.key },
          convertToMp4: false,
        }),
      },
    );
    clearTimeout(timeout);
    if (!res.ok) {
      console.error(
        "[Evolution Audio Fetch Error]",
        res.status,
        await res.text().catch(() => ""),
      );
      return null;
    }
    const data = (await res.json()) as { base64?: string; mimetype?: string };
    if (!data.base64) return null;
    return { base64: data.base64, mimetype: data.mimetype };
  } catch (err) {
    console.error("[Evolution Audio Fetch Exception]", err);
    return null;
  }
}

export async function GET() {
  const cfg = getEvolutionConfig();
  return NextResponse.json({
    ok: true,
    connector: "evolution_api",
    configured: Boolean(cfg.url && cfg.apiKey && cfg.instance),
    instance: cfg.instance || null,
  });
}

export async function POST(request: NextRequest) {
  const expectedSecret = process.env.EVOLUTION_WEBHOOK_SECRET?.trim();
  if (expectedSecret) {
    const { searchParams } = new URL(request.url);
    const provided =
      request.headers.get("x-evolution-secret")?.trim() ||
      searchParams.get("secret")?.trim() ||
      "";
    if (provided !== expectedSecret) {
      return NextResponse.json(
        { error: "Webhook secret inválido." },
        { status: 401 },
      );
    }
  }

  let payload: EvolutionWebhookPayload;
  try {
    payload = (await request.json()) as EvolutionWebhookPayload;
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }

  const eventName = (payload.event ?? "").toLowerCase();
  if (eventName && eventName !== "messages.upsert" && eventName !== "messages_upsert") {
    return NextResponse.json({ ok: true, ignored: true, reason: "event" });
  }

  const key = payload.data?.key;
  const message = payload.data?.message;
  if (!key || !message) {
    return NextResponse.json({ ok: true, ignored: true, reason: "no_message" });
  }

  // Evita bucles: ignorar mensajes propios, grupos y estados
  if (key.fromMe) {
    return NextResponse.json({ ok: true, ignored: true, reason: "from_me" });
  }
  const jid = key.remoteJid ?? "";
  if (jid.endsWith("@g.us") || jid === "status@broadcast") {
    return NextResponse.json({ ok: true, ignored: true, reason: "group_or_status" });
  }

  const fromPhone =
    extractPhoneFromJid(
      jid.endsWith("@lid")
        ? key.remoteJidAlt || key.senderPn || key.participant || jid
        : jid,
    ) ||
    extractPhoneFromJid(key.senderPn) ||
    extractPhoneFromJid(key.participant);

  if (!fromPhone) {
    return NextResponse.json({ ok: true, ignored: true, reason: "no_phone" });
  }

  const state = await syncNahueStateFromCloud();

  let textBody = (
    message.conversation ||
    message.extendedTextMessage?.text ||
    message.imageMessage?.caption ||
    message.videoMessage?.caption ||
    ""
  ).trim();

  // Condición anti-cascada: solo se habilita 1 respuesta cuando entra otro mensaje nuevo de la otra parte
  const turnClaim = await tryClaimIncomingReplyTurn({
    phone: fromPhone,
    messageId: key.id ? `evo:${key.id}` : null,
    messageTimestampMs: normalizeInboundTimestampMs(payload.data?.messageTimestamp),
    textFingerprint:
      textBody ||
      (message.audioMessage
        ? `audio:${message.audioMessage.mimetype || "ogg"}:${message.audioMessage.seconds ?? ""}`
        : null),
  });
  if (!turnClaim.allowed) {
    return NextResponse.json({
      ok: true,
      ignored: true,
      reason: turnClaim.reason ?? "awaiting_counterparty_reply",
    });
  }

  let turnCompleted = false;
  try {
    const evoCfg = getEvolutionConfig(payload.instance);
    const isAdmin = isAuthorizedAdminPhone(fromPhone, state.settings);

    let inputType: "text" | "audio" = "text";
    let transcript: string | undefined;

    if (!textBody && message.audioMessage) {
      inputType = "audio";
      let base64Audio = message.base64 || payload.data?.base64 || "";
      let mimeType = message.audioMessage.mimetype || "audio/ogg";

      if (!base64Audio) {
        const fetched = await fetchEvolutionAudioBase64({
          url: evoCfg.url,
          apiKey: evoCfg.apiKey,
          instance: evoCfg.instance,
          key,
        });
        if (fetched) {
          base64Audio = fetched.base64;
          if (fetched.mimetype) mimeType = fetched.mimetype;
        }
      }

      if (base64Audio) {
        const cleanB64 = base64Audio.replace(/^data:[^;]+;base64,/, "");
        const nodeBuf = Buffer.from(cleanB64, "base64");
        const arrayBuf = nodeBuf.buffer.slice(
          nodeBuf.byteOffset,
          nodeBuf.byteOffset + nodeBuf.byteLength,
        );
        const transcribed = await transcribeAudioBuffer({
          buffer: arrayBuf,
          mimeType,
          preferredProvider: state.settings.aiProvider,
        });
        if (transcribed?.text) {
          textBody = transcribed.text;
          transcript = transcribed.text;
        }
      }
    }

    if (!textBody) {
      if (isAdmin && message.audioMessage) {
        const errMsg =
          "Recibí tu audio, pero no pude transcribirlo. Activá 'Webhook Base64' en Evolution API o revisá tu saldo de OpenAI.";
        const sent = await sendEvolutionText({
          ...evoCfg,
          to: fromPhone,
          body: errMsg,
        });
        await completeIncomingReplyTurn({
          phone: fromPhone,
          lockToken: turnClaim.lockToken,
          sentMessageId: sent.sentMessageId,
        });
        turnCompleted = true;
        return NextResponse.json({ ok: true, mode: "admin", reply: errMsg });
      }
      return NextResponse.json({ ok: true, ignored: true, reason: "empty_text" });
    }

    // 0. Confirmación pendiente de nuevo número Administrador (desde el Panel de Nahuel)
    if (isConfirmationForPendingAdmin({ fromPhone, text: textBody })) {
      const confirmRes = confirmPendingAdminPhone({
        fromPhone,
        channel: "whatsapp",
      });
      const sent = await sendEvolutionText({
        ...evoCfg,
        to: fromPhone,
        body: confirmRes.reply,
      });
      await completeIncomingReplyTurn({
        phone: fromPhone,
        lockToken: turnClaim.lockToken,
        sentMessageId: sent.sentMessageId,
      });
      turnCompleted = true;
      return NextResponse.json({
        ok: true,
        connector: "evolution_api",
        mode: "admin_verification_confirmed",
        activatedPhone: confirmRes.activatedPhone,
        replied: sent.ok,
        historyCode: confirmRes.historyCode ?? null,
        preview: confirmRes.reply,
      });
    }

    // 1. Flujo Modo Administrador para Nahuel (funciona aunque botEnabled esté apagado)
    if (isAdmin) {
      const adminResult = await processAdminMessage({
        fromPhone,
        text: textBody,
        inputType,
        channel: "whatsapp",
        transcript,
      });

      appendActivityLog({
        channel: "whatsapp",
        role: "admin",
        fromPhone,
        inputType,
        userMessage: textBody.slice(0, 120),
        replyPreview: adminResult.reply.slice(0, 140),
        source: "admin_mode",
        needsHuman: false,
      });

      const sent = await sendEvolutionText({
        ...evoCfg,
        to: fromPhone,
        body: adminResult.reply,
      });
      await completeIncomingReplyTurn({
        phone: fromPhone,
        lockToken: turnClaim.lockToken,
        sentMessageId: sent.sentMessageId,
      });
      turnCompleted = true;

      return NextResponse.json({
        ok: true,
        connector: "evolution_api",
        mode: "admin",
        status: adminResult.status,
        replied: sent.ok,
        historyCode: adminResult.historyCode ?? null,
        preview: adminResult.reply,
      });
    }

    // 2. Bot apagado globalmente desde el Panel de Nahuel
    if (!state.settings.botEnabled) {
      appendActivityLog({
        channel: "whatsapp",
        role: "customer",
        fromPhone,
        inputType,
        userMessage: textBody.slice(0, 120),
        replyPreview: "[Bot apagado desde el panel de Nahuel — sin respuesta automática]",
        source: "admin_mode",
        needsHuman: true,
      });
      await flushNahueStateToCloud();
      return NextResponse.json({
        ok: true,
        connector: "evolution_api",
        botEnabled: false,
        replied: false,
      });
    }

    // 3. Cliente pausado puntualmente por Nahuel
    if (isCustomerPaused(fromPhone)) {
      appendActivityLog({
        channel: "whatsapp",
        role: "customer",
        fromPhone,
        inputType,
        userMessage: textBody.slice(0, 120),
        replyPreview: "[Chat pausado por administrador — sin respuesta automática]",
        source: "admin_mode",
        needsHuman: true,
      });
      await flushNahueStateToCloud();
      return NextResponse.json({
        ok: true,
        connector: "evolution_api",
        paused: true,
        replied: false,
      });
    }

    // 4. Respuesta automática al cliente con memoria conversacional + CRM + OpenAI + catálogo oficial de Andino
    const existingProfile = findCustomerProfileByPhone(fromPhone);
    const clubInfo = findClubMemberByPhoneOrCode({ phone: fromPhone });
    const pushName = payload.data?.pushName?.trim() || null;
    const knownName = existingProfile?.name || clubInfo?.member.name || pushName;
    const previousTurns = getCustomerThreadTurns(fromPhone);
    const appOrigin = (
      process.env.NEXT_PUBLIC_APP_URL?.trim() || new URL(request.url).origin
    ).replace(/\/+$/, "");
    const result = await generateNahueReply({
      messages: [...previousTurns, { role: "user", content: textBody }],
      settings: state.settings,
      faqs: state.faqs,
      catalog: state.catalog,
      customerName: knownName,
      clubInfo,
      membershipTiers: state.membershipTiers,
      storeUrl: `${appOrigin}/tienda`,
    });

    const resolvedName = result.detectedName || knownName;
    recordCustomerInteraction({
      phone: fromPhone,
      name: resolvedName,
      channel: "whatsapp",
      userMessage: textBody,
      replyPreview: result.reply,
      intent: result.intent ?? "general",
      interest: result.interest ?? null,
    });

    appendCustomerThreadExchange({
      phone: fromPhone,
      userText: textBody,
      assistantReply: result.reply,
    });

    appendActivityLog({
      channel: "whatsapp",
      role: "customer",
      fromPhone,
      inputType,
      userMessage: textBody.slice(0, 120),
      replyPreview: result.reply.slice(0, 140),
      source: result.source,
      needsHuman: result.needsHuman,
    });

    const sent = await sendEvolutionText({
      ...evoCfg,
      to: fromPhone,
      body: result.reply,
    });
    await completeIncomingReplyTurn({
      phone: fromPhone,
      lockToken: turnClaim.lockToken,
      sentMessageId: sent.sentMessageId,
    });
    turnCompleted = true;

    return NextResponse.json({
      ok: true,
      connector: "evolution_api",
      mode: "customer",
      replied: sent.ok,
      source: result.source,
      preview: result.reply,
    });
  } finally {
    if (!turnCompleted) {
      await releaseIncomingReplyLock({
        phone: fromPhone,
        lockToken: turnClaim.lockToken,
        restoreAwaitingState: turnClaim.previousAwaitingState,
      });
    }
  }
}
