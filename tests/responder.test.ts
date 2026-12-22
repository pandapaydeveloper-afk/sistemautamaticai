import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { processAdminMessage } from "../src/modules/ai/adminAgent";
import {
  buildKnowledgeFallbackReply,
  matchKnowledgeFaq,
} from "../src/modules/ai/responder";
import {
  getNahueState,
  isAuthorizedAdminPhone,
  resetNahueStateForTests,
  revertChangeById,
} from "../src/modules/ai/store";

let tempDbPath = "";

beforeEach(() => {
  tempDbPath = path.join(
    os.tmpdir(),
    `nahue-test-${Date.now()}-${Math.random().toString(16).slice(2, 6)}.json`,
  );
  process.env.NAHUE_DB_PATH = tempDbPath;
  delete process.env.GEMINI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  resetNahueStateForTests();
});

afterEach(() => {
  delete process.env.NAHUE_DB_PATH;
  if (tempDbPath && fs.existsSync(tempDbPath)) {
    fs.unlinkSync(tempDbPath);
  }
});

describe("Sistema respuesta con IA Nahue — Andino", () => {
  it("responde con base de conocimiento de Andino y mantiene continuidad en repreguntas", () => {
    const state = getNahueState();
    expect(state.settings.businessName).toBe("Andino");

    const matchedMaterials = matchKnowledgeFaq(
      "¿De qué material están hechos los sombreros?",
      state.faqs,
    );
    expect(matchedMaterials?.id).toBe("faq-materiales");

    const followUp = buildKnowledgeFallbackReply({
      messages: [
        { role: "assistant", content: state.settings.greeting },
        { role: "user", content: "¿Cómo son los envíos?" },
        {
          role: "assistant",
          content: "Lucas, hacemos envíos a todo el país...",
        },
        { role: "user", content: "y cómo llega el paquete?" },
      ],
      settings: state.settings,
      faqs: state.faqs,
      catalog: state.catalog,
      customerName: "Lucas",
    });

    expect(followUp.reply).not.toContain("¡Hola");
    expect(followUp.reply).toContain("Lucas,");
    expect(followUp.matchedFaqId).toBe("faq-envios");
  });

  it("deriva a atención humana cuando el cliente solicita hablar con una persona", () => {
    const state = getNahueState();
    const escalated = buildKnowledgeFallbackReply({
      messages: [{ role: "user", content: "Quiero hablar con un asesor humano" }],
      settings: state.settings,
      faqs: state.faqs,
      catalog: state.catalog,
      customerName: "Sofía",
    });

    expect(escalated.needsHuman).toBe(true);
    expect(escalated.reply).toContain(state.settings.escalationContact);
  });

  it("valida número de Nahuel, carga catálogo por audio/texto con confirmación, actualiza al instante y permite revertir", async () => {
    const stateBefore = getNahueState();

    // Número ajeno bloqueado
    expect(isAuthorizedAdminPhone("+5491199998888", stateBefore.settings)).toBe(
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

    // Número de Nahuel (incluyendo variante WhatsApp con 9) autorizado
    expect(isAuthorizedAdminPhone("5493885202494", stateBefore.settings)).toBe(
      true,
    );

    // 1. Nahuel carga un sombrero por audio -> resume y NO aplica todavía
    const proposal = await processAdminMessage({
      fromPhone: "+5493885202494",
      text: "Agregá Sombrero Gaucho Lana de Oveja a $85.000",
      inputType: "audio",
      transcript: "Agregá Sombrero Gaucho Lana de Oveja a $85.000",
      channel: "whatsapp",
    });
    expect(proposal.authorized).toBe(true);
    expect(proposal.status).toBe("awaiting_confirmation");
    expect(proposal.reply).toContain("Confirm");
    expect(getNahueState().catalog).toHaveLength(0);

    // 2. Nahuel confirma -> persiste en BD y la siguiente consulta ya ve $85.000
    const confirmed = await processAdminMessage({
      fromPhone: "+5493885202494",
      text: "Sí",
      inputType: "text",
      channel: "whatsapp",
    });
    expect(confirmed.status).toBe("confirmed");
    expect(confirmed.historyCode).toBe("REV-001");

    const updatedState = getNahueState();
    expect(updatedState.catalog).toHaveLength(1);
    expect(updatedState.catalog[0]?.price).toBe(85000);

    const customerReply = buildKnowledgeFallbackReply({
      messages: [
        { role: "user", content: "¿Cuánto sale el Sombrero Gaucho?" },
      ],
      settings: updatedState.settings,
      faqs: updatedState.faqs,
      catalog: updatedState.catalog,
      customerName: "Martina",
    });
    expect(customerReply.reply).toContain("85.000");

    // 3. Reversión del cambio desde historial vuelve al catálogo vacío anterior
    const reverted = revertChangeById({
      changeIdOrCode: "REV-001",
      actorPhone: "+5493885202494",
      actorName: "Nahuel",
      channel: "whatsapp",
    });
    expect(reverted.ok).toBe(true);
    expect(getNahueState().catalog).toHaveLength(0);
    expect(getNahueState().history[0]?.summary).toContain("Reversión de REV-001");
  });

  it("descarta el cambio pendiente si Nahuel responde NO", async () => {
    await processAdminMessage({
      fromPhone: "+5493885202494",
      text: "Agregá Sombrero Fedora Pelo de Conejo a $120.000",
      inputType: "text",
      channel: "whatsapp",
    });
    const cancelled = await processAdminMessage({
      fromPhone: "+5493885202494",
      text: "no",
      inputType: "text",
      channel: "whatsapp",
    });

    expect(cancelled.status).toBe("cancelled");
    expect(getNahueState().catalog).toHaveLength(0);
    expect(getNahueState().history.length).toBe(0);
  });
});
