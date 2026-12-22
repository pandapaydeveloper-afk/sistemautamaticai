import { NextResponse, type NextRequest } from "next/server";
import {
  addFaqItem,
  adjustCatalogStockFromUi,
  applyAdminOperations,
  deleteCatalogItemFromUi,
  deleteFaqItem,
  flushNahueStateToCloud,
  getRecoverableCustomers,
  revertChangeById,
  setBotEnabledFromUi,
  syncNahueStateFromCloud,
  toggleCatalogItemFromUi,
  toggleFaqItem,
  updateCustomerFromUi,
  updateNahueSettings,
  updateOpenAiBudgetFromUi,
  upsertCatalogItemFromUi,
  type CustomerStage,
  type NahueSettings,
} from "@/modules/ai/store";
import { getPanelSession } from "@/modules/auth/panelAuth";

export async function GET() {
  const state = await syncNahueStateFromCloud();
  const recoverableIds = getRecoverableCustomers().map((c) => c.id);
  return NextResponse.json({
    settings: state.settings,
    billing: state.billing,
    catalog: state.catalog,
    faqs: state.faqs,
    customers: state.customers,
    recoverableIds,
    pausedPhones: state.pausedPhones,
    pendingActions: Object.values(state.pendingActions),
    history: state.history.map((h) => ({
      id: h.id,
      code: h.code,
      createdAt: h.createdAt,
      actorPhone: h.actorPhone,
      actorName: h.actorName,
      channel: h.channel,
      inputType: h.inputType,
      rawCommand: h.rawCommand,
      summary: h.summary,
      revertedAt: h.revertedAt,
      revertedBy: h.revertedBy,
    })),
    logs: state.logs,
  });
}

export async function POST(request: NextRequest) {
  const session = await getPanelSession();
  if (!session.authenticated) {
    return NextResponse.json(
      {
        error:
          "Iniciá sesión en /panel con tu usuario y contraseña para aplicar cambios.",
      },
      { status: 401 },
    );
  }

  let body: {
    action?:
      | "set_bot_enabled"
      | "update_openai_budget"
      | "update_settings"
      | "add_faq"
      | "toggle_faq"
      | "delete_faq"
      | "upsert_catalog"
      | "adjust_catalog_stock"
      | "toggle_catalog"
      | "delete_catalog"
      | "update_customer"
      | "toggle_pause_phone"
      | "revert_change";
    botEnabled?: boolean;
    budgetMode?: "add_topup" | "set_remaining";
    amountUsd?: number;
    settings?: Partial<NahueSettings>;
    faq?: { question?: string; answer?: string; keywords?: string[] };
    faqId?: string;
    catalogItem?: {
      id?: string;
      name?: string;
      price?: number;
      category?: string;
      description?: string;
      specs?: string;
      imageUrl?: string;
      stockQuantity?: number;
      available?: boolean;
    };
    catalogId?: string;
    delta?: number;
    stockQuantity?: number;
    customerId?: string;
    customerPatch?: {
      name?: string | null;
      purchaseStage?: CustomerStage;
      notes?: string;
    };
    phone?: string;
    paused?: boolean;
    changeId?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }

  await syncNahueStateFromCloud();

  if (body.action === "set_bot_enabled" && typeof body.botEnabled === "boolean") {
    const updated = setBotEnabledFromUi(body.botEnabled);
    await flushNahueStateToCloud();
    return NextResponse.json({ settings: updated });
  }

  if (
    body.action === "update_openai_budget" &&
    typeof body.amountUsd === "number" &&
    Number.isFinite(body.amountUsd) &&
    body.amountUsd >= 0
  ) {
    const billing = updateOpenAiBudgetFromUi({
      mode: body.budgetMode === "add_topup" ? "add_topup" : "set_remaining",
      amountUsd: body.amountUsd,
    });
    await flushNahueStateToCloud();
    return NextResponse.json({ billing });
  }

  if (body.action === "update_settings" && body.settings) {
    const updated = updateNahueSettings(body.settings);
    await flushNahueStateToCloud();
    return NextResponse.json({ settings: updated });
  }

  if (body.action === "upsert_catalog" && body.catalogItem) {
    const name = (body.catalogItem.name ?? "").trim();
    const price = Number(body.catalogItem.price);
    if (name.length < 2 || !Number.isFinite(price) || price <= 0) {
      return NextResponse.json(
        { error: "Ingresá un nombre válido y un precio mayor a 0." },
        { status: 400 },
      );
    }
    const imageUrl = body.catalogItem.imageUrl?.trim();
    if (imageUrl && imageUrl.length > 260_000) {
      return NextResponse.json(
        { error: "La imagen procesada supera el límite recomendado. Probá subir otra foto." },
        { status: 400 },
      );
    }
    const item = upsertCatalogItemFromUi({
      id: body.catalogItem.id,
      name,
      price,
      category: body.catalogItem.category,
      description: body.catalogItem.description,
      specs: body.catalogItem.specs,
      imageUrl,
      stockQuantity:
        typeof body.catalogItem.stockQuantity === "number"
          ? body.catalogItem.stockQuantity
          : undefined,
      available: body.catalogItem.available,
    });
    await flushNahueStateToCloud();
    return NextResponse.json({ catalogItem: item }, { status: 201 });
  }

  if (body.action === "adjust_catalog_stock" && body.catalogId) {
    const updated = adjustCatalogStockFromUi(body.catalogId, {
      delta: typeof body.delta === "number" ? body.delta : undefined,
      stockQuantity:
        typeof body.stockQuantity === "number" ? body.stockQuantity : undefined,
    });
    if (!updated) {
      return NextResponse.json(
        { error: "Producto no encontrado." },
        { status: 404 },
      );
    }
    await flushNahueStateToCloud();
    return NextResponse.json({ catalogItem: updated });
  }

  if (body.action === "update_customer" && body.customerId && body.customerPatch) {
    const updated = updateCustomerFromUi(body.customerId, body.customerPatch);
    if (!updated) {
      return NextResponse.json(
        { error: "Cliente no encontrado." },
        { status: 404 },
      );
    }
    await flushNahueStateToCloud();
    return NextResponse.json({ customer: updated });
  }

  if (body.action === "toggle_catalog" && body.catalogId) {
    const updated = toggleCatalogItemFromUi(body.catalogId);
    if (!updated) {
      return NextResponse.json(
        { error: "Producto no encontrado." },
        { status: 404 },
      );
    }
    await flushNahueStateToCloud();
    return NextResponse.json({ catalogItem: updated });
  }

  if (body.action === "delete_catalog" && body.catalogId) {
    const ok = deleteCatalogItemFromUi(body.catalogId);
    await flushNahueStateToCloud();
    return NextResponse.json({ ok });
  }

  if (body.action === "add_faq" && body.faq) {
    const question = (body.faq.question ?? "").trim();
    const answer = (body.faq.answer ?? "").trim();
    if (question.length < 3 || answer.length < 3) {
      return NextResponse.json(
        { error: "Pregunta y respuesta deben tener al menos 3 caracteres." },
        { status: 400 },
      );
    }
    const created = addFaqItem({
      question,
      answer,
      keywords: Array.isArray(body.faq.keywords) ? body.faq.keywords : [],
    });
    await flushNahueStateToCloud();
    return NextResponse.json({ faq: created }, { status: 201 });
  }

  if (body.action === "toggle_faq" && body.faqId) {
    const updated = toggleFaqItem(body.faqId);
    if (!updated) {
      return NextResponse.json({ error: "FAQ no encontrada." }, { status: 404 });
    }
    await flushNahueStateToCloud();
    return NextResponse.json({ faq: updated });
  }

  if (body.action === "delete_faq" && body.faqId) {
    const removed = deleteFaqItem(body.faqId);
    await flushNahueStateToCloud();
    return NextResponse.json({ ok: removed });
  }

  if (body.action === "toggle_pause_phone" && body.phone) {
    const paused = Boolean(body.paused);
    const result = applyAdminOperations({
      operations: [{ type: "pause_customer", phone: body.phone, paused }],
      summary: `${paused ? "Pausado" : "Reactivado"} el bot para ${body.phone}`,
      actorPhone: "web-admin",
      actorName: "Panel Web",
      channel: "web",
      inputType: "ui",
      rawCommand: `pause_customer:${body.phone}:${paused}`,
    });
    await flushNahueStateToCloud();
    return NextResponse.json(result);
  }

  if (body.action === "revert_change") {
    const reverted = revertChangeById({
      changeIdOrCode: body.changeId,
      actorPhone: "web-admin",
      actorName: "Panel Web",
      channel: "web",
    });
    await flushNahueStateToCloud();
    return NextResponse.json(reverted, { status: reverted.ok ? 200 : 400 });
  }

  return NextResponse.json({ error: "Acción inválida." }, { status: 400 });
}
