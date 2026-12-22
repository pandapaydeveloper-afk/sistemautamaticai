"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";

export function PanelLogin() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!username.trim() || !password || loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/panel-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: username.trim(),
          password,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "Usuario o contraseña incorrectos.");
        return;
      }
      window.location.reload();
    } catch {
      setError("Error de conexión al iniciar sesión. Intentá nuevamente.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4 py-10">
      <div className="space-y-6 rounded-[28px] border border-[#F08A60]/25 bg-[#133442]/90 p-7 shadow-[0_24px_80px_rgba(0,0,0,0.45)] backdrop-blur-xl sm:p-8">
        <div className="space-y-3 text-center">
          <div className="mx-auto flex h-32 w-32 items-center justify-center overflow-hidden rounded-3xl border border-[#F08A60]/45 bg-[#133442] shadow-[0_14px_38px_rgba(240,138,96,0.22)] sm:h-36 sm:w-36">
            <Image
              src="/andino-logo.png"
              alt="Logo Andino"
              width={144}
              height={144}
              priority
              className="h-full w-full object-contain"
            />
          </div>
          <div className="space-y-1">
            <h1 className="text-xl font-extrabold tracking-tight text-[#FAF4EE]">
              Panel de Control — Andino
            </h1>
            <p className="text-xs leading-relaxed text-[#B5C9D1]">
              Sombreros artesanales • Ingresá una sola vez y tu sesión queda
              abierta hasta que cierres sesión.
            </p>
          </div>
        </div>

        {error && (
          <p className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3.5 py-2.5 text-center text-xs font-semibold text-rose-200">
            {error}
          </p>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block space-y-1.5 text-xs text-[#D7E2E6]">
            <span className="font-semibold">Usuario</span>
            <input
              type="text"
              required
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Ingresá tu usuario"
              className="w-full rounded-xl border border-white/15 bg-[#0B1F28]/85 px-3.5 py-2.5 text-sm text-[#FAF4EE] placeholder:text-[#7896A3] focus:border-[#F08A60] focus:outline-none"
            />
          </label>

          <label className="block space-y-1.5 text-xs text-[#D7E2E6]">
            <span className="font-semibold">Contraseña</span>
            <div className="flex gap-2">
              <input
                type={showPass ? "text" : "password"}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="flex-1 rounded-xl border border-white/15 bg-[#0B1F28]/85 px-3.5 py-2.5 text-sm text-[#FAF4EE] placeholder:text-[#7896A3] focus:border-[#F08A60] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                className="cursor-pointer rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-[#D7E2E6] transition hover:bg-white/10"
              >
                {showPass ? "Ocultar" : "Ver"}
              </button>
            </div>
          </label>

          <button
            type="submit"
            disabled={loading}
            className="w-full cursor-pointer rounded-xl bg-[#F08A60] px-4 py-3 text-sm font-extrabold text-[#0B1F28] shadow-[0_8px_24px_rgba(240,138,96,0.3)] transition hover:bg-[#F5A07C] disabled:opacity-50"
          >
            {loading ? "Ingresando..." : "Ingresar al Panel"}
          </button>
        </form>

        <div className="space-y-3 border-t border-white/10 pt-5 text-center">
          <Link
            href="/"
            className="inline-block text-xs font-semibold text-[#94ADB7] transition hover:text-[#F08A60]"
          >
            ← Ir al simulador de pruebas
          </Link>
          <div className="flex flex-col items-center gap-2 pt-2">
            <span className="text-[11px] font-semibold tracking-wide text-[#94ADB7]">
              Software desarrollado por
            </span>
            <Image
              src="/panda-developer-logo.png"
              alt="Logo Panda Developer"
              width={240}
              height={52}
              className="h-11 w-auto object-contain drop-shadow-[0_4px_14px_rgba(0,0,0,0.45)]"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
