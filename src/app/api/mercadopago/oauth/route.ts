import { NextResponse, type NextRequest } from "next/server";
import {
  createMercadoPagoOAuthPendingState,
  disconnectMercadoPagoOAuth,
  flushNahueStateToCloud,
  getMercadoPagoAppCredentials,
  getMercadoPagoConnectionSummary,
  getNahueState,
  setMercadoPagoOAuthAppCredentials,
  syncNahueStateFromCloud,
} from "@/modules/ai/store";
import { sendOutboundWhatsAppText } from "@/modules/ai/whatsappSender";
import { getPanelSession } from "@/modules/auth/panelAuth";
import { buildMercadoPagoAuthorizationUrl } from "@/modules/commerce/mercadopago";

function resolveRedirectUri(request: NextRequest): string {
  const override = process.env.MERCADOPAGO_REDIRECT_URI?.trim();
  if (override) return override.replace(/\/+$/, "");

  const configuredOrigin = process.env.NEXT_PUBLIC_APP_URL?.trim();
  const origin =
    configuredOrigin && !configuredOrigin.includes("localhost")
      ? configuredOrigin.replace(/\/+$/, "")
      : new URL(request.url).origin.replace(/\/+$/, "");

  return `${origin}/api/mercadopago/oauth/callback`;
}

function maskClientId(id: string): string | null {
  if (!id) return null;
  if (id.length <= 6) return id;
  return `${id.slice(0, 4)}...${id.slice(-3)}`;
}

export async function GET(request: NextRequest) {
  const session = await getPanelSession();
  if (!session.authenticated) {
    return NextResponse.json(
      { error: "Iniciá sesión en /panel para administrar Mercado Pago." },
      { status: 401 },
    );
  }

  await syncNahueStateFromCloud();
  const appCreds = getMercadoPagoAppCredentials();
  return NextResponse.json({
    connection: getMercadoPagoConnectionSummary(),
    appConfigured: appCreds.configured,
    appFromEnv: appCreds.fromEnv,
    appClientIdMasked: maskClientId(appCreds.clientId),
    redirectUri: resolveRedirectUri(request),
  });
}

export async function POST(request: NextRequest) {
  const session = await getPanelSession();
  if (!session.authenticated) {
    return NextResponse.json(
      { error: "Iniciá sesión en /panel para configurar Mercado Pago." },
      { status: 401 },
    );
  }

  let body: {
    action?: "save_app" | "generate_link" | "send_whatsapp_link" | "disconnect";
    clientId?: string;
    clientSecret?: string;
    targetPhone?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }

  await syncNahueStateFromCloud();
  const redirectUri = resolveRedirectUri(request);

  if (body.action === "disconnect") {
    disconnectMercadoPagoOAuth();
    await flushNahueStateToCloud();
    return NextResponse.json({
      ok: true,
      connection: getMercadoPagoConnectionSummary(),
    });
  }

  if (body.action === "save_app") {
    try {
      setMercadoPagoOAuthAppCredentials({
        clientId: body.clientId ?? "",
        clientSecret: body.clientSecret ?? "",
      });
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof Error
              ? err.message
              : "Credenciales de aplicación inválidas.",
        },
        { status: 400 },
      );
    }
    await flushNahueStateToCloud();
  } else if (body.clientId?.trim() && body.clientSecret?.trim()) {
    setMercadoPagoOAuthAppCredentials({
      clientId: body.clientId,
      clientSecret: body.clientSecret,
    });
  }

  const appCreds = getMercadoPagoAppCredentials();
  if (!appCreds.configured) {
    return NextResponse.json(
      {
        error:
          "Cargá primero el Client ID (APP_ID) y Client Secret de tu aplicación de Mercado Pago Developers.",
      },
      { status: 400 },
    );
  }

  if (body.action === "save_app") {
    return NextResponse.json({
      ok: true,
      appConfigured: true,
      appFromEnv: appCreds.fromEnv,
      appClientIdMasked: maskClientId(appCreds.clientId),
      redirectUri,
      connection: getMercadoPagoConnectionSummary(),
    });
  }

  const pending = createMercadoPagoOAuthPendingState({ redirectUri });
  const authUrl = buildMercadoPagoAuthorizationUrl({
    clientId: appCreds.clientId,
    redirectUri: pending.redirectUri,
    state: pending.state,
  });
  await flushNahueStateToCloud();

  if (body.action === "send_whatsapp_link") {
    const state = getNahueState();
    const toPhone =
      body.targetPhone?.trim() || state.settings.adminPhones[0] || "";
    if (toPhone.replace(/\D/g, "").length < 8) {
      return NextResponse.json(
        {
          error:
            "No hay número de WhatsApp del administrador configurado para enviar el link.",
        },
        { status: 400 },
      );
    }
    const msg = [
      `¡Hola **${state.settings.adminName}**! 👋`,
      `Acá tenés el link oficial de **Mercado Pago** para vincular tu cuenta a la tienda web de **${state.settings.businessName}** con 1 clic:`,
      "",
      authUrl,
      "",
      "Abrilo, iniciá sesión con tu Mercado Pago y tocá **Autorizar**. Así los pagos de las ventas entran directo a tu cuenta.",
    ].join("\n");

    const sent = await sendOutboundWhatsAppText({
      to: toPhone,
      body: msg,
    });

    return NextResponse.json({
      ok: true,
      authUrl,
      redirectUri,
      deliveryOk: sent.ok,
      deliveryChannel: sent.channel,
      deliveryDetail: sent.detail ?? null,
      targetPhone: toPhone,
      connection: getMercadoPagoConnectionSummary(),
    });
  }

  return NextResponse.json({
    ok: true,
    authUrl,
    redirectUri,
    appConfigured: true,
    connection: getMercadoPagoConnectionSummary(),
  });
}
