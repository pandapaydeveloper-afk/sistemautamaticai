import { NextResponse, type NextRequest } from "next/server";
import { getPanelSession } from "@/modules/auth/panelAuth";

export const maxDuration = 60;

function getEvolutionConfig() {
  const url = (process.env.EVOLUTION_API_URL?.trim() ?? "").replace(/\/+$/, "");
  const apiKey = process.env.EVOLUTION_API_KEY?.trim() ?? "";
  const instance = process.env.EVOLUTION_INSTANCE?.trim() || "andino";
  return { url, apiKey, instance };
}

function getWebhookUrl(request: NextRequest): string {
  const appUrl = (
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    new URL(request.url).origin
  ).replace(/\/+$/, "");
  return `${appUrl}/api/webhooks/evolution`;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal, cache: "no-store" });
  } finally {
    clearTimeout(timer);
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
  };
  return { base64: data.qrcode?.base64 ?? null };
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

  try {
    const stateRes = await fetchWithTimeout(
      `${cfg.url}/instance/connectionState/${encodeURIComponent(cfg.instance)}`,
      { headers: { apikey: cfg.apiKey } },
      statusOnly ? 10000 : 22000,
    );

    // Si Render Free devolvió 502/503 mientras arranca el contenedor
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
      if (created.base64) {
        return NextResponse.json({
          configured: true,
          instance: cfg.instance,
          state: "connecting",
          qrBase64: created.base64,
        });
      }
    }

    const stateData = (await stateRes.json().catch(() => ({}))) as {
      instance?: { state?: string };
      state?: string;
    };
    const connState =
      stateData.instance?.state || stateData.state || "close";

    if (connState === "open" || statusOnly) {
      return NextResponse.json({
        configured: true,
        instance: cfg.instance,
        state: connState,
        qrBase64: null,
      });
    }

    // Reintenta hasta 3 veces si Baileys todavía está generando el QR
    let qrBase64: string | null = null;
    let pairingCode: string | null = null;
    let latestState = connState;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const qrRes = await fetchWithTimeout(
        `${cfg.url}/instance/connect/${encodeURIComponent(cfg.instance)}`,
        { headers: { apikey: cfg.apiKey } },
        12000,
      );
      const qrData = (await qrRes.json().catch(() => ({}))) as {
        base64?: string;
        pairingCode?: string | null;
        instance?: { state?: string };
      };
      latestState = qrData.instance?.state || latestState;
      if (latestState === "open") {
        return NextResponse.json({
          configured: true,
          instance: cfg.instance,
          state: "open",
          qrBase64: null,
        });
      }
      if (qrData.base64) {
        qrBase64 = qrData.base64;
        pairingCode = qrData.pairingCode ?? null;
        break;
      }
      if (attempt < 2) {
        await sleep(2000);
      }
    }

    return NextResponse.json({
      configured: true,
      instance: cfg.instance,
      state: qrBase64 ? latestState : "waking_up",
      qrBase64,
      pairingCode,
      ...(!qrBase64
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
