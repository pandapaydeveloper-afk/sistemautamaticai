import { NextResponse, type NextRequest } from "next/server";
import { processAdminMessage } from "@/modules/ai/adminAgent";
import { transcribeAudioBuffer } from "@/modules/ai/llm";
import { generateNahueReply } from "@/modules/ai/responder";
import {
  appendActivityLog,
  appendCustomerThreadExchange,
  completeIncomingReplyTurn,
  confirmPendingAdminPhone,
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
import { sendWhatsAppCloudText as sendWhatsAppText } from "@/modules/ai/whatsappSender";

export const maxDuration = 60;

async function downloadAndTranscribeWhatsAppAudio(params: {
  mediaId: string;
  mimeType?: string;
  waToken?: string;
  preferredProvider: "gemini" | "openai";
}): Promise<string | null> {
  if (!params.waToken) return null;
  try {
    const metaRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(params.mediaId)}`,
      {
        headers: { Authorization: `Bearer ${params.waToken}` },
      },
    );
    if (!metaRes.ok) return null;
    const metaData = (await metaRes.json()) as {
      url?: string;
      mime_type?: string;
    };
    if (!metaData.url) return null;

    const mediaRes = await fetch(metaData.url, {
      headers: { Authorization: `Bearer ${params.waToken}` },
    });
    if (!mediaRes.ok) return null;

    const buffer = await mediaRes.arrayBuffer();
    const transcribed = await transcribeAudioBuffer({
      buffer,
      mimeType: metaData.mime_type || params.mimeType || "audio/ogg",
      preferredProvider: params.preferredProvider,
    });
    return transcribed?.text ?? null;
  } catch (err) {
    console.error("[WhatsApp Audio Error]", err);
    return null;
  }
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  const expectedToken =
    process.env.WHATSAPP_VERIFY_TOKEN?.trim() || "nahue-verify-token";

  if (mode === "subscribe" && token === expectedToken && challenge) {
    return new NextResponse(challenge, { status: 200 });
  }

  return NextResponse.json(
    { error: "Verificación de webhook WhatsApp inválida." },
    { status: 403 },
  );
}

export async function POST(request: NextRequest) {
  let payload: {
    entry?: Array<{
      changes?: Array<{
        value?: {
          contacts?: Array<{ profile?: { name?: string } }>;
          messages?: Array<{
            id?: string;
            from?: string;
            timestamp?: string;
            type?: string;
            text?: { body?: string };
            audio?: { id?: string; mime_type?: string };
          }>;
        };
      }>;
    }>;
  };

  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }

  const change = payload.entry?.[0]?.changes?.[0]?.value;
  const incoming = change?.messages?.[0];
  const fromPhone = incoming?.from?.trim();

  if (!incoming || !fromPhone) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  const waToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const waPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const state = await syncNahueStateFromCloud();

  let textBody = incoming.text?.body?.trim() ?? "";

  const turnClaim = await tryClaimIncomingReplyTurn({
    phone: fromPhone,
    messageId: incoming.id ? `wa:${incoming.id}` : null,
    messageTimestampMs: normalizeInboundTimestampMs(incoming.timestamp),
    textFingerprint:
      textBody || (incoming.type === "audio" && incoming.audio?.id ? `audio:${incoming.audio.id}` : null),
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
    const isAdmin = isAuthorizedAdminPhone(fromPhone, state.settings);

    let inputType: "text" | "audio" = "text";
    let transcript: string | undefined;

    if (!textBody && incoming.type === "audio" && incoming.audio?.id) {
      inputType = "audio";
      const transcribed = await downloadAndTranscribeWhatsAppAudio({
        mediaId: incoming.audio.id,
        mimeType: incoming.audio.mime_type,
        waToken,
        preferredProvider: state.settings.aiProvider,
      });
      if (transcribed) {
        textBody = transcribed;
        transcript = transcribed;
      }
    }

    if (!textBody) {
      if (isAdmin && incoming.type === "audio") {
        const errMsg =
          "Recibí tu audio, pero no pude transcribirlo (verificá WHATSAPP_ACCESS_TOKEN y GEMINI_API_KEY/OPENAI_API_KEY).";
        const sent = await sendWhatsAppText({
          waToken,
          waPhoneId,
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
      return NextResponse.json({ ok: true, ignored: true });
    }

    // 0. Confirmación pendiente de nuevo número Administrador (desde el Panel de Nahuel)
    if (isConfirmationForPendingAdmin({ fromPhone, text: textBody })) {
      const confirmRes = confirmPendingAdminPhone({
        fromPhone,
        channel: "whatsapp",
      });
      const sent = await sendWhatsAppText({
        waToken,
        waPhoneId,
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
        mode: "admin_verification_confirmed",
        activatedPhone: confirmRes.activatedPhone,
        replied: sent.ok,
        historyCode: confirmRes.historyCode ?? null,
        preview: confirmRes.reply,
      });
    }

    // 1. Flujo Modo Administrador para el WhatsApp privado de Nahuel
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

      const sent = await sendWhatsAppText({
        waToken,
        waPhoneId,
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
        mode: "admin",
        status: adminResult.status,
        replied: sent.ok,
        historyCode: adminResult.historyCode ?? null,
        preview: adminResult.reply,
      });
    }

    // 2. Flujo Cliente: si el bot está apagado globalmente desde el panel de Nahuel, no responde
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
        botEnabled: false,
        replied: false,
      });
    }

    // 3. Flujo Cliente: si el chat puntual fue pausado por Nahuel, no responde la IA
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
      return NextResponse.json({ ok: true, paused: true, replied: false });
    }

    const existingProfile = findCustomerProfileByPhone(fromPhone);
    const waProfileName = change?.contacts?.[0]?.profile?.name?.trim() || null;
    const knownName = existingProfile?.name || waProfileName;
    const previousTurns = getCustomerThreadTurns(fromPhone);
    const result = await generateNahueReply({
      messages: [...previousTurns, { role: "user", content: textBody }],
      settings: state.settings,
      faqs: state.faqs,
      catalog: state.catalog,
      customerName: knownName,
    });

    recordCustomerInteraction({
      phone: fromPhone,
      name: result.detectedName || knownName,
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

    const sent = await sendWhatsAppText({
      waToken,
      waPhoneId,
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
      mode: "customer",
      replied: sent.ok,
      preview: result.reply,
      source: result.source,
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
