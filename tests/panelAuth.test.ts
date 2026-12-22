import { afterEach, describe, expect, it } from "vitest";
import {
  buildPanelSessionCookieOptions,
  createPanelSessionToken,
  isPanelAuthConfigured,
  verifyPanelCredentials,
  verifyPanelSessionToken,
} from "../src/modules/auth/panelAuth";

afterEach(() => {
  delete process.env.PANEL_USERNAME;
  delete process.env.PANEL_PASSWORD;
  delete process.env.PANEL_SESSION_SECRET;
});

describe("Autenticación del Panel de Nahuel", () => {
  it("valida usuario y contraseña configurados y rechaza credenciales incorrectas", () => {
    process.env.PANEL_USERNAME = "andinoadm";
    process.env.PANEL_PASSWORD = "TestPassword.123";
    process.env.PANEL_SESSION_SECRET = "test-secret-key-32-bytes-minimum";

    expect(isPanelAuthConfigured()).toBe(true);
    expect(verifyPanelCredentials("andinoadm", "TestPassword.123")).toBe(true);
    expect(verifyPanelCredentials(" andinoadm ", "TestPassword.123")).toBe(true);
    expect(verifyPanelCredentials("andinoadm", "wrong")).toBe(false);
    expect(verifyPanelCredentials("otro", "TestPassword.123")).toBe(false);
  });

  it("firma y verifica tokens de sesión y rechaza tokens manipulados", () => {
    process.env.PANEL_USERNAME = "andinoadm";
    process.env.PANEL_PASSWORD = "TestPassword.123";
    process.env.PANEL_SESSION_SECRET = "test-secret-key-32-bytes-minimum";

    const token = createPanelSessionToken("andinoadm");
    expect(verifyPanelSessionToken(token)).toEqual({
      valid: true,
      username: "andinoadm",
    });

    const tampered = `${token}x`;
    expect(verifyPanelSessionToken(tampered)).toEqual({
      valid: false,
      username: null,
    });
    expect(verifyPanelSessionToken("")).toEqual({
      valid: false,
      username: null,
    });

    const cookieOpts = buildPanelSessionCookieOptions();
    expect(cookieOpts.httpOnly).toBe(true);
    expect(cookieOpts.maxAge).toBe(400 * 24 * 60 * 60);
  });
});
