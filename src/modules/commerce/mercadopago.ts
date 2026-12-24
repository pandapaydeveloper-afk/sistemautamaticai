import {
  flushNahueStateToCloud,
  getMercadoPagoAppCredentials,
  getNahueState,
  getStoredMercadoPagoAccessTokenRaw,
  saveMercadoPagoOAuthConnection,
  type MercadoPagoOAuthConnection,
} from "@/modules/ai/store";

export function buildMercadoPagoAuthorizationUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
}): string {
  const url = new URL("https://auth.mercadopago.com.ar/authorization");
  url.searchParams.set("client_id", params.clientId.trim());
  url.searchParams.set("response_type", "code");
  url.searchParams.set("platform_id", "mp");
  url.searchParams.set("state", params.state);
  url.searchParams.set("redirect_uri", params.redirectUri);
  return url.toString();
}

async function fetchMercadoPagoAccountLabel(
  accessToken: string,
  fallbackUserId: string | null,
): Promise<string | null> {
  try {
    const res = await fetch("https://api.mercadopago.com/users/me", {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    if (!res.ok) return fallbackUserId ? `Usuario MP #${fallbackUserId}` : null;
    const data = (await res.json()) as {
      nickname?: string;
      email?: string;
      first_name?: string;
      last_name?: string;
    };
    const fullName = [data.first_name, data.last_name]
      .filter(Boolean)
      .join(" ")
      .trim();
    return (
      fullName ||
      data.nickname ||
      data.email ||
      (fallbackUserId ? `Usuario MP #${fallbackUserId}` : null)
    );
  } catch {
    return fallbackUserId ? `Usuario MP #${fallbackUserId}` : null;
  }
}

interface MpTokenApiResponse {
  access_token?: string;
  token_type?: string;
  expires_in?: number;
  scope?: string;
  user_id?: number | string;
  refresh_token?: string;
  public_key?: string;
  live_mode?: boolean;
  message?: string;
  error?: string;
  error_description?: string;
}

export async function exchangeMercadoPagoOAuthCode(params: {
  clientId: string;
  clientSecret: string;
  code: string;
  redirectUri: string;
}): Promise<{ ok: true; connection: MercadoPagoOAuthConnection } | { ok: false; error: string }> {
  try {
    const res = await fetch("https://api.mercadopago.com/oauth/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        client_id: params.clientId.trim(),
        client_secret: params.clientSecret.trim(),
        grant_type: "authorization_code",
        code: params.code.trim(),
        redirect_uri: params.redirectUri.trim(),
      }),
      cache: "no-store",
    });

    const data = (await res.json().catch(() => ({}))) as MpTokenApiResponse;
    if (!res.ok || !data.access_token) {
      return {
        ok: false,
        error:
          data.error_description ||
          data.message ||
          data.error ||
          `Error HTTP ${res.status} al intercambiar el código de Mercado Pago.`,
      };
    }

    const mpUserId = data.user_id != null ? String(data.user_id) : null;
    const expiresAt =
      typeof data.expires_in === "number" && Number.isFinite(data.expires_in)
        ? new Date(Date.now() + data.expires_in * 1000).toISOString()
        : null;
    const connectedLabel = await fetchMercadoPagoAccountLabel(
      data.access_token,
      mpUserId,
    );

    const connection: MercadoPagoOAuthConnection = {
      accessToken: data.access_token,
      refreshToken: data.refresh_token ?? null,
      tokenType: data.token_type ?? "bearer",
      expiresAt,
      mpUserId,
      publicKey: data.public_key ?? null,
      liveMode: data.live_mode ?? !data.access_token.startsWith("TEST-"),
      connectedAt: new Date().toISOString(),
      connectedLabel,
    };
    return { ok: true, connection };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error de red con Mercado Pago OAuth.",
    };
  }
}

/**
 * Devuelve un Access Token válido de Mercado Pago (prioriza la cuenta OAuth vinculada por Nahuel;
 * si está próximo a vencer y tiene refresh_token, lo renueva automáticamente en Redis).
 */
export async function ensureValidMercadoPagoAccessToken(): Promise<string | null> {
  const state = getNahueState();
  const oauth = state.mercadoPagoOAuth;
  if (oauth?.accessToken) {
    const expiresMs = oauth.expiresAt ? Date.parse(oauth.expiresAt) : NaN;
    const needsRefresh =
      Number.isFinite(expiresMs) && expiresMs - Date.now() < 24 * 60 * 60 * 1000;

    if (needsRefresh && oauth.refreshToken) {
      const appCreds = getMercadoPagoAppCredentials();
      if (appCreds.configured) {
        try {
          const res = await fetch("https://api.mercadopago.com/oauth/token", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Accept: "application/json",
            },
            body: JSON.stringify({
              client_id: appCreds.clientId,
              client_secret: appCreds.clientSecret,
              grant_type: "refresh_token",
              refresh_token: oauth.refreshToken,
            }),
            cache: "no-store",
          });
          const refreshed = (await res.json().catch(() => ({}))) as MpTokenApiResponse;
          if (res.ok && refreshed.access_token) {
            saveMercadoPagoOAuthConnection({
              ...oauth,
              accessToken: refreshed.access_token,
              refreshToken: refreshed.refresh_token ?? oauth.refreshToken,
              expiresAt:
                typeof refreshed.expires_in === "number"
                  ? new Date(Date.now() + refreshed.expires_in * 1000).toISOString()
                  : oauth.expiresAt,
              connectedAt: new Date().toISOString(),
            });
            await flushNahueStateToCloud();
            return refreshed.access_token;
          }
        } catch {
          // Si falla la renovación transitoria, intenta con el token vigente
        }
      }
    }
    return oauth.accessToken;
  }

  return getStoredMercadoPagoAccessTokenRaw();
}
