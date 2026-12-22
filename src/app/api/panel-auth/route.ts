import { NextResponse, type NextRequest } from "next/server";
import {
  PANEL_SESSION_COOKIE,
  buildPanelSessionCookieOptions,
  createPanelSessionToken,
  getPanelSession,
  isPanelAuthConfigured,
  verifyPanelCredentials,
} from "@/modules/auth/panelAuth";

export async function GET() {
  const session = await getPanelSession();
  const res = NextResponse.json({
    authEnabled: isPanelAuthConfigured(),
    authenticated: session.authenticated,
    username: session.username,
  });
  // Renueva automáticamente la cookie persistente mientras la sesión siga abierta
  if (session.authenticated && session.username && isPanelAuthConfigured()) {
    res.cookies.set(
      PANEL_SESSION_COOKIE,
      createPanelSessionToken(session.username),
      buildPanelSessionCookieOptions(),
    );
  }
  return res;
}

export async function POST(request: NextRequest) {
  let body: { username?: string; password?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }

  const username = String(body.username ?? "").trim();
  const password = String(body.password ?? "");

  if (!username || !password) {
    return NextResponse.json(
      { error: "Ingresá usuario y contraseña." },
      { status: 400 },
    );
  }

  if (!verifyPanelCredentials(username, password)) {
    return NextResponse.json(
      { error: "Usuario o contraseña incorrectos." },
      { status: 401 },
    );
  }

  const token = createPanelSessionToken(username);
  const res = NextResponse.json({ ok: true, username });
  res.cookies.set(
    PANEL_SESSION_COOKIE,
    token,
    buildPanelSessionCookieOptions(),
  );
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(PANEL_SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return res;
}
