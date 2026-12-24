import { NextResponse, type NextRequest } from "next/server";
import {
  flushNahueStateToCloud,
  getMercadoPagoConnectionSummary,
  markStoreOrderPaid,
  syncNahueStateFromCloud,
} from "@/modules/ai/store";
import { ensureValidMercadoPagoAccessToken } from "@/modules/commerce/mercadopago";

export async function GET() {
  await syncNahueStateFromCloud();
  const mp = getMercadoPagoConnectionSummary();
  return NextResponse.json({
    ok: true,
    webhook: "mercadopago",
    configured: mp.configured,
    source: mp.source,
  });
}

export async function POST(request: NextRequest) {
  let body: {
    type?: string;
    topic?: string;
    action?: string;
    data?: { id?: string | number };
    id?: string | number;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: true, ignored: true });
  }

  const { searchParams } = new URL(request.url);
  const topic = body.type || body.topic || searchParams.get("topic") || "";
  const paymentId =
    body.data?.id ?? body.id ?? searchParams.get("data.id") ?? searchParams.get("id");

  if (!paymentId || (topic && !topic.includes("payment"))) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  await syncNahueStateFromCloud();
  const mpToken = await ensureValidMercadoPagoAccessToken();
  if (!mpToken) {
    return NextResponse.json({ ok: true, ignored: true, reason: "no_token" });
  }

  try {
    const res = await fetch(
      `https://api.mercadopago.com/v1/payments/${encodeURIComponent(String(paymentId))}`,
      {
        headers: { Authorization: `Bearer ${mpToken}` },
      },
    );
    if (!res.ok) {
      return NextResponse.json({ ok: false }, { status: 502 });
    }
    const payment = (await res.json()) as {
      status?: string;
      external_reference?: string;
    };

    if (payment.status === "approved" && payment.external_reference) {
      markStoreOrderPaid({
        orderIdOrNumber: payment.external_reference,
        mpPaymentId: String(paymentId),
      });
      await flushNahueStateToCloud();
    }

    return NextResponse.json({ ok: true, status: payment.status ?? null });
  } catch (err) {
    console.error("[MercadoPago Webhook Error]", err);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
