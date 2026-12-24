import { NextResponse, type NextRequest } from "next/server";
import {
  consumeMercadoPagoOAuthState,
  flushNahueStateToCloud,
  getMercadoPagoAppCredentials,
  getNahueState,
  saveMercadoPagoOAuthConnection,
  syncNahueStateFromCloud,
} from "@/modules/ai/store";
import { exchangeMercadoPagoOAuthCode } from "@/modules/commerce/mercadopago";

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderHtmlPage(params: {
  ok: boolean;
  title: string;
  subtitle: string;
  detail?: string;
  businessName: string;
  statusCode?: number;
}) {
  const safeTitle = escapeHtml(params.title);
  const safeSubtitle = escapeHtml(params.subtitle);
  const safeDetail = params.detail ? escapeHtml(params.detail) : "";
  const safeBiz = escapeHtml(params.businessName);
  const badgeColor = params.ok ? "#34D399" : "#FB7185";
  const badgeLabel = params.ok ? "CONECTADO CON ÉXITO" : "NO SE PUDO COMPLETAR";

  const html = `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${safeTitle} — ${safeBiz}</title>
  </head>
  <body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;background:radial-gradient(circle at top,#173E4F,#0B1F28);font-family:system-ui,-apple-system,sans-serif;color:#FAF4EE;">
    <main style="max-width:460px;width:100%;background:rgba(19,52,66,0.94);border:1px solid rgba(255,255,255,0.14);border-radius:24px;padding:28px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,0.45);">
      <span style="display:inline-block;padding:6px 12px;border-radius:999px;font-size:11px;font-weight:800;letter-spacing:0.08em;border:1px solid ${badgeColor};color:${badgeColor};">${badgeLabel}</span>
      <h1 style="margin:16px 0 8px;font-size:22px;font-weight:800;">${safeTitle}</h1>
      <p style="margin:0 0 12px;font-size:14px;line-height:1.5;color:#C7D6DC;">${safeSubtitle}</p>
      ${safeDetail ? `<p style="margin:0 0 18px;padding:10px 12px;border-radius:12px;background:rgba(11,31,40,0.8);border:1px solid rgba(255,255,255,0.1);font-size:12px;color:#F5A07C;">${safeDetail}</p>` : ""}
      <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:18px;">
        <a href="/tienda" style="text-decoration:none;background:#F08A60;color:#0B1F28;padding:10px 18px;border-radius:12px;font-size:13px;font-weight:800;">Ir a la Tienda</a>
        <a href="/panel" style="text-decoration:none;background:rgba(255,255,255,0.08);color:#FAF4EE;border:1px solid rgba(255,255,255,0.16);padding:10px 18px;border-radius:12px;font-size:13px;font-weight:700;">Volver al Panel</a>
      </div>
    </main>
  </body>
</html>`;

  return new NextResponse(html, {
    status: params.statusCode ?? (params.ok ? 200 : 400),
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

export async function GET(request: NextRequest) {
  await syncNahueStateFromCloud();
  const state = getNahueState();
  const businessName = state.settings.businessName || "Andino";

  const { searchParams } = new URL(request.url);
  const mpError = searchParams.get("error");
  const mpErrorDesc = searchParams.get("error_description");
  if (mpError) {
    return renderHtmlPage({
      ok: false,
      title: "Autorización cancelada",
      subtitle: "No se otorgaron permisos en Mercado Pago.",
      detail: mpErrorDesc || mpError,
      businessName,
    });
  }

  const code = searchParams.get("code")?.trim() ?? "";
  const stateParam = searchParams.get("state")?.trim() ?? "";
  if (!code || !stateParam) {
    return renderHtmlPage({
      ok: false,
      title: "Faltan datos de autorización",
      subtitle: "Pedí un nuevo enlace desde /panel → Tienda.",
      businessName,
    });
  }

  const stateCheck = consumeMercadoPagoOAuthState(stateParam);
  if (!stateCheck.valid || !stateCheck.redirectUri) {
    await flushNahueStateToCloud();
    return renderHtmlPage({
      ok: false,
      title: "Enlace vencido o ya utilizado",
      subtitle: "Generá un link nuevo desde /panel → Tienda → Mercado Pago.",
      businessName,
    });
  }

  const appCreds = getMercadoPagoAppCredentials();
  if (!appCreds.configured) {
    await flushNahueStateToCloud();
    return renderHtmlPage({
      ok: false,
      title: "Falta configurar la aplicación MP",
      subtitle:
        "No encontramos Client ID / Client Secret para completar la vinculación.",
      businessName,
      statusCode: 500,
    });
  }

  const exchanged = await exchangeMercadoPagoOAuthCode({
    clientId: appCreds.clientId,
    clientSecret: appCreds.clientSecret,
    code,
    redirectUri: stateCheck.redirectUri,
  });

  if (!exchanged.ok) {
    await flushNahueStateToCloud();
    return renderHtmlPage({
      ok: false,
      title: "No pudimos vincular Mercado Pago",
      subtitle:
        "Mercado Pago rechazó el intercambio del código de autorización.",
      detail: exchanged.error,
      businessName,
      statusCode: 502,
    });
  }

  saveMercadoPagoOAuthConnection(exchanged.connection);
  await flushNahueStateToCloud();

  return renderHtmlPage({
    ok: true,
    title: "¡Mercado Pago conectado a Andino!",
    subtitle:
      "Ya quedó autorizada tu cuenta. A partir de ahora los pagos online de la tienda se acreditan directo en tu Mercado Pago.",
    detail: exchanged.connection.connectedLabel
      ? `Cuenta vinculada: ${exchanged.connection.connectedLabel}`
      : undefined,
    businessName,
  });
}
