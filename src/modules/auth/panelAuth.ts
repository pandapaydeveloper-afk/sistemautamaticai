import crypto from "node:crypto";
import { cookies } from "next/headers";

export const PANEL_SESSION_COOKIE = "nahue_panel_session";
// Máximo permitido por navegadores modernos (400 días); además el token no caduca por tiempo hasta cerrar sesión.
const COOKIE_MAX_AGE_SECONDS = 400 * 24 * 60 * 60;

function getConfiguredCredentials(): {
  username: string;
  password: string;
} | null {
  const username = process.env.PANEL_USERNAME?.trim();
  const password = process.env.PANEL_PASSWORD;
  if (!username || !password) return null;
  return { username, password };
}

function getSessionSecret(): string {
  const configured = process.env.PANEL_SESSION_SECRET?.trim();
  if (configured) return configured;
  const creds = getConfiguredCredentials();
  const fallbackSeed = `${creds?.username ?? "panel"}:${creds?.password ?? "dev"}:nahue-andino-session`;
  return crypto.createHash("sha256").update(fallbackSeed).digest("hex");
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const ha = crypto.createHash("sha256").update(a).digest();
  const hb = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export function isPanelAuthConfigured(): boolean {
  return getConfiguredCredentials() !== null;
}

export function verifyPanelCredentials(
  username: string,
  password: string,
): boolean {
  const creds = getConfiguredCredentials();
  if (!creds) return false;
  const userOk = timingSafeStringEqual(username.trim(), creds.username);
  const passOk = timingSafeStringEqual(password, creds.password);
  return userOk && passOk;
}

export function createPanelSessionToken(username: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      u: username,
      persistent: true,
      iat: Date.now(),
    }),
    "utf8",
  ).toString("base64url");

  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("base64url");

  return `${payload}.${sig}`;
}

export function verifyPanelSessionToken(
  token: string | undefined | null,
): { valid: boolean; username: string | null } {
  if (!token) return { valid: false, username: null };
  const parts = token.split(".");
  if (parts.length !== 2) return { valid: false, username: null };

  const [payload, sig] = parts;
  if (!payload || !sig) return { valid: false, username: null };

  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("base64url");

  if (!timingSafeStringEqual(sig, expectedSig)) {
    return { valid: false, username: null };
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as { u?: string; persistent?: boolean; exp?: number };
    if (typeof parsed.u === "string" && parsed.u.length > 0) {
      if (parsed.persistent === true || parsed.exp === undefined) {
        return { valid: true, username: parsed.u };
      }
      if (typeof parsed.exp === "number" && parsed.exp > Date.now()) {
        return { valid: true, username: parsed.u };
      }
    }
  } catch {
    return { valid: false, username: null };
  }

  return { valid: false, username: null };
}

export async function getPanelSession(): Promise<{
  authenticated: boolean;
  username: string | null;
}> {
  if (!isPanelAuthConfigured()) {
    return { authenticated: true, username: "local" };
  }
  const cookieStore = await cookies();
  const token = cookieStore.get(PANEL_SESSION_COOKIE)?.value;
  const verified = verifyPanelSessionToken(token);
  return {
    authenticated: verified.valid,
    username: verified.username,
  };
}

export function buildPanelSessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: COOKIE_MAX_AGE_SECONDS,
  };
}
