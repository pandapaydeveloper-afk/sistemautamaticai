import { NextResponse, type NextRequest } from "next/server";
import { processAdminMessage } from "@/modules/ai/adminAgent";
import { transcribeAudioBuffer } from "@/modules/ai/llm";
import { generateNahueReply } from "@/modules/ai/responder";
import {
  appendActivityLog,
  appendCustomerThreadExchange,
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

async function sendWhatsAppText(params: {
  waToken?: string;
  waPhoneId?: string;
  to: string;
  body: string;
}): Promise<boolean> {
  if (!params.waToken || !params.waPhoneId || !params.to) return false;
  try {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${params.waPhoneId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${params.waToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: params.to,
          text: { body: params.body.replace(/\*\*([^*]+)\*\*/g, "*$1*") },
        }),
      },
    );
    if (!res.ok) {
      console.error(
        "[WhatsApp Reply HTTP Error]",
        res.status,
        await res.text().catch(() => ""),
      );
      return false;
    }
    return true;
  } catch (err) {
    console.error("[WhatsApp Reply Error]", err);
    return false;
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

  if (incoming.id && isMessageAlreadyProcessed(`wa:${incoming.id}`)) {
    return NextResponse.json({ ok: true, ignored: true, reason: "duplicate" });
  }
  if (incoming.id) {
    markMessageProcessed(`wa:${incoming.id}`);
  }

  const isAdmin = isAuthorizedAdminPhone(fromPhone, state.settings);

  let textBody = incoming.text?.body?.trim() ?? "";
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
      await sendWhatsAppText({
        waToken,
        waPhoneId,
        to: fromPhone,
        body: errMsg,
      });
      return NextResponse.json({ ok: true, mode: "admin", reply: errMsg });
    }
    return NextResponse.json({ ok: true, ignored: true });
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
    await flushNahueStateToCloud();

    const replied = await sendWhatsAppText({
      waToken,
      waPhoneId,
      to: fromPhone,
      body: adminResult.reply,
    });

    return NextResponse.json({
      ok: true,
      mode: "admin",
      status: adminResult.status,
      replied,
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
  await flushNahueStateToCloud();

  const replied = await sendWhatsAppText({
    waToken,
    waPhoneId,
    to: fromPhone,
    body: result.reply,
  });

  return NextResponse.json({
    ok: true,
    mode: "customer",
    replied,
    preview: result.reply,
    source: result.source,
  });
}
