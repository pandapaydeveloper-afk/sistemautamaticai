import { NextResponse, type NextRequest } from "next/server";
import {
  createStoreOrder,
  flushNahueStateToCloud,
  getStoreOrderByIdOrNumber,
  markStoreOrderPaid,
  syncNahueStateFromCloud,
} from "@/modules/ai/store";
import { ensureValidMercadoPagoAccessToken } from "@/modules/commerce/mercadopago";
import type {
  CartSelectionInput,
  StorePurchaseMode,
} from "@/modules/commerce/pricing";

function resolveAppOrigin(request: NextRequest): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured && !configured.includes("localhost")) {
    return configured.replace(/\/+$/, "");
  }
  return new URL(request.url).origin.replace(/\/+$/, "");
}

export async function POST(request: NextRequest) {
  let body: {
    customerName?: string;
    customerPhone?: string;
    customerEmail?: string;
    shippingAddress?: string;
    notes?: string;
    items?: CartSelectionInput[];
    promoCode?: string | null;
    paymentMethod?: "mercadopago" | "transferencia";
    purchaseMode?: StorePurchaseMode;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }

  const customerName = String(body.customerName ?? "").trim();
  const customerPhone = String(body.customerPhone ?? "").trim();
  const paymentMethod =
    body.paymentMethod === "transferencia" ? "transferencia" : "mercadopago";
  const purchaseMode: StorePurchaseMode =
    body.purchaseMode === "mayorista" ? "mayorista" : "minorista";
  const items = Array.isArray(body.items) ? body.items : [];

  if (customerName.length < 2 || customerPhone.replace(/\D/g, "").length < 6) {
    return NextResponse.json(
      { error: "Ingresá tu nombre y WhatsApp para coordinar el pedido." },
      { status: 400 },
    );
  }

  const state = await syncNahueStateFromCloud();
  if (!state.settings.storeEnabled) {
    return NextResponse.json(
      { error: "La tienda web está pausada temporalmente desde el panel." },
      { status: 403 },
    );
  }
  if (purchaseMode === "mayorista" && !state.settings.wholesaleEnabled) {
    return NextResponse.json(
      { error: "La sección al por mayor está pausada temporalmente desde el panel." },
      { status: 403 },
    );
  }

  const mpToken = await ensureValidMercadoPagoAccessToken();
  const appOrigin = resolveAppOrigin(request);

  const created = createStoreOrder({
    customerName,
    customerPhone,
    customerEmail: body.customerEmail,
    shippingAddress: body.shippingAddress,
    notes: body.notes,
    items,
    promoCode: body.promoCode,
    paymentMethod,
    purchaseMode,
    paymentProvider:
      paymentMethod === "transferencia"
        ? "transferencia_directa"
        : mpToken
          ? "mercadopago_live"
          : "mercadopago_simulator",
  });

  if (!created.ok || !created.order) {
    return NextResponse.json(
      { error: created.error || "No se pudo crear el pedido." },
      { status: 400 },
    );
  }

  const order = created.order;

  // Si elige Mercado Pago y hay Access Token real configurado, creamos preferencia en MP
  if (paymentMethod === "mercadopago" && mpToken) {
    try {
      const mpRes = await fetch(
        "https://api.mercadopago.com/checkout/preferences",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${mpToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            external_reference: order.orderNumber,
            items: [
              {
                id: order.orderNumber,
                title: `${state.settings.businessName} — Pedido ${order.orderNumber} (${order.items.map((i) => `${i.quantity}x ${i.name}`).join(", ")})`.slice(
                  0,
                  250,
                ),
                quantity: 1,
                currency_id: "ARS",
                unit_price: order.totalArs,
              },
            ],
            payer: {
              name: order.customerName,
              email: order.customerEmail || "cliente@andino.ar",
            },
            notification_url: `${appOrigin}/api/webhooks/mercadopago`,
            back_urls: {
              success: `${appOrigin}/tienda?order=${encodeURIComponent(order.orderNumber)}&mp=approved`,
              pending: `${appOrigin}/tienda?order=${encodeURIComponent(order.orderNumber)}&mp=pending`,
              failure: `${appOrigin}/tienda?order=${encodeURIComponent(order.orderNumber)}&mp=failure`,
            },
            auto_return: "approved",
          }),
        },
      );

      if (mpRes.ok) {
        const pref = (await mpRes.json()) as {
          id?: string;
          init_point?: string;
          sandbox_init_point?: string;
        };
        order.mpPreferenceId = pref.id ?? null;
        order.mpInitPoint = pref.init_point ?? pref.sandbox_init_point ?? null;
        order.paymentProvider = "mercadopago_live";
      }
    } catch (err) {
      console.error("[MercadoPago Preference Error]", err);
    }
  }

  await flushNahueStateToCloud();

  return NextResponse.json(
    {
      ok: true,
      order,
      checkoutMode: order.paymentProvider,
      redirectUrl: order.mpInitPoint,
    },
    { status: 201 },
  );
}

export async function PATCH(request: NextRequest) {
  let body: {
    orderIdOrNumber?: string;
    action?: "simulate_approve";
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }

  if (!body.orderIdOrNumber || body.action !== "simulate_approve") {
    return NextResponse.json({ error: "Acción inválida." }, { status: 400 });
  }

  await syncNahueStateFromCloud();
  const existing = getStoreOrderByIdOrNumber(body.orderIdOrNumber);
  if (!existing) {
    return NextResponse.json(
      { error: "Pedido no encontrado." },
      { status: 404 },
    );
  }

  // En modo live con token real solo el webhook oficial debería aprobar, pero permitimos simular cuando es simulador local
  if (existing.paymentProvider === "mercadopago_live") {
    return NextResponse.json(
      {
        error:
          "Este pedido usa Mercado Pago en vivo y se confirma automáticamente al recibir el pago.",
      },
      { status: 403 },
    );
  }

  const paid = markStoreOrderPaid({
    orderIdOrNumber: existing.id,
    mpPaymentId: `SIM-${Date.now()}`,
  });
  await flushNahueStateToCloud();

  return NextResponse.json(paid);
}
