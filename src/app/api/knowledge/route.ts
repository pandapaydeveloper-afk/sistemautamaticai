import { NextResponse, type NextRequest } from "next/server";
import {
  addFaqItem,
  adjustCatalogStockFromUi,
  applyAdminOperations,
  buildAdminVerificationWhatsAppText,
  cancelPendingAdminPhoneVerification,
  deleteCatalogItemFromUi,
  deleteClubMemberFromUi,
  deleteFaqItem,
  deleteMembershipTierFromUi,
  flushNahueStateToCloud,
  getMercadoPagoConnectionSummary,
  getNahueState,
  getRecoverableCustomers,
  requestAdminPhoneChangeVerification,
  revertChangeById,
  seedDemoCatalogFromUi,
  setBotEnabledFromUi,
  settleMemberCreditsFromUi,
  syncNahueStateFromCloud,
  toggleCatalogItemFromUi,
  toggleClubMemberStatusFromUi,
  toggleFaqItem,
  toggleMembershipTierFromUi,
  updateCustomerFromUi,
  updateNahueSettings,
  updateOpenAiBudgetFromUi,
  updatePendingAdminDeliveryStatus,
  updateStoreOrderStatusFromUi,
  upsertCatalogItemFromUi,
  upsertClubMemberFromUi,
  upsertMembershipTierFromUi,
  type ClubMemberStatus,
  type CustomerStage,
  type NahueSettings,
  type StoreOrderStatus,
} from "@/modules/ai/store";
import { sendOutboundWhatsAppText } from "@/modules/ai/whatsappSender";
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
    membershipTiers: state.membershipTiers,
    clubMembers: state.clubMembers,
    orders: state.orders,
    pausedPhones: state.pausedPhones,
    pendingActions: Object.values(state.pendingActions),
    pendingAdminVerification: state.pendingAdminVerification,
    mpConnection: getMercadoPagoConnectionSummary(),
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
      | "seed_demo_catalog"
      | "upsert_tier"
      | "toggle_tier"
      | "delete_tier"
      | "upsert_member"
      | "toggle_member"
      | "delete_member"
      | "settle_member_credits"
      | "update_order_status"
      | "update_customer"
      | "toggle_pause_phone"
      | "request_admin_phone_change"
      | "resend_admin_phone_verification"
      | "cancel_admin_phone_change"
      | "revert_change";
    tier?: {
      id?: string;
      name?: string;
      badge?: string;
      monthlyPrice?: number;
      annualPrice?: number;
      discountPercent?: number;
      affiliateCommissionPercent?: number;
      freeShipping?: boolean;
      earlyAccessHours?: number;
      perks?: string[];
      active?: boolean;
    };
    tierId?: string;
    member?: {
      id?: string;
      name?: string;
      phone?: string;
      email?: string;
      tierId?: string;
      referralCode?: string;
      billingCycle?: "mensual" | "anual";
      status?: ClubMemberStatus;
      referredByCode?: string | null;
      notes?: string;
    };
    memberId?: string;
    memberStatus?: ClubMemberStatus;
    orderId?: string;
    orderStatus?: StoreOrderStatus;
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
      wholesalePrice?: number | null;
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

  if (body.action === "request_admin_phone_change") {
    const rawPhone = (body.phone ?? "").trim();
    if (rawPhone.replace(/\D/g, "").length < 8) {
      return NextResponse.json(
        { error: "Ingresá un número de WhatsApp válido (con código de país y área, ej: +549388...)." },
        { status: 400 },
      );
    }
    const state = getNahueState();
    const pending = requestAdminPhoneChangeVerification({
      newPhone: rawPhone,
      requestedBy: session.username || state.settings.adminName,
    });
    const textMsg = buildAdminVerificationWhatsAppText({
      adminName: state.settings.adminName,
      businessName: state.settings.businessName,
      code: pending.code,
    });
    const sent = await sendOutboundWhatsAppText({
      to: pending.phone,
      body: textMsg,
    });
    updatePendingAdminDeliveryStatus({
      deliveryChannel: sent.channel,
      deliveryOk: sent.ok,
      deliveryDetail: sent.detail ?? null,
      sentMessageId: sent.sentMessageId ?? null,
    });
    await flushNahueStateToCloud();
    return NextResponse.json({
      pendingAdminVerification: getNahueState().pendingAdminVerification,
      deliveryOk: sent.ok,
      deliveryChannel: sent.channel,
      deliveryDetail: sent.detail ?? null,
    });
  }

  if (body.action === "resend_admin_phone_verification") {
    const state = getNahueState();
    const pending = state.pendingAdminVerification;
    if (!pending) {
      return NextResponse.json(
        { error: "No hay una verificación pendiente para reenviar." },
        { status: 400 },
      );
    }
    const textMsg = buildAdminVerificationWhatsAppText({
      adminName: state.settings.adminName,
      businessName: state.settings.businessName,
      code: pending.code,
    });
    const sent = await sendOutboundWhatsAppText({
      to: pending.phone,
      body: textMsg,
    });
    updatePendingAdminDeliveryStatus({
      deliveryChannel: sent.channel,
      deliveryOk: sent.ok,
      deliveryDetail: sent.detail ?? null,
      sentMessageId: sent.sentMessageId ?? null,
    });
    await flushNahueStateToCloud();
    return NextResponse.json({
      pendingAdminVerification: getNahueState().pendingAdminVerification,
      deliveryOk: sent.ok,
      deliveryChannel: sent.channel,
      deliveryDetail: sent.detail ?? null,
    });
  }

  if (body.action === "cancel_admin_phone_change") {
    cancelPendingAdminPhoneVerification();
    await flushNahueStateToCloud();
    return NextResponse.json({ pendingAdminVerification: null });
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
      wholesalePrice:
        typeof body.catalogItem.wholesalePrice === "number" &&
        body.catalogItem.wholesalePrice > 0
          ? body.catalogItem.wholesalePrice
          : body.catalogItem.wholesalePrice === null
            ? null
            : undefined,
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

  if (body.action === "seed_demo_catalog") {
    const catalog = seedDemoCatalogFromUi();
    await flushNahueStateToCloud();
    return NextResponse.json({ catalog });
  }

  if (body.action === "upsert_tier" && body.tier) {
    const name = (body.tier.name ?? "").trim();
    if (name.length < 2) {
      return NextResponse.json(
        { error: "Ingresá un nombre para el plan de membresía." },
        { status: 400 },
      );
    }
    const tier = upsertMembershipTierFromUi({
      id: body.tier.id,
      name,
      badge: body.tier.badge,
      monthlyPrice: Number(body.tier.monthlyPrice ?? 0),
      annualPrice:
        typeof body.tier.annualPrice === "number"
          ? body.tier.annualPrice
          : undefined,
      discountPercent: Number(body.tier.discountPercent ?? 0),
      affiliateCommissionPercent: Number(
        body.tier.affiliateCommissionPercent ?? 0,
      ),
      freeShipping: Boolean(body.tier.freeShipping),
      earlyAccessHours: Number(body.tier.earlyAccessHours ?? 0),
      perks: Array.isArray(body.tier.perks) ? body.tier.perks : undefined,
      active: body.tier.active,
    });
    await flushNahueStateToCloud();
    return NextResponse.json({ tier }, { status: 201 });
  }

  if (body.action === "toggle_tier" && body.tierId) {
    const updated = toggleMembershipTierFromUi(body.tierId);
    if (!updated) {
      return NextResponse.json({ error: "Plan no encontrado." }, { status: 404 });
    }
    await flushNahueStateToCloud();
    return NextResponse.json({ tier: updated });
  }

  if (body.action === "delete_tier" && body.tierId) {
    const ok = deleteMembershipTierFromUi(body.tierId);
    await flushNahueStateToCloud();
    return NextResponse.json({ ok });
  }

  if (body.action === "upsert_member" && body.member) {
    const name = (body.member.name ?? "").trim();
    const phone = (body.member.phone ?? "").trim();
    if (name.length < 2 || phone.replace(/\D/g, "").length < 6) {
      return NextResponse.json(
        { error: "Ingresá nombre y WhatsApp válido para el socio." },
        { status: 400 },
      );
    }
    const member = upsertClubMemberFromUi({
      id: body.member.id,
      name,
      phone,
      email: body.member.email,
      tierId: body.member.tierId ?? "tier-socio-clasico",
      referralCode: body.member.referralCode,
      billingCycle: body.member.billingCycle,
      status: body.member.status,
      referredByCode: body.member.referredByCode,
      notes: body.member.notes,
    });
    await flushNahueStateToCloud();
    return NextResponse.json({ member }, { status: 201 });
  }

  if (body.action === "toggle_member" && body.memberId) {
    const updated = toggleClubMemberStatusFromUi(
      body.memberId,
      body.memberStatus,
    );
    if (!updated) {
      return NextResponse.json({ error: "Socio no encontrado." }, { status: 404 });
    }
    await flushNahueStateToCloud();
    return NextResponse.json({ member: updated });
  }

  if (body.action === "delete_member" && body.memberId) {
    const ok = deleteClubMemberFromUi(body.memberId);
    await flushNahueStateToCloud();
    return NextResponse.json({ ok });
  }

  if (body.action === "settle_member_credits" && body.memberId) {
    const settled = settleMemberCreditsFromUi(body.memberId);
    if (!settled.member) {
      return NextResponse.json({ error: "Socio no encontrado." }, { status: 404 });
    }
    await flushNahueStateToCloud();
    return NextResponse.json(settled);
  }

  if (body.action === "update_order_status" && body.orderId && body.orderStatus) {
    const updated = updateStoreOrderStatusFromUi(body.orderId, body.orderStatus);
    if (!updated) {
      return NextResponse.json({ error: "Pedido no encontrado." }, { status: 404 });
    }
    await flushNahueStateToCloud();
    return NextResponse.json({ order: updated });
  }

  return NextResponse.json({ error: "Acción inválida." }, { status: 400 });
}
