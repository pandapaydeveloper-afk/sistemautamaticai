"use client";

import { useEffect, useRef } from "react";

/**
 * Fondo atmosférico global que reacciona suavemente a 60fps al movimiento
 * del puntero (y respeta prefers-reduced-motion sin re-renderizar React).
 */
export function ReactiveAmbientBackground() {
  const primaryGlowRef = useRef<HTMLDivElement | null>(null);
  const secondaryGlowRef = useRef<HTMLDivElement | null>(null);
  const spotlightRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      return;
    }

    let targetX = 0.5;
    let targetY = 0.35;
    let currentX = 0.5;
    let currentY = 0.35;
    let lastMovedAt = 0;
    let rafId = 0;

    const handlePointerMove = (e: PointerEvent) => {
      const vw = window.innerWidth || 1;
      const vh = window.innerHeight || 1;
      targetX = Math.max(0, Math.min(1, e.clientX / vw));
      targetY = Math.max(0, Math.min(1, e.clientY / vh));
      lastMovedAt = performance.now();
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: true });

    const tick = (now: number) => {
      const idleSeconds = (now - lastMovedAt) / 1000;
      const driftX =
        lastMovedAt === 0 || idleSeconds > 4
          ? 0.5 + Math.sin(now * 0.00042) * 0.16
          : targetX;
      const driftY =
        lastMovedAt === 0 || idleSeconds > 4
          ? 0.38 + Math.cos(now * 0.00033) * 0.14
          : targetY;

      currentX += (driftX - currentX) * 0.065;
      currentY += (driftY - currentY) * 0.065;

      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 800;
      const px = currentX * vw;
      const py = currentY * vh;

      if (primaryGlowRef.current) {
        primaryGlowRef.current.style.transform = `translate3d(${(px - 340).toFixed(1)}px, ${(py - 340).toFixed(1)}px, 0)`;
      }

      if (secondaryGlowRef.current) {
        const invX = (1 - currentX * 0.7) * vw;
        const invY = (1 - currentY * 0.65) * vh;
        secondaryGlowRef.current.style.transform = `translate3d(${(invX - 360).toFixed(1)}px, ${(invY - 360).toFixed(1)}px, 0)`;
      }

      if (spotlightRef.current) {
        spotlightRef.current.style.background = `radial-gradient(520px circle at ${px.toFixed(0)}px ${py.toFixed(0)}px, rgba(240, 138, 96, 0.11), rgba(40, 128, 158, 0.07) 42%, transparent 74%)`;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#07151C]"
    >
      {/* Textura sutil arquitectónica */}
      <div
        className="absolute inset-0 opacity-30"
        style={{
          backgroundImage:
            "radial-gradient(rgba(250, 244, 238, 0.08) 1px, transparent 1px)",
          backgroundSize: "32px 32px",
        }}
      />

      {/* Orbe cálido terracota que sigue el puntero */}
      <div
        ref={primaryGlowRef}
        className="absolute top-0 left-0 h-[680px] w-[680px] rounded-full blur-[110px]"
        style={{
          willChange: "transform",
          background:
            "radial-gradient(circle, rgba(240, 138, 96, 0.24) 0%, rgba(240, 138, 96, 0.07) 45%, transparent 72%)",
        }}
      />

      {/* Orbe petróleo / violeta en paralaje inverso */}
      <div
        ref={secondaryGlowRef}
        className="absolute top-0 left-0 h-[720px] w-[720px] rounded-full blur-[120px]"
        style={{
          willChange: "transform",
          background:
            "radial-gradient(circle, rgba(38, 124, 153, 0.28) 0%, rgba(183, 132, 255, 0.08) 48%, transparent 74%)",
        }}
      />

      {/* Halo nítido directo bajo el puntero */}
      <div ref={spotlightRef} className="absolute inset-0" />
    </div>
  );
}
