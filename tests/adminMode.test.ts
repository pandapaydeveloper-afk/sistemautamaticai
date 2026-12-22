import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { processAdminMessage } from "../src/modules/ai/adminAgent";
import { buildKnowledgeFallbackReply } from "../src/modules/ai/responder";
import {
  appendCustomerThreadExchange,
  flushNahueStateToCloud,
  getCustomerThreadTurns,
  getNahueState,
  getStorageMode,
  isAuthorizedAdminPhone,
  isMessageAlreadyProcessed,
  markMessageProcessed,
  recordOpenAiAudioUsage,
  recordOpenAiTextUsage,
  resetNahueStateForTests,
  setBotEnabledFromUi,
  syncNahueStateFromCloud,
  updateOpenAiBudgetFromUi,
} from "../src/modules/ai/store";

let tempDir = "";
let tempDbPath = "";

beforeEach(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "nahue-admin-test-"));
  tempDbPath = path.join(tempDir, "nahue-db.json");
  process.env.NAHUE_DB_PATH = tempDbPath;
  process.env.NAHUE_ADMIN_PHONES = "+5493885202494";
  resetNahueStateForTests();
});

afterEach(() => {
  delete process.env.NAHUE_DB_PATH;
  delete process.env.NAHUE_ADMIN_PHONES;
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  vi.restoreAllMocks();
  try {
    fs.rmSync(tempDir, { recursive: true, force: true });
  } catch {
    // Limpieza silenciosa
  }
});

describe("Flujo Modo Administrador de Nahuel — Andino", () => {
  it("valida el número de Nahuel (incluyendo variantes de formato) y rechaza números no autorizados", async () => {
    const state = getNahueState();
    expect(isAuthorizedAdminPhone("+5493885202494", state.settings)).toBe(true);
    expect(isAuthorizedAdminPhone("54 9 388 520-2494", state.settings)).toBe(
      true,
    );
    expect(isAuthorizedAdminPhone("+5491199998888", state.settings)).toBe(
      false,
    );

    const denied = await processAdminMessage({
      fromPhone: "+5491199998888",
      text: "Agregá Sombrero Gaucho a $85.000",
      inputType: "text",
      channel: "whatsapp",
    });

    expect(denied.authorized).toBe(false);
    expect(denied.status).toBe("unauthorized");
    expect(getNahueState().catalog).toHaveLength(0);
  });

  it("resume el cambio por audio, exige confirmación, actualiza la base para la próxima consulta y permite revertir", async () => {
    // 1. Nahuel agrega Sombrero Gaucho por audio
    const addProposal = await processAdminMessage({
      fromPhone: "+5493885202494",
      text: "Cargá Sombrero Gaucho Lana de Oveja 85 mil",
      inputType: "audio",
      channel: "whatsapp",
      transcript: "Cargá Sombrero Gaucho Lana de Oveja 85 mil",
    });
    expect(addProposal.status).toBe("awaiting_confirmation");
    expect(addProposal.reply).toContain("Audio entendido");

    const addConfirmed = await processAdminMessage({
      fromPhone: "+5493885202494",
      text: "Sí",
      inputType: "text",
      channel: "whatsapp",
    });
    expect(addConfirmed.status).toBe("confirmed");
    expect(addConfirmed.historyCode).toBe("REV-001");

    // 2. Nahuel actualiza el precio por audio
    const priceProposal = await processAdminMessage({
      fromPhone: "+5493885202494",
      text: "Subí Sombrero Gaucho Lana de Oveja a 92 mil",
      inputType: "audio",
      channel: "whatsapp",
      transcript: "Subí Sombrero Gaucho Lana de Oveja a 92 mil",
    });
    expect(priceProposal.status).toBe("awaiting_confirmation");

    // Antes de confirmar, la consulta del cliente sigue viendo $85.000
    const stateBefore = getNahueState();
    const customerBefore = buildKnowledgeFallbackReply({
      messages: [
        { role: "user", content: "¿Cuánto sale el Sombrero Gaucho?" },
      ],
      settings: stateBefore.settings,
      faqs: stateBefore.faqs,
      catalog: stateBefore.catalog,
    });
    expect(customerBefore.reply).toContain("85.000");

    // 3. Nahuel confirma -> la siguiente consulta ya responde $92.000
    const confirmed = await processAdminMessage({
      fromPhone: "+5493885202494",
      text: "Sí",
      inputType: "text",
      channel: "whatsapp",
    });
    expect(confirmed.status).toBe("confirmed");
    expect(confirmed.historyCode).toBe("REV-002");

    const stateAfter = getNahueState();
    const customerAfter = buildKnowledgeFallbackReply({
      messages: [
        { role: "user", content: "¿Cuánto sale el Sombrero Gaucho?" },
      ],
      settings: stateAfter.settings,
      faqs: stateAfter.faqs,
      catalog: stateAfter.catalog,
    });
    expect(customerAfter.reply).toContain("92.000");
    expect(stateAfter.history[0]?.inputType).toBe("audio");

    // 4. Persistencia en disco tras reinicio de memoria
    const globalRef = globalThis as unknown as { __nahueStore?: unknown };
    globalRef.__nahueStore = undefined;
    const reloaded = getNahueState();
    expect(reloaded.catalog[0]?.price).toBe(92000);

    // 5. Reversión del último cambio vuelve a $85.000
    const revertProposal = await processAdminMessage({
      fromPhone: "+5493885202494",
      text: "Revertí el último cambio",
      inputType: "text",
      channel: "whatsapp",
    });
    expect(revertProposal.status).toBe("awaiting_confirmation");
    expect(revertProposal.pendingSummary).toContain("REV-002");

    const revertConfirmed = await processAdminMessage({
      fromPhone: "+5493885202494",
      text: "Confirmo",
      inputType: "text",
      channel: "whatsapp",
    });
    expect(revertConfirmed.status).toBe("confirmed");

    const stateReverted = getNahueState();
    const customerReverted = buildKnowledgeFallbackReply({
      messages: [
        { role: "user", content: "¿Cuánto sale el Sombrero Gaucho?" },
      ],
      settings: stateReverted.settings,
      faqs: stateReverted.faqs,
      catalog: stateReverted.catalog,
    });
    expect(customerReverted.reply).toContain("85.000");
  });

  it("permite cancelar un cambio pendiente sin alterar la base de datos", async () => {
    const proposal = await processAdminMessage({
      fromPhone: "+5493885202494",
      text: "Agregá Sombrero Fedora Pelo de Conejo a $120.000",
      inputType: "text",
      channel: "web",
    });
    expect(proposal.status).toBe("awaiting_confirmation");

    const cancelled = await processAdminMessage({
      fromPhone: "+5493885202494",
      text: "No",
      inputType: "text",
      channel: "web",
    });
    expect(cancelled.status).toBe("cancelled");
    expect(getNahueState().catalog).toHaveLength(0);
    expect(getNahueState().history).toHaveLength(0);
  });

  it("sincroniza y persiste cambios contra Redis en la nube (Upstash/Vercel KV) cuando está configurado", async () => {
    process.env.UPSTASH_REDIS_REST_URL = "https://mock-upstash.example.com";
    process.env.UPSTASH_REDIS_REST_TOKEN = "mock-token";
    expect(getStorageMode()).toBe("upstash_redis");

    let cloudBucket: string | null = null;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      if (init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as [string, string, string];
        cloudBucket = body[2];
        return new Response(JSON.stringify({ result: "OK" }), { status: 200 });
      }
      return new Response(JSON.stringify({ result: cloudBucket }), {
        status: 200,
      });
    });

    await syncNahueStateFromCloud();
    await processAdminMessage({
      fromPhone: "+5493885202494",
      text: "Agregá Sombrero Fedora Pelo de Conejo a $120.000",
      inputType: "text",
      channel: "whatsapp",
    });
    await processAdminMessage({
      fromPhone: "+5493885202494",
      text: "Sí",
      inputType: "text",
      channel: "whatsapp",
    });
    const flushed = await flushNahueStateToCloud();
    expect(flushed).toBe(true);
    expect(cloudBucket).not.toBeNull();

    const globalRef = globalThis as unknown as { __nahueStore?: unknown };
    globalRef.__nahueStore = undefined;
    const synced = await syncNahueStateFromCloud();
    expect(synced.catalog[0]?.name).toBe("Sombrero Fedora Pelo de Conejo");
    expect(synced.catalog[0]?.price).toBe(120000);
    expect(synced.history[0]?.code).toBe("REV-001");
  });

  it("permite apagar y prender el bot globalmente desde el panel web y desde WhatsApp con confirmación", async () => {
    expect(getNahueState().settings.botEnabled).toBe(true);

    // Apagado directo desde Panel Web de Nahuel
    const turnedOff = setBotEnabledFromUi(false);
    expect(turnedOff.botEnabled).toBe(false);
    expect(getNahueState().history[0]?.rawCommand).toBe("bot_off");

    // Prendido desde WhatsApp por Nahuel con confirmación previa
    const proposalOn = await processAdminMessage({
      fromPhone: "+5493885202494",
      text: "Prendé el bot",
      inputType: "text",
      channel: "whatsapp",
    });
    expect(proposalOn.status).toBe("awaiting_confirmation");
    expect(getNahueState().settings.botEnabled).toBe(false);

    const confirmedOn = await processAdminMessage({
      fromPhone: "+5493885202494",
      text: "Sí",
      inputType: "text",
      channel: "whatsapp",
    });
    expect(confirmedOn.status).toBe("confirmed");
    expect(getNahueState().settings.botEnabled).toBe(true);
  });

  it("registra consumo real de OpenAI (tokens + audios) y permite ajustar o recargar el saldo", () => {
    expect(getNahueState().billing.budgetUsd).toBe(5);
    recordOpenAiTextUsage({
      model: "gpt-4.1-mini",
      promptTokens: 1000,
      completionTokens: 500,
    });
    recordOpenAiAudioUsage(24000);

    const b1 = getNahueState().billing;
    expect(b1.aiRequests).toBe(1);
    expect(b1.audioTranscriptions).toBe(1);
    expect(b1.spentUsd).toBeGreaterThan(0);

    const b2 = updateOpenAiBudgetFromUi({ mode: "add_topup", amountUsd: 5 });
    expect(b2.budgetUsd).toBe(10);

    const b3 = updateOpenAiBudgetFromUi({
      mode: "set_remaining",
      amountUsd: 4.5,
    });
    expect(Number((b3.budgetUsd - b3.spentUsd).toFixed(2))).toBe(4.5);
  });

  it("saluda cordialmente en Modo Administrador cuando Nahuel dice Hola soy Nahuel", async () => {
    const res = await processAdminMessage({
      fromPhone: "+5493885202494",
      text: "Hola soy Nahuel",
      inputType: "text",
      channel: "whatsapp",
    });
    expect(res.authorized).toBe(true);
    expect(res.status).toBe("info");
    expect(res.reply).toContain("Modo Administrador de **Andino** activo");
  });

  it("actualiza un producto existente por nombre parcial sin duplicarlo, deduplica mensajes y mantiene memoria conversacional por cliente", async () => {
    // 1. Alta de "Sombrero Gaucho Lana de Oveja"
    await processAdminMessage({
      fromPhone: "+5493885202494",
      text: "Agregá Sombrero Gaucho Lana de Oveja a $85.000",
      inputType: "text",
      channel: "whatsapp",
    });
    await processAdminMessage({
      fromPhone: "+5493885202494",
      text: "Sí",
      inputType: "text",
      channel: "whatsapp",
    });
    expect(getNahueState().catalog).toHaveLength(1);

    // 2. Actualización usando nombre corto ("Sombrero Gaucho") -> debe actualizar el mismo ítem sin duplicar
    const partialProp = await processAdminMessage({
      fromPhone: "+5493885202494",
      text: "Subí el Sombrero Gaucho a 92 mil",
      inputType: "audio",
      transcript: "Subí el Sombrero Gaucho a 92 mil",
      channel: "whatsapp",
    });
    expect(partialProp.status).toBe("awaiting_confirmation");
    expect(partialProp.pendingSummary).toContain("Sombrero Gaucho Lana de Oveja");

    await processAdminMessage({
      fromPhone: "+5493885202494",
      text: "Sí",
      inputType: "text",
      channel: "whatsapp",
    });
    expect(getNahueState().catalog).toHaveLength(1);
    expect(getNahueState().catalog[0]?.price).toBe(92000);

    // 3. Deduplicación de IDs de mensaje entrante
    expect(isMessageAlreadyProcessed("evo:MSG-001")).toBe(false);
    markMessageProcessed("evo:MSG-001");
    expect(isMessageAlreadyProcessed("evo:MSG-001")).toBe(true);

    // 4. Memoria conversacional por cliente de WhatsApp (no repite saludo en turno 2)
    appendCustomerThreadExchange({
      phone: "5493881112222",
      userText: "¿Cuánto sale el Sombrero Gaucho?",
      assistantReply: "¡Hola! El Sombrero Gaucho Lana de Oveja sale $92.000.",
    });
    const turns = getCustomerThreadTurns("5493881112222");
    expect(turns).toHaveLength(2);

    const state = getNahueState();
    const followUp = buildKnowledgeFallbackReply({
      messages: [...turns, { role: "user", content: "y hay stock?" }],
      settings: state.settings,
      faqs: state.faqs,
      catalog: state.catalog,
      customerName: "Sofía",
    });
    expect(followUp.reply).not.toContain("¡Hola");
    expect(followUp.reply).toContain("92.000");
  });
});
