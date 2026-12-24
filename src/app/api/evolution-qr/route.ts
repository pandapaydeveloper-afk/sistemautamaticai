import { NextResponse, type NextRequest } from "next/server";
import { getPanelSession } from "@/modules/auth/panelAuth";

export const maxDuration = 60;

function getEvolutionConfig() {
  const url = (process.env.EVOLUTION_API_URL?.trim() ?? "").replace(/\/+$/, "");
  const apiKey = process.env.EVOLUTION_API_KEY?.trim() ?? "";
  const instance = process.env.EVOLUTION_INSTANCE?.trim() || "andino";
  return { url, apiKey, instance };
}

function getWebhookUrl(request: NextRequest, fallbackUrl?: string | null): string {
  if (fallbackUrl && !fallbackUrl.includes("localhost")) {
    return fallbackUrl;
  }
  const explicit = process.env.EVOLUTION_WEBHOOK_URL?.trim();
  if (explicit) return explicit;
  const appUrl = (
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    new URL(request.url).origin
  ).replace(/\/+$/, "");
  return `${appUrl}/api/webhooks/evolution`;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeQrDataUri(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("data:image/")) return trimmed;
  return `data:image/png;base64,${trimmed}`;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      cache: "no-store",
    });
  } finally {
    clearTimeout(timer);
  }
}

async function findExistingWebhookUrl(cfg: {
  url: string;
  apiKey: string;
  instance: string;
}): Promise<string | null> {
  try {
    const res = await fetchWithTimeout(
      `${cfg.url}/webhook/find/${encodeURIComponent(cfg.instance)}`,
      { headers: { apikey: cfg.apiKey } },
      8000,
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { url?: string };
    return data.url?.trim() || null;
  } catch {
    return null;
  }
}

async function fetchConnectedInstanceInfo(cfg: {
  url: string;
  apiKey: string;
  instance: string;
}): Promise<{ connectedPhone: string | null; profileName: string | null }> {
  try {
    const res = await fetchWithTimeout(
      `${cfg.url}/instance/fetchInstances?instanceName=${encodeURIComponent(cfg.instance)}`,
      { headers: { apikey: cfg.apiKey } },
      8000,
    );
    if (!res.ok) return { connectedPhone: null, profileName: null };
    const list = (await res.json()) as Array<{
      name?: string;
      ownerJid?: string | null;
      number?: string | null;
      profileName?: string | null;
    }>;
    const match = Array.isArray(list)
      ? list.find((item) => item.name === cfg.instance) ?? list[0]
      : null;
    if (!match) return { connectedPhone: null, profileName: null };
    const rawNumber =
      match.number ||
      (match.ownerJid ? match.ownerJid.split("@")[0]?.split(":")[0] : null) ||
      null;
    const digits = rawNumber ? rawNumber.replace(/\D/g, "") : "";
    return {
      connectedPhone: digits ? `+${digits}` : null,
      profileName: match.profileName ?? null,
    };
  } catch {
    return { connectedPhone: null, profileName: null };
  }
}

async function ensureEvolutionInstance(params: {
  url: string;
  apiKey: string;
  instance: string;
  webhookUrl: string;
}): Promise<{ base64?: string | null }> {
  const res = await fetchWithTimeout(
    `${params.url}/instance/create`,
    {
      method: "POST",
      headers: {
        apikey: params.apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        instanceName: params.instance,
        integration: "WHATSAPP-BAILEYS",
        qrcode: true,
        rejectCall: false,
        groupsIgnore: true,
        alwaysOnline: false,
        readMessages: false,
        readStatus: false,
        syncFullHistory: false,
        webhook: {
          url: params.webhookUrl,
          byEvents: false,
          base64: true,
          events: ["MESSAGES_UPSERT"],
        },
      }),
    },
    18000,
  );
  const data = (await res.json().catch(() => ({}))) as {
    qrcode?: { base64?: string };
    base64?: string;
  };
  return { base64: normalizeQrDataUri(data.qrcode?.base64 ?? data.base64) };
}

async function recreateEvolutionInstance(
  cfg: { url: string; apiKey: string; instance: string },
  request: NextRequest,
): Promise<{ base64: string | null }> {
  const preservedWebhook = await findExistingWebhookUrl(cfg);
  const webhookUrl = getWebhookUrl(request, preservedWebhook);

  await fetchWithTimeout(
    `${cfg.url}/instance/logout/${encodeURIComponent(cfg.instance)}`,
    { method: "DELETE", headers: { apikey: cfg.apiKey } },
    8000,
  ).catch(() => null);

  await fetchWithTimeout(
    `${cfg.url}/instance/delete/${encodeURIComponent(cfg.instance)}`,
    { method: "DELETE", headers: { apikey: cfg.apiKey } },
    10000,
  ).catch(() => null);

  await sleep(900);
  const created = await ensureEvolutionInstance({
    ...cfg,
    webhookUrl,
  });
  return { base64: created.base64 ?? null };
}

async function pollQrOrPairing(params: {
  cfg: { url: string; apiKey: string; instance: string };
  pairingDigits: string;
  attempts: number;
  initialState: string;
}): Promise<{
  state: string;
  qrBase64: string | null;
  pairingCode: string | null;
}> {
  let qrBase64: string | null = null;
  let pairingCode: string | null = null;
  let latestState = params.initialState;

  const query = params.pairingDigits
    ? `?number=${encodeURIComponent(params.pairingDigits)}`
    : "";

  for (let attempt = 0; attempt < params.attempts; attempt += 1) {
    const qrRes = await fetchWithTimeout(
      `${params.cfg.url}/instance/connect/${encodeURIComponent(params.cfg.instance)}${query}`,
      { headers: { apikey: params.cfg.apiKey } },
      12000,
    );
    const qrData = (await qrRes.json().catch(() => ({}))) as {
      base64?: string;
      qrcode?: { base64?: string };
      pairingCode?: string | null;
      instance?: { state?: string };
    };
    latestState = qrData.instance?.state || latestState;
    if (latestState === "open") {
      return { state: "open", qrBase64: null, pairingCode: null };
    }
    const candidateQr = normalizeQrDataUri(
      qrData.base64 ?? qrData.qrcode?.base64,
    );
    if (candidateQr || qrData.pairingCode) {
      qrBase64 = candidateQr;
      pairingCode = qrData.pairingCode ?? null;
      break;
    }
    if (attempt < params.attempts - 1) {
      await sleep(2000);
    }
  }

  return { state: latestState, qrBase64, pairingCode };
}

export async function GET(request: NextRequest) {
  const session = await getPanelSession();
  if (!session.authenticated) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  }

  const cfg = getEvolutionConfig();
  if (!cfg.url || !cfg.apiKey) {
    return NextResponse.json({
      configured: false,
      state: "not_configured",
      qrBase64: null,
    });
  }

  const { searchParams } = new URL(request.url);
  const statusOnly = searchParams.get("mode") === "status";
  const forceReset = searchParams.get("reset") === "1";
  const pairingDigits = (searchParams.get("number") ?? "").replace(/\D/g, "");

  try {
    if (forceReset && !statusOnly) {
      const recreated = await recreateEvolutionInstance(cfg, request);
      if (recreated.base64 && !pairingDigits) {
        return NextResponse.json({
          configured: true,
          instance: cfg.instance,
          state: "connecting",
          qrBase64: recreated.base64,
          pairingCode: null,
        });
      }
      const polled = await pollQrOrPairing({
        cfg,
        pairingDigits,
        attempts: 5,
        initialState: "connecting",
      });
      return NextResponse.json({
        configured: true,
        instance: cfg.instance,
        state: polled.qrBase64 || polled.pairingCode ? polled.state : "waking_up",
        qrBase64: polled.qrBase64,
        pairingCode: polled.pairingCode,
        ...(!polled.qrBase64 && !polled.pairingCode
          ? {
              notice:
                "Instancia reiniciada. Evolution API está generando el nuevo QR...",
            }
          : {}),
      });
    }

    const stateRes = await fetchWithTimeout(
      `${cfg.url}/instance/connectionState/${encodeURIComponent(cfg.instance)}`,
      { headers: { apikey: cfg.apiKey } },
      statusOnly ? 10000 : 22000,
    );

    if (stateRes.status === 502 || stateRes.status === 503) {
      return NextResponse.json({
        configured: true,
        instance: cfg.instance,
        state: "waking_up",
        qrBase64: null,
        notice:
          "El servidor gratuito de WhatsApp en Render se está despertando (demora ~30–50 s tras reposo). Reintentando automáticamente...",
      });
    }

    if (stateRes.status === 404 && !statusOnly) {
      const created = await ensureEvolutionInstance({
        ...cfg,
        webhookUrl: getWebhookUrl(request),
      });
      if (created.base64 && !pairingDigits) {
        return NextResponse.json({
          configured: true,
          instance: cfg.instance,
          state: "connecting",
          qrBase64: created.base64,
          pairingCode: null,
        });
      }
    }

    const stateData = (await stateRes.json().catch(() => ({}))) as {
      instance?: { state?: string };
      state?: string;
    };
    const connState = stateData.instance?.state || stateData.state || "close";

    if (connState === "open") {
      const info = await fetchConnectedInstanceInfo(cfg);
      return NextResponse.json({
        configured: true,
        instance: cfg.instance,
        state: "open",
        qrBase64: null,
        connectedPhone: info.connectedPhone,
        profileName: info.profileName,
      });
    }

    if (statusOnly) {
      return NextResponse.json({
        configured: true,
        instance: cfg.instance,
        state: connState,
        qrBase64: null,
      });
    }

    let polled = await pollQrOrPairing({
      cfg,
      pairingDigits,
      attempts: 6,
      initialState: connState,
    });

    if (polled.state === "open") {
      const info = await fetchConnectedInstanceInfo(cfg);
      return NextResponse.json({
        configured: true,
        instance: cfg.instance,
        state: "open",
        qrBase64: null,
        connectedPhone: info.connectedPhone,
        profileName: info.profileName,
      });
    }

    // Si Evolution devolvió count sin base64 tras varios intentos, reinicia la sesión Baileys para destrabar
    if (!polled.qrBase64 && !polled.pairingCode) {
      await fetchWithTimeout(
        `${cfg.url}/instance/restart/${encodeURIComponent(cfg.instance)}`,
        { method: "POST", headers: { apikey: cfg.apiKey } },
        10000,
      ).catch(() => null);
      await sleep(1800);
      polled = await pollQrOrPairing({
        cfg,
        pairingDigits,
        attempts: 3,
        initialState: "connecting",
      });
    }

    return NextResponse.json({
      configured: true,
      instance: cfg.instance,
      state: polled.qrBase64 || polled.pairingCode ? polled.state : "waking_up",
      qrBase64: polled.qrBase64,
      pairingCode: polled.pairingCode,
      ...(!polled.qrBase64 && !polled.pairingCode
        ? {
            notice:
              "Evolution API recién se está terminando de inicializar. Reintentando automáticamente...",
          }
        : {}),
    });
  } catch (err) {
    const isAbort =
      err instanceof Error &&
      (err.name === "AbortError" || err.message.includes("abort"));
    if (isAbort) {
      return NextResponse.json({
        configured: true,
        instance: cfg.instance,
        state: "waking_up",
        qrBase64: null,
        notice:
          "El servidor gratuito de WhatsApp se está despertando en Render (puede demorar ~40 s). Reintentando automáticamente...",
      });
    }
    console.error("[Evolution QR Error]", err);
    return NextResponse.json(
      {
        configured: true,
        state: "error",
        error:
          "No se pudo conectar con Evolution API. Reintentá en unos segundos.",
      },
      { status: 502 },
    );
  }
}

export async function DELETE() {
  const session = await getPanelSession();
  if (!session.authenticated) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  }

  const cfg = getEvolutionConfig();
  if (!cfg.url || !cfg.apiKey) {
    return NextResponse.json({ ok: false, error: "Evolution API no configurada." }, { status: 400 });
  }

  try {
    await fetchWithTimeout(
      `${cfg.url}/instance/logout/${encodeURIComponent(cfg.instance)}`,
      { method: "DELETE", headers: { apikey: cfg.apiKey } },
      12000,
    ).catch(() => null);

    return NextResponse.json({ ok: true, state: "close" });
  } catch (err) {
    console.error("[Evolution Logout Error]", err);
    return NextResponse.json(
      { ok: false, error: "No se pudo desvincular la cuenta actual." },
      { status: 502 },
    );
  }
}
