import { NextResponse, type NextRequest } from "next/server";
import {
  appendActivityLog,
  buildRecoveryMessage,
  flushNahueStateToCloud,
  getRecoverableCustomers,
  markCustomerRecoverySent,
  normalizePhoneDigits,
  syncNahueStateFromCloud,
  type CustomerProfile,
} from "@/modules/ai/store";
import { getPanelSession } from "@/modules/auth/panelAuth";

export const maxDuration = 60;

async function isAuthorizedRequest(request: NextRequest): Promise<boolean> {
  const session = await getPanelSession();
  if (session.authenticated) return true;

  const cronSecret = process.env.RECOVERY_CRON_SECRET?.trim();
  if (!cronSecret) return false;

  const { searchParams } = new URL(request.url);
  const provided =
    request.headers.get("x-recovery-secret")?.trim() ||
    searchParams.get("secret")?.trim() ||
    "";
  return provided === cronSecret;
}

async function sendEvolutionRecoveryText(
  to: string,
  body: string,
): Promise<{ ok: boolean; detail?: string }> {
  const url = (process.env.EVOLUTION_API_URL?.trim() ?? "").replace(/\/+$/, "");
  const apiKey = process.env.EVOLUTION_API_KEY?.trim() ?? "";
  const instance = process.env.EVOLUTION_INSTANCE?.trim() ?? "";

  if (!url || !apiKey || !instance) {
    return {
      ok: false,
      detail: "Evolution API no configurada (se registró el seguimiento en el CRM).",
    };
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 16000);
    const res = await fetch(
      `${url}/message/sendText/${encodeURIComponent(instance)}`,
      {
        method: "POST",
        headers: {
          apikey: apiKey,
          "Content-Type": "application/json",
        },
        signal: controller.signal,
        body: JSON.stringify({
          number: to,
          text: body.replace(/\*\*([^*]+)\*\*/g, "*$1*"),
        }),
      },
    );
    clearTimeout(timeout);
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      return { ok: false, detail: `HTTP ${res.status}: ${detail.slice(0, 120)}` };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      detail: err instanceof Error ? err.message : "Error de red con Evolution API",
    };
  }
}

async function dispatchRecoveryForCustomer(
  customer: CustomerProfile,
  message: string,
): Promise<{
  customerId: string;
  customerName: string;
  channel: "whatsapp" | "web";
  deliveredViaWhatsApp: boolean;
  detail: string;
  message: string;
}> {
  const digits = normalizePhoneDigits(customer.phone);
  let deliveredViaWhatsApp = false;
  let detail = "Seguimiento registrado en el CRM (canal simulador web).";

  if (customer.channel === "whatsapp" && digits.length >= 8) {
    const sent = await sendEvolutionRecoveryText(digits, message);
    deliveredViaWhatsApp = sent.ok;
    detail = sent.ok
      ? "Mensaje de seguimiento enviado por WhatsApp."
      : sent.detail || "No se pudo entregar por WhatsApp; quedó registrado en CRM.";
  }

  markCustomerRecoverySent(customer.id, message);
  appendActivityLog({
    channel: customer.channel,
    role: "customer",
    fromPhone: customer.name || customer.phone,
    userMessage: "[Recuperador automático de ventas]",
    replyPreview: message.slice(0, 140),
    source: "admin_mode",
    needsHuman: false,
  });

  return {
    customerId: customer.id,
    customerName: customer.name || customer.phone,
    channel: customer.channel,
    deliveredViaWhatsApp,
    detail,
    message,
  };
}

export async function GET(request: NextRequest) {
  if (!(await isAuthorizedRequest(request))) {
    return NextResponse.json(
      { error: "Iniciá sesión en /panel para consultar el recuperador." },
      { status: 401 },
    );
  }

  const state = await syncNahueStateFromCloud();
  const recoverable = getRecoverableCustomers();
  return NextResponse.json({
    recoveryEnabled: state.settings.recoveryEnabled,
    recoveryDelayMinutes: state.settings.recoveryDelayMinutes,
    recoveryTemplate: state.settings.recoveryTemplate,
    recoverableCount: recoverable.length,
    recoverable: recoverable.map((c) => ({
      ...c,
      suggestedMessage: buildRecoveryMessage(c, state.settings),
    })),
  });
}

export async function POST(request: NextRequest) {
  if (!(await isAuthorizedRequest(request))) {
    return NextResponse.json(
      { error: "Iniciá sesión en /panel para enviar seguimientos." },
      { status: 401 },
    );
  }

  let body: {
    customerId?: string;
    customMessage?: string;
    runAll?: boolean;
  };
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const state = await syncNahueStateFromCloud();

  if (body.customerId) {
    const target = state.customers.find((c) => c.id === body.customerId);
    if (!target) {
      return NextResponse.json(
        { error: "Cliente no encontrado en el CRM." },
        { status: 404 },
      );
    }
    const message =
      body.customMessage?.trim() || buildRecoveryMessage(target, state.settings);
    const result = await dispatchRecoveryForCustomer(target, message);
    await flushNahueStateToCloud();
    return NextResponse.json({
      ok: true,
      sentCount: 1,
      results: [result],
    });
  }

  if (body.runAll) {
    const due = getRecoverableCustomers();
    const results = [];
    for (const customer of due) {
      const msg = buildRecoveryMessage(customer, state.settings);
      results.push(await dispatchRecoveryForCustomer(customer, msg));
    }
    if (results.length > 0) {
      await flushNahueStateToCloud();
    }
    return NextResponse.json({
      ok: true,
      sentCount: results.length,
      results,
      message:
        results.length > 0
          ? `Se enviaron ${results.length} seguimientos de recuperación.`
          : "No hay consultas vencidas pendientes de recuperación en este momento.",
    });
  }

  return NextResponse.json(
    { error: "Indicá customerId o runAll: true." },
    { status: 400 },
  );
}
