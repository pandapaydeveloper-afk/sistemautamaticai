import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET as mpOAuthCallbackGet } from "../src/app/api/mercadopago/oauth/callback/route";
import {
  consumeMercadoPagoOAuthState,
  createMercadoPagoOAuthPendingState,
  disconnectMercadoPagoOAuth,
  getMercadoPagoAppCredentials,
  getMercadoPagoConnectionSummary,
  resetNahueStateForTests,
  saveMercadoPagoOAuthConnection,
  setMercadoPagoOAuthAppCredentials,
} from "../src/modules/ai/store";
import {
  buildMercadoPagoAuthorizationUrl,
  ensureValidMercadoPagoAccessToken,
} from "../src/modules/commerce/mercadopago";

let tempDbPath = "";

beforeEach(() => {
  tempDbPath = path.join(
    os.tmpdir(),
    `nahue-mp-oauth-${Date.now()}-${Math.random().toString(16).slice(2, 6)}.json`,
  );
  process.env.NAHUE_DB_PATH = tempDbPath;
  delete process.env.MERCADOPAGO_ACCESS_TOKEN;
  delete process.env.MERCADOPAGO_CLIENT_ID;
  delete process.env.MERCADOPAGO_CLIENT_SECRET;
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  resetNahueStateForTests();
});

afterEach(() => {
  delete process.env.NAHUE_DB_PATH;
  delete process.env.MERCADOPAGO_ACCESS_TOKEN;
  if (tempDbPath && fs.existsSync(tempDbPath)) {
    fs.unlinkSync(tempDbPath);
  }
});

describe("Mercado Pago OAuth (link de autorización tipo Meta)", () => {
  it("genera URL de autorización con state único, guarda conexión OAuth y prioriza su token", async () => {
    setMercadoPagoOAuthAppCredentials({
      clientId: "1234567890",
      clientSecret: "secret-mp-demo",
    });

    const creds = getMercadoPagoAppCredentials();
    expect(creds.configured).toBe(true);
    expect(creds.clientId).toBe("1234567890");

    const redirectUri = "https://sistema-respuesta-ia-nahue.vercel.app/api/mercadopago/oauth/callback";
    const pending = createMercadoPagoOAuthPendingState({ redirectUri });
    const authUrl = buildMercadoPagoAuthorizationUrl({
      clientId: creds.clientId,
      redirectUri: pending.redirectUri,
      state: pending.state,
    });

    const parsed = new URL(authUrl);
    expect(parsed.origin).toBe("https://auth.mercadopago.com.ar");
    expect(parsed.pathname).toBe("/authorization");
    expect(parsed.searchParams.get("client_id")).toBe("1234567890");
    expect(parsed.searchParams.get("response_type")).toBe("code");
    expect(parsed.searchParams.get("platform_id")).toBe("mp");
    expect(parsed.searchParams.get("state")).toBe(pending.state);
    expect(parsed.searchParams.get("redirect_uri")).toBe(redirectUri);

    // State inválido es rechazado; state válido se consume una sola vez
    expect(consumeMercadoPagoOAuthState("invalid-state").valid).toBe(false);
    expect(consumeMercadoPagoOAuthState(pending.state)).toEqual({
      valid: true,
      redirectUri,
    });
    expect(consumeMercadoPagoOAuthState(pending.state).valid).toBe(false);

    saveMercadoPagoOAuthConnection({
      accessToken: "APP_USR-NAHUEL-OAUTH-TOKEN",
      refreshToken: "TG-REFRESH-TOKEN",
      tokenType: "bearer",
      expiresAt: new Date(Date.now() + 100 * 24 * 60 * 60 * 1000).toISOString(),
      mpUserId: "99887766",
      publicKey: "APP_USR-PUB",
      liveMode: true,
      connectedAt: new Date().toISOString(),
      connectedLabel: "Nahuel Sombreros",
    });

    const summary = getMercadoPagoConnectionSummary();
    expect(summary.configured).toBe(true);
    expect(summary.source).toBe("oauth");
    expect(summary.connectedLabel).toBe("Nahuel Sombreros");
    expect(await ensureValidMercadoPagoAccessToken()).toBe(
      "APP_USR-NAHUEL-OAUTH-TOKEN",
    );

    disconnectMercadoPagoOAuth();
    expect(getMercadoPagoConnectionSummary().configured).toBe(false);
  });

  it("rechaza callback con state inválido o cancelación sin filtrar secretos", async () => {
    const reqInvalid = new NextRequest(
      "https://sistema-respuesta-ia-nahue.vercel.app/api/mercadopago/oauth/callback?code=ABC&state=falso",
    );
    const resInvalid = await mpOAuthCallbackGet(reqInvalid);
    expect(resInvalid.status).toBe(400);
    const htmlInvalid = await resInvalid.text();
    expect(htmlInvalid).toContain("Enlace vencido o ya utilizado");

    const reqDenied = new NextRequest(
      "https://sistema-respuesta-ia-nahue.vercel.app/api/mercadopago/oauth/callback?error=access_denied&error_description=Cancelado",
    );
    const resDenied = await mpOAuthCallbackGet(reqDenied);
    expect(resDenied.status).toBe(400);
    const htmlDenied = await resDenied.text();
    expect(htmlDenied).toContain("Autorización cancelada");
  });
});
