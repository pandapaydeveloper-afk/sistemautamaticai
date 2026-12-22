import { NextResponse, type NextRequest } from "next/server";
import { processAdminMessage } from "@/modules/ai/adminAgent";
import { transcribeAudioBuffer } from "@/modules/ai/llm";
import {
  appendActivityLog,
  flushNahueStateToCloud,
  getPendingAdminAction,
  isAuthorizedAdminPhone,
  syncNahueStateFromCloud,
} from "@/modules/ai/store";

export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const phone = (searchParams.get("phone") ?? "").trim();
  const state = await syncNahueStateFromCloud();

  if (!phone) {
    return NextResponse.json(
      { error: "Ingresá un número de teléfono para validar." },
      { status: 400 },
    );
  }

  const authorized = isAuthorizedAdminPhone(phone, state.settings);
  const pending = authorized ? getPendingAdminAction(phone) : null;

  return NextResponse.json(
    {
      authorized,
      adminName: state.settings.adminName,
      pendingAction: pending
        ? {
            id: pending.id,
            summary: pending.summary,
            createdAt: pending.createdAt,
            inputType: pending.inputType,
            transcript: pending.transcript,
          }
        : null,
      message: authorized
        ? `Número validado. Modo Administrador activo para ${state.settings.adminName}.`
        : "Este número no está autorizado para el Modo Administrador de Nahuel.",
    },
    { status: authorized ? 200 : 403 },
  );
}

export async function POST(request: NextRequest) {
  const contentType = request.headers.get("content-type") ?? "";
  const state = await syncNahueStateFromCloud();

  let fromPhone = "";
  let text = "";
  let inputType: "text" | "audio" = "text";
  let transcript: string | undefined;

  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    fromPhone = String(form.get("phone") ?? "").trim();
    const rawText = String(form.get("text") ?? "").trim();
    const audioFile = form.get("audio");

    if (!fromPhone) {
      return NextResponse.json(
        { error: "Ingresá el número de WhatsApp para validar el Modo Administrador." },
        { status: 400 },
      );
    }

    if (!isAuthorizedAdminPhone(fromPhone, state.settings)) {
      return NextResponse.json(
        {
          authorized: false,
          status: "unauthorized",
          reply:
            "Este número no está autorizado para el Modo Administrador de Nahuel.",
        },
        { status: 403 },
      );
    }

    if (audioFile instanceof File && audioFile.size > 0) {
      inputType = "audio";
      const buf = await audioFile.arrayBuffer();
      const transcribed = await transcribeAudioBuffer({
        buffer: buf,
        mimeType: audioFile.type || "audio/webm",
        preferredProvider: state.settings.aiProvider,
      });
      if (!transcribed?.text) {
        return NextResponse.json(
          {
            error:
              "No pude transcribir el audio. Verificá que la cuenta de OpenAI tenga créditos cargados en Billing o probá con texto / audio simulado.",
          },
          { status: 422 },
        );
      }
      transcript = transcribed.text;
      text = transcribed.text;
    } else {
      text = rawText;
    }
  } else {
    let body: { phone?: string; text?: string; simulatedTranscript?: string };
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
    }
    fromPhone = (body.phone ?? "").trim();
    text = (body.text ?? body.simulatedTranscript ?? "").trim();
    if (body.simulatedTranscript) {
      inputType = "audio";
      transcript = body.simulatedTranscript.trim();
    }
  }

  if (!fromPhone || !text) {
    return NextResponse.json(
      { error: "Ingresá el número de WhatsApp y un mensaje o audio." },
      { status: 400 },
    );
  }

  const result = await processAdminMessage({
    fromPhone,
    text,
    inputType,
    channel: "web",
    transcript,
  });

  appendActivityLog({
    channel: "web",
    role: "admin",
    fromPhone,
    inputType,
    userMessage: text.slice(0, 120),
    replyPreview: result.reply.slice(0, 140),
    source: "admin_mode",
    needsHuman: false,
  });
  await flushNahueStateToCloud();

  return NextResponse.json(result, {
    status: result.authorized ? 200 : 403,
  });
}
