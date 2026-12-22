import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  analyzeCustomerMessage,
  buildKnowledgeFallbackReply,
  extractCustomerNameFromText,
} from "@/modules/ai/responder";
import {
  adjustCatalogStockFromUi,
  buildRecoveryMessage,
  getNahueState,
  getRecoverableCustomers,
  markCustomerRecoverySent,
  recordCustomerInteraction,
  resetNahueStateForTests,
  revertChangeById,
  updateCustomerFromUi,
  upsertCatalogItemFromUi,
} from "@/modules/ai/store";

describe("CRM de clientes, recuperador de ventas y catálogo visual", () => {
  beforeEach(() => {
    process.env.NAHUE_DB_PATH = path.join(
      os.tmpdir(),
      `nahue-crm-test-${Date.now()}-${Math.random().toString(16).slice(2)}.json`,
    );
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
    resetNahueStateForTests();
  });

  it("extrae el nombre del cliente desde expresiones naturales y respuestas cortas", () => {
    expect(
      extractCustomerNameFromText("Hola! Me llamo Martín y busco un sombrero"),
    ).toBe("Martín");
    expect(extractCustomerNameFromText("Soy Sofía")).toBe("Sofía");
    expect(extractCustomerNameFromText("Soy de Jujuy, cuánto salen?")).toBeNull();

    // Respuesta corta tras pregunta del asistente
    expect(
      extractCustomerNameFromText("Camila", [
        {
          role: "assistant",
          content: "Con gusto te paso los precios. ¿Cómo te llamás así te atiendo mejor?",
        },
      ]),
    ).toBe("Camila");
  });

  it("solicita el nombre en la primera consulta cuando es desconocido y no lo repite", () => {
    const state = getNahueState();
    const first = buildKnowledgeFallbackReply({
      messages: [{ role: "user", content: "¿De qué material son los sombreros?" }],
      settings: state.settings,
      faqs: state.faqs,
      catalog: state.catalog,
    });
    expect(first.reply.toLowerCase()).toContain("cómo te llamás");

    const second = buildKnowledgeFallbackReply({
      messages: [
        { role: "user", content: "¿De qué material son los sombreros?" },
        { role: "assistant", content: first.reply },
        { role: "user", content: "Me llamo Diego, hacen envíos?" },
      ],
      settings: state.settings,
      faqs: state.faqs,
      catalog: state.catalog,
    });
    expect(second.detectedName).toBe("Diego");
    expect(second.reply).toContain("Diego");
    expect(second.reply.toLowerCase()).not.toContain("cómo te llamás");
  });

  it("analiza intención e interés comercial y registra trazabilidad CRM", () => {
    const prod = upsertCatalogItemFromUi({
      name: "Sombrero Gaucho Lana de Oveja",
      price: 85000,
      category: "Sombreros",
      specs: "100% lana de oveja • Talles 55-60",
      imageUrl: "data:image/jpeg;base64,/9j/test",
      stockQuantity: 3,
    });
    expect(prod.stockQuantity).toBe(3);
    expect(prod.imageUrl).toContain("data:image/jpeg");

    const analysis = analyzeCustomerMessage(
      "Quiero comprar el Sombrero Gaucho Lana de Oveja",
      getNahueState().catalog,
    );
    expect(analysis.intent).toBe("compra");
    expect(analysis.interest).toBe("Sombrero Gaucho Lana de Oveja");

    const profile = recordCustomerInteraction({
      phone: "+5493884001122",
      name: "Lucía",
      channel: "whatsapp",
      userMessage: "Quiero comprar el Sombrero Gaucho Lana de Oveja",
      replyPreview: "¡Genial Lucía! Está disponible a $85.000.",
      intent: analysis.intent,
      interest: analysis.interest,
    });

    expect(profile.name).toBe("Lucía");
    expect(profile.purchaseStage).toBe("interesado");
    expect(profile.interests).toContain("Sombrero Gaucho Lana de Oveja");
    expect(profile.interactions).toHaveLength(1);
  });

  it("detecta consultas no concretadas tras el tiempo configurado y arma el seguimiento", () => {
    const profile = recordCustomerInteraction({
      phone: "+5493884998877",
      name: "Federico",
      channel: "whatsapp",
      userMessage: "Cuánto sale el sombrero de pelo de conejo?",
      replyPreview: "Te paso los modelos de pelo de conejo...",
      intent: "consulta_precio",
      interest: "Sombrero pelo de conejo",
    });

    // Recién consultó: todavía no venció la demora de 30 min
    expect(getRecoverableCustomers(Date.now())).toHaveLength(0);

    // 45 minutos después: ya es elegible para recuperación
    const futureNow = Date.now() + 45 * 60 * 1000;
    const due = getRecoverableCustomers(futureNow);
    expect(due).toHaveLength(1);
    expect(due[0]!.id).toBe(profile.id);

    const msg = buildRecoveryMessage(due[0]!, getNahueState().settings);
    expect(msg).toContain("Federico");
    expect(msg).toContain("Sombrero pelo de conejo");

    // Al marcar seguimiento enviado ya no se vuelve a disparar
    const afterSend = markCustomerRecoverySent(profile.id, msg);
    expect(afterSend?.purchaseStage).toBe("recuperar");
    expect(getRecoverableCustomers(futureNow + 10 * 60 * 1000)).toHaveLength(0);

    // Si el cliente se marca como cerrado tampoco reaparece
    updateCustomerFromUi(profile.id, { purchaseStage: "cerrado" });
    expect(getRecoverableCustomers(futureNow + 60 * 60 * 1000)).toHaveLength(0);
  });

  it("gestiona stock ágil con cambio automático de disponibilidad y reversión auditable", () => {
    const item = upsertCatalogItemFromUi({
      name: "Sombrero Puna Pelo de Conejo",
      price: 120000,
      stockQuantity: 1,
    });
    expect(item.available).toBe(true);

    // Bajar a 0 lo marca sin stock automáticamente
    const zeroed = adjustCatalogStockFromUi(item.id, { delta: -1 });
    expect(zeroed?.stockQuantity).toBe(0);
    expect(zeroed?.available).toBe(false);

    // Revertir último cambio restaura el stock a 1 y disponible
    const rev = revertChangeById({
      actorPhone: "web-admin",
      actorName: "Panel Web",
      channel: "web",
    });
    expect(rev.ok).toBe(true);
    const restored = getNahueState().catalog.find((c) => c.id === item.id);
    expect(restored?.stockQuantity).toBe(1);
    expect(restored?.available).toBe(true);
  });
});
