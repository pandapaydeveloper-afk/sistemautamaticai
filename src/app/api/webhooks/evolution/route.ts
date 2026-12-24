import { NextResponse, type NextRequest } from "next/server";
import { processAdminMessage } from "@/modules/ai/adminAgent";
import { transcribeAudioBuffer } from "@/modules/ai/llm";
import { generateNahueReply } from "@/modules/ai/responder";
import {
  appendActivityLog,
  appendCustomerThreadExchange,
  findClubMemberByPhoneOrCode,
  findCustomerProfileByPhone,
  flushNahueStateToCloud,
  getCustomerThreadTurns,
  isAuthorizedAdminPhone,
  isCustomerPaused,
  isMessageAlreadyProcessed,
  markMessageProcessed,
  recordCustomerInteraction,
  syncNahueStateFromCloud,
} from "@/modules/ai/store";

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

function toWhatsAppFormatting(text: string): string {
  // Convierte **negrita** Markdown a *negrita* de WhatsApp
  return text.replace(/\*\*([^*]+)\*\*/g, "*$1*");
}

function extractPhoneFromJid(jid: string | undefined): string {
  if (!jid) return "";
  const raw = jid.split("@")[0] ?? "";
  return raw.replace(/\D/g, "");
}

function getEvolutionConfig(instanceOverride?: string) {
  const url = (process.env.EVOLUTION_API_URL?.trim() ?? "").replace(/\/+$/, "");
  const apiKey = process.env.EVOLUTION_API_KEY?.trim() ?? "";
  const instance =
    process.env.EVOLUTION_INSTANCE?.trim() || instanceOverride?.trim() || "";
  return { url, apiKey, instance };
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

async function sendEvolutionText(params: {
  url: string;
  apiKey: string;
  instance: string;
  to: string;
  body: string;
}): Promise<{ ok: boolean; status?: number; detail?: string }> {
  if (!params.url || !params.apiKey || !params.instance || !params.to) {
    return { ok: false, detail: "Faltan variables EVOLUTION_API_URL/KEY/INSTANCE" };
  }
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    const res = await fetch(
      `${params.url}/message/sendText/${encodeURIComponent(params.instance)}`,
      {
        method: "POST",
        headers: {
          apikey: params.apiKey,
          "Content-Type": "application/json",
        },
        signal: controller.signal,
        body: JSON.stringify({
          number: params.to,
          text: toWhatsAppFormatting(params.body),
        }),
      },
    );
    clearTimeout(timeout);
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      console.error("[Evolution Send Error]", res.status, detail);
      return { ok: false, status: res.status, detail };
    }
    return { ok: true, status: res.status };
  } catch (err) {
    console.error("[Evolution Send Exception]", err);
    return { ok: false, detail: String(err) };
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

  // Deduplicación: evita responder dos veces si Baileys reenvía el mismo ID
  if (key.id && isMessageAlreadyProcessed(`evo:${key.id}`)) {
    return NextResponse.json({ ok: true, ignored: true, reason: "duplicate" });
  }
  if (key.id) {
    markMessageProcessed(`evo:${key.id}`);
  }

  const evoCfg = getEvolutionConfig(payload.instance);
  const isAdmin = isAuthorizedAdminPhone(fromPhone, state.settings);

  let textBody = (
    message.conversation ||
    message.extendedTextMessage?.text ||
    message.imageMessage?.caption ||
    message.videoMessage?.caption ||
    ""
  ).trim();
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
      await sendEvolutionText({ ...evoCfg, to: fromPhone, body: errMsg });
      return NextResponse.json({ ok: true, mode: "admin", reply: errMsg });
    }
    return NextResponse.json({ ok: true, ignored: true, reason: "empty_text" });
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
    await flushNahueStateToCloud();

    const sent = await sendEvolutionText({
      ...evoCfg,
      to: fromPhone,
      body: adminResult.reply,
    });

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
  await flushNahueStateToCloud();

  const sent = await sendEvolutionText({
    ...evoCfg,
    to: fromPhone,
    body: result.reply,
  });

  return NextResponse.json({
    ok: true,
    connector: "evolution_api",
    mode: "customer",
    replied: sent.ok,
    source: result.source,
    preview: result.reply,
  });
}
