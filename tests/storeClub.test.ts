import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildKnowledgeFallbackReply } from "../src/modules/ai/responder";
import {
  createStoreOrder,
  findClubMemberByPhoneOrCode,
  getNahueState,
  markStoreOrderPaid,
  resetNahueStateForTests,
  seedDemoCatalogFromUi,
  settleMemberCreditsFromUi,
  upsertClubMemberFromUi,
  upsertMembershipTierFromUi,
} from "../src/modules/ai/store";
import { calculateStoreQuote } from "../src/modules/commerce/pricing";

let tempDir = "";

beforeEach(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "nahue-store-club-"));
  process.env.NAHUE_DB_PATH = path.join(tempDir, "nahue-db.json");
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  resetNahueStateForTests();
});

afterEach(() => {
  delete process.env.NAHUE_DB_PATH;
  try {
    fs.rmSync(tempDir, { recursive: true, force: true });
  } catch {
    // Limpieza silenciosa
  }
});

describe("Tienda online con Mercado Pago + Club Andino (Membresías y Afiliados)", () => {
  it("calcula descuentos de socio, transferencia, envío bonificado y comisión de afiliado", () => {
    const catalog = seedDemoCatalogFromUi();
    const state = getNahueState();
    const gaucho = catalog.find((c) => c.id === "cat-andino-gaucho")!;
    expect(gaucho.price).toBe(85000);

    // Con código ANDINO-VIP (20% OFF + envío bonificado + 10% comisión) + transferencia (10% OFF)
    const quote = calculateStoreQuote({
      items: [{ catalogId: gaucho.id, quantity: 1, variant: "Talle 57 cm" }],
      catalog: state.catalog,
      settings: state.settings,
      membershipTiers: state.membershipTiers,
      clubMembers: state.clubMembers,
      promoCode: "andino-vip",
      customerPhone: "+5493881112233",
      paymentMethod: "transferencia",
    });

    expect(quote.subtotalArs).toBe(85000);
    expect(quote.memberDiscountArs).toBe(17000); // 20% de 85000
    expect(quote.transferDiscountArs).toBe(6800); // 10% de 68000
    expect(quote.shippingArs).toBe(0); // bonificado por Artesano VIP
    expect(quote.totalArs).toBe(61200);
    expect(quote.affiliateCommissionArs).toBe(6120); // 10% de 61200
  });

  it("crea pedido, descuenta stock en vivo al aprobar pago, acredita comisión de forma idempotente", () => {
    const catalog = seedDemoCatalogFromUi();
    const cordillera = catalog.find((c) => c.id === "cat-andino-cordillera")!;
    const stockInicial = cordillera.stockQuantity ?? 0;

    const created = createStoreOrder({
      customerName: "María López",
      customerPhone: "+5491144445555",
      items: [
        { catalogId: cordillera.id, quantity: 2, variant: "Talle 59 cm" },
      ],
      promoCode: "ANDINO-VIP",
      paymentMethod: "mercadopago",
    });

    expect(created.ok).toBe(true);
    expect(created.order?.status).toBe("pendiente");

    const paid1 = markStoreOrderPaid({
      orderIdOrNumber: created.order!.orderNumber,
      mpPaymentId: "MP-123",
    });
    expect(paid1.ok).toBe(true);
    expect(paid1.order?.status).toBe("pagado");

    // Verifica stock descontado en vivo
    const afterStock =
      getNahueState().catalog.find((c) => c.id === cordillera.id)
        ?.stockQuantity ?? 0;
    expect(afterStock).toBe(stockInicial - 2);

    // Verifica comisión acreditada al socio ANDINO-VIP
    const ambassador = getNahueState().clubMembers.find(
      (m) => m.referralCode === "ANDINO-VIP",
    )!;
    expect(ambassador.totalOrdersReferred).toBe(1);
    expect(ambassador.affiliateCreditsArs).toBe(
      created.order!.affiliateCommissionArs,
    );

    // Reintento idempotente (webhook repetido) no vuelve a descontar ni sumar comisión
    const paid2 = markStoreOrderPaid({
      orderIdOrNumber: created.order!.id,
      mpPaymentId: "MP-123",
    });
    expect(paid2.alreadyPaid).toBe(true);
    expect(
      getNahueState().catalog.find((c) => c.id === cordillera.id)
        ?.stockQuantity,
    ).toBe(stockInicial - 2);
  });

  it("permite editar planes y socios desde el panel y el bot reconoce al socio en consultas", () => {
    seedDemoCatalogFromUi();
    const customTier = upsertMembershipTierFromUi({
      name: "Coleccionista Oro",
      monthlyPrice: 35000,
      discountPercent: 25,
      affiliateCommissionPercent: 12,
      freeShipping: true,
      earlyAccessHours: 72,
    });
    const member = upsertClubMemberFromUi({
      name: "Valentín Ruiz",
      phone: "+5493887778899",
      tierId: customTier.id,
      referralCode: "VALEN-ORO",
      status: "activo",
    });

    const found = findClubMemberByPhoneOrCode({ phone: "5493887778899" });
    expect(found?.member.id).toBe(member.id);
    expect(found?.tier.discountPercent).toBe(25);

    const state = getNahueState();
    const botReply = buildKnowledgeFallbackReply({
      messages: [{ role: "user", content: "¿Cuánto sale el Sombrero Gaucho?" }],
      settings: state.settings,
      faqs: state.faqs,
      catalog: state.catalog,
      customerName: member.name,
      clubInfo: found,
      membershipTiers: state.membershipTiers,
      storeUrl: "http://localhost:3000/tienda",
    });

    expect(botReply.reply).toContain("VALEN-ORO");
    expect(botReply.reply).toContain("25% OFF");
    expect(botReply.reply).toContain("http://localhost:3000/tienda");
  });

  it("aplica tarifa mayorista con mínimo configurable de unidades y bloquea por debajo del mínimo", () => {
    const catalog = seedDemoCatalogFromUi();
    const state = getNahueState();
    const gaucho = catalog.find((c) => c.id === "cat-andino-gaucho")!; // $85.000, stock 6
    const altiplano = catalog.find((c) => c.id === "cat-andino-altiplano")!; // $96.000, stock 5

    // Por debajo del mínimo (5 u.): muestra error y unidades faltantes
    const underMin = calculateStoreQuote({
      items: [{ catalogId: gaucho.id, quantity: 3 }],
      catalog: state.catalog,
      settings: state.settings,
      membershipTiers: state.membershipTiers,
      clubMembers: state.clubMembers,
      paymentMethod: "mercadopago",
      purchaseMode: "mayorista",
    });
    expect(underMin.missingWholesaleUnits).toBe(2);
    expect(underMin.errors.length).toBeGreaterThan(0);

    // Al llegar a 5 unidades surtidas: aplica 25% OFF mayorista + 10% transferencia
    const validWholesale = calculateStoreQuote({
      items: [
        { catalogId: gaucho.id, quantity: 3 },
        { catalogId: altiplano.id, quantity: 2 },
      ],
      catalog: state.catalog,
      settings: state.settings,
      membershipTiers: state.membershipTiers,
      clubMembers: state.clubMembers,
      paymentMethod: "transferencia",
      purchaseMode: "mayorista",
    });

    expect(validWholesale.errors).toHaveLength(0);
    expect(validWholesale.totalUnits).toBe(5);
    // 3 * 63.750 + 2 * 72.000 = 191.250 + 144.000 = 335.250
    expect(validWholesale.subtotalArs).toBe(335250);
    expect(validWholesale.wholesaleSavingsArs).toBe(111750);
    expect(validWholesale.transferDiscountArs).toBe(33525);
  });

  it("liquida comisiones acumuladas de afiliados dejando registro en el historial", () => {
    const catalog = seedDemoCatalogFromUi();
    const cordillera = catalog.find((c) => c.id === "cat-andino-cordillera")!;
    const created = createStoreOrder({
      customerName: "Pedro Gómez",
      customerPhone: "+5491155556666",
      items: [{ catalogId: cordillera.id, quantity: 1 }],
      promoCode: "ANDINO-VIP",
      paymentMethod: "mercadopago",
    });
    markStoreOrderPaid({ orderIdOrNumber: created.order!.id });

    const beforeSettle = getNahueState().clubMembers.find(
      (m) => m.referralCode === "ANDINO-VIP",
    )!;
    const expectedCredit = beforeSettle.affiliateCreditsArs;
    expect(expectedCredit).toBeGreaterThan(0);

    const settled = settleMemberCreditsFromUi(beforeSettle.id);
    expect(settled.ok).toBe(true);
    expect(settled.settledAmount).toBe(expectedCredit);
    expect(settled.member?.affiliateCreditsArs).toBe(0);
    expect(getNahueState().history[0]?.summary).toContain(
      "Comisión de afiliado liquidada",
    );
  });
});
