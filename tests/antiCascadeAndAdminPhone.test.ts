import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as chatPost } from "../src/app/api/chat/route";
import { POST as evolutionPost } from "../src/app/api/webhooks/evolution/route";
import { processAdminMessage } from "../src/modules/ai/adminAgent";
import {
  completeIncomingReplyTurn,
  confirmPendingAdminPhone,
  getNahueState,
  isAuthorizedAdminPhone,
  isConfirmationForPendingAdmin,
  normalizeInboundTimestampMs,
  requestAdminPhoneChangeVerification,
  resetNahueStateForTests,
  tryClaimIncomingReplyTurn,
} from "../src/modules/ai/store";

let tempDbPath = "";

beforeEach(() => {
  tempDbPath = path.join(
    os.tmpdir(),
    `nahue-guard-test-${Date.now()}-${Math.random().toString(16).slice(2, 6)}.json`,
  );
  process.env.NAHUE_DB_PATH = tempDbPath;
  delete process.env.GEMINI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  delete process.env.EVOLUTION_WEBHOOK_SECRET;
  resetNahueStateForTests();
});

afterEach(() => {
  delete process.env.NAHUE_DB_PATH;
  if (tempDbPath && fs.existsSync(tempDbPath)) {
    fs.unlinkSync(tempDbPath);
  }
});

describe("Regla anti-cascada y cambio de número administrador", () => {
  it("impide más de una respuesta hasta que entre otro mensaje nuevo de la otra parte", async () => {
    const phone = "5493881112222";
    const t0 = 1_766_500_000_000;

    // 1. Entra primer mensaje del cliente -> autorizado (1 respuesta)
    const claim1 = await tryClaimIncomingReplyTurn({
      phone,
      messageId: "evo:MSG-1",
      messageTimestampMs: t0,
      textFingerprint: "Hola, cuánto sale el sombrero?",
      nowMs: t0,
    });
    expect(claim1.allowed).toBe(true);

    // 2. Mientras sigue respondiendo, llega otro mensaje o ráfaga -> bloqueado en vuelo
    const concurrentBurst = await tryClaimIncomingReplyTurn({
      phone,
      messageId: "evo:MSG-1B",
      messageTimestampMs: t0 + 500,
      textFingerprint: "Me pasás precios?",
      nowMs: t0 + 500,
    });
    expect(concurrentBurst.allowed).toBe(false);
    expect(concurrentBurst.reason).toBe("reply_in_flight");

    // 3. Se completa el envío de la única respuesta permitida
    await completeIncomingReplyTurn({
      phone,
      lockToken: claim1.lockToken,
      sentMessageId: "evo:OUT-1",
      nowMs: t0 + 1500,
    });

    // 4. Reintento del mismo ID o eco de nuestro propio mensaje enviado -> bloqueado
    const dupRetry = await tryClaimIncomingReplyTurn({
      phone,
      messageId: "evo:MSG-1",
      messageTimestampMs: t0 + 2000,
      nowMs: t0 + 2000,
    });
    expect(dupRetry.allowed).toBe(false);
    expect(dupRetry.reason).toBe("duplicate_message");

    const echoOwn = await tryClaimIncomingReplyTurn({
      phone,
      messageId: "evo:OUT-1",
      messageTimestampMs: t0 + 2000,
      nowMs: t0 + 2000,
    });
    expect(echoOwn.allowed).toBe(false);
    expect(echoOwn.reason).toBe("duplicate_message");

    // 5. Sin nuevo ID mientras espera respuesta del cliente -> bloqueado
    const noNewTurn = await tryClaimIncomingReplyTurn({
      phone,
      messageId: null,
      textFingerprint: "Hola, cuánto sale el sombrero?",
      nowMs: t0 + 3000,
    });
    expect(noNewTurn.allowed).toBe(false);
    expect(noNewTurn.reason).toBe("awaiting_counterparty_reply");

    // 6. Mensaje atrasado de antes de nuestra respuesta (cola offline) -> bloqueado
    const staleQueued = await tryClaimIncomingReplyTurn({
      phone,
      messageId: "evo:OLD-QUEUED",
      messageTimestampMs: t0 - 20_000,
      nowMs: t0 + 4000,
    });
    expect(staleQueued.allowed).toBe(false);
    expect(staleQueued.reason).toBe("stale_inbound_message");

    // 7. Ahora sí entra OTRO mensaje nuevo posterior de la otra parte -> se habilita 1 respuesta
    const claim2 = await tryClaimIncomingReplyTurn({
      phone,
      messageId: "evo:MSG-2",
      messageTimestampMs: t0 + 8000,
      textFingerprint: "Tienen talle L?",
      nowMs: t0 + 8000,
    });
    expect(claim2.allowed).toBe(true);
    expect(normalizeInboundTimestampMs(1766500008)).toBe(1_766_500_008_000);
  });

  it("bloquea en /api/chat y /api/webhooks/evolution cuando no entró un nuevo mensaje del usuario", async () => {
    // Web chat terminado en assistant no debe disparar segundo mensaje de IA
    const chatReq = new NextRequest("http://localhost:3000/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customerName: "María",
        messages: [
          { role: "user", content: "Hola" },
          { role: "assistant", content: "¡Hola María! ¿Qué sombrero buscás?" },
        ],
      }),
    });
    const chatRes = await chatPost(chatReq);
    const chatData = (await chatRes.json()) as {
      blocked?: boolean;
      reason?: string;
      reply?: string;
    };
    expect(chatData.blocked).toBe(true);
    expect(chatData.reason).toBe("awaiting_user_reply");
    expect(chatData.reply).toBeUndefined();

    // Evolution webhook: 1er mensaje responde, reintento con mismo key.id queda ignorado
    const evoPayload = {
      event: "messages.upsert",
      data: {
        key: { id: "WAMID-A1", remoteJid: "5493884445555@s.whatsapp.net", fromMe: false },
        messageTimestamp: Math.floor(Date.now() / 1000),
        message: { conversation: "¿Hacen envíos?" },
      },
    };
    const r1 = await evolutionPost(
      new NextRequest("http://localhost:3000/api/webhooks/evolution", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(evoPayload),
      }),
    );
    const d1 = (await r1.json()) as { ignored?: boolean; preview?: string };
    expect(d1.ignored).toBeUndefined();
    expect(d1.preview).toBeTruthy();

    const r2 = await evolutionPost(
      new NextRequest("http://localhost:3000/api/webhooks/evolution", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(evoPayload),
      }),
    );
    const d2 = (await r2.json()) as { ignored?: boolean; reason?: string };
    expect(d2.ignored).toBe(true);
    expect(d2.reason).toBe("duplicate_message");
  });

  it("permite solicitar cambio de número de Nahuel, exige confirmación por WhatsApp y luego habilita subir ítems y dar órdenes", async () => {
    const newPhone = "+5491155556666";

    // 1. Solicita cambio desde el panel -> genera verificación pendiente, pero todavía NO es admin
    const pending = requestAdminPhoneChangeVerification({ newPhone });
    expect(pending.phone).toBe(newPhone);
    expect(pending.code).toMatch(/^\d{6}$/);
    expect(isAuthorizedAdminPhone(newPhone, getNahueState().settings)).toBe(false);

    // 2. Antes de confirmar, intentar subir ítem es rechazado
    const denied = await processAdminMessage({
      fromPhone: newPhone,
      text: "Agregá Sombrero Puna a $95.000",
      inputType: "text",
      channel: "whatsapp",
    });
    expect(denied.authorized).toBe(false);

    // 3. Al responder CONFIRMAR desde ese número en WhatsApp, se activa como administrador
    expect(
      isConfirmationForPendingAdmin({
        fromPhone: newPhone,
        text: "CONFIRMAR",
      }),
    ).toBe(true);
    const confirmed = confirmPendingAdminPhone({
      fromPhone: newPhone,
      channel: "whatsapp",
    });
    expect(confirmed.confirmed).toBe(true);
    expect(confirmed.activatedPhone).toBe(newPhone);
    expect(getNahueState().pendingAdminVerification).toBeNull();
    expect(isAuthorizedAdminPhone(newPhone, getNahueState().settings)).toBe(true);

    // 4. Ahora ya puede subir ítems y dar órdenes al bot
    const allowed = await processAdminMessage({
      fromPhone: newPhone,
      text: "Agregá Sombrero Puna a $95.000",
      inputType: "text",
      channel: "whatsapp",
    });
    expect(allowed.authorized).toBe(true);
    expect(allowed.status).toBe("awaiting_confirmation");
  });
});
