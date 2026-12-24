"use client";

import { useEffect, useRef } from "react";

/**
 * Fondo atmosférico global de ultra bajo costo GPU/CPU:
 * - Usa gradientes radiales pre-difuminados (cero `filter: blur(120px)` en vivo).
 * - Solo muta `transform: translate3d(...)` en capas compositor.
 * - Detiene el loop `requestAnimationFrame` automáticamente cuando el puntero se estabiliza.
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
    let rafId = 0;

    const applyTransforms = (cx: number, cy: number) => {
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 800;
      const px = cx * vw;
      const py = cy * vh;

      if (primaryGlowRef.current) {
        primaryGlowRef.current.style.transform = `translate3d(${(px - 360).toFixed(1)}px, ${(py - 360).toFixed(1)}px, 0)`;
      }

      if (secondaryGlowRef.current) {
        const invX = (1 - cx * 0.7) * vw;
        const invY = (1 - cy * 0.65) * vh;
        secondaryGlowRef.current.style.transform = `translate3d(${(invX - 380).toFixed(1)}px, ${(invY - 380).toFixed(1)}px, 0)`;
      }

      if (spotlightRef.current) {
        spotlightRef.current.style.transform = `translate3d(${(px - 260).toFixed(1)}px, ${(py - 260).toFixed(1)}px, 0)`;
      }
    };

    const tick = () => {
      const dx = targetX - currentX;
      const dy = targetY - currentY;
      currentX += dx * 0.1;
      currentY += dy * 0.1;

      applyTransforms(currentX, currentY);

      if (Math.abs(dx) < 0.0008 && Math.abs(dy) < 0.0008) {
        rafId = 0;
        return;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const scheduleTick = () => {
      if (rafId === 0 && !document.hidden) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      const vw = window.innerWidth || 1;
      const vh = window.innerHeight || 1;
      targetX = Math.max(0, Math.min(1, e.clientX / vw));
      targetY = Math.max(0, Math.min(1, e.clientY / vh));
      scheduleTick();
    };

    applyTransforms(currentX, currentY);
    window.addEventListener("pointermove", handlePointerMove, { passive: true });

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#07151C]"
    >
      {/* Textura sutil arquitectónica sin costo de repintado */}
      <div
        className="absolute inset-0 opacity-25"
        style={{
          backgroundImage:
            "radial-gradient(rgba(250, 244, 238, 0.08) 1px, transparent 1px)",
          backgroundSize: "32px 32px",
        }}
      />

      {/* Orbe cálido terracota pre-difuminado */}
      <div
        ref={primaryGlowRef}
        className="absolute top-0 left-0 h-[720px] w-[720px] rounded-full"
        style={{
          willChange: "transform",
          background:
            "radial-gradient(circle, rgba(240, 138, 96, 0.19) 0%, rgba(240, 138, 96, 0.06) 38%, transparent 68%)",
        }}
      />

      {/* Orbe petróleo / violeta en paralaje inverso */}
      <div
        ref={secondaryGlowRef}
        className="absolute top-0 left-0 h-[760px] w-[760px] rounded-full"
        style={{
          willChange: "transform",
          background:
            "radial-gradient(circle, rgba(38, 124, 153, 0.22) 0%, rgba(183, 132, 255, 0.07) 42%, transparent 70%)",
        }}
      />

      {/* Halo directo movido solo por transform */}
      <div
        ref={spotlightRef}
        className="absolute top-0 left-0 h-[520px] w-[520px] rounded-full"
        style={{
          willChange: "transform",
          background:
            "radial-gradient(circle, rgba(240, 138, 96, 0.11) 0%, rgba(40, 128, 158, 0.06) 40%, transparent 70%)",
        }}
      />
    </div>
  );
}
