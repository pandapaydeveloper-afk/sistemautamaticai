"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";

type LogoSize = "sm" | "md" | "lg";

const SIZE_CONFIG: Record<
  LogoSize,
  { box: string; radius: string; px: number; depth: number }
> = {
  sm: {
    box: "h-20 w-20 sm:h-24 sm:w-24",
    radius: "rounded-2xl",
    px: 96,
    depth: 6,
  },
  md: {
    box: "h-24 w-24 sm:h-28 sm:w-28",
    radius: "rounded-3xl",
    px: 112,
    depth: 8,
  },
  lg: {
    box: "h-36 w-36 sm:h-40 sm:w-40",
    radius: "rounded-3xl",
    px: 160,
    depth: 10,
  },
};

/**
 * Isotipo tridimensional de Andino (sin texto interior ni animaciones de reflejo),
 * manteniendo volumen 3D y movimiento orgánico sutil.
 */
export function AndinoLogo3D({
  size = "md",
  priority = false,
  className = "",
}: {
  size?: LogoSize;
  priority?: boolean;
  className?: string;
}) {
  const cfg = SIZE_CONFIG[size];
  const cardRef = useRef<HTMLDivElement | null>(null);
  const shadowRef = useRef<HTMLDivElement | null>(null);

  const pointerTarget = useRef<{ active: boolean; nx: number; ny: number }>({
    active: false,
    nx: 0,
    ny: 0,
  });

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      return;
    }

    let rafId = 0;
    let currentRx = 0;
    let currentRy = 0;
    let currentFloat = 0;
    const start = performance.now();

    const tick = (now: number) => {
      const elapsed = (now - start) / 1000;

      // Movimiento autónomo suave en figura-8 + respiración vertical leve
      const autoRy = Math.sin(elapsed * 1.15) * 7.5;
      const autoRx = Math.cos(elapsed * 0.85) * 5.2;
      const autoFloat = Math.sin(elapsed * 1.45) * 2.5;

      const targetRy = pointerTarget.current.active
        ? autoRy * 0.35 + pointerTarget.current.nx * 12
        : autoRy;
      const targetRx = pointerTarget.current.active
        ? autoRx * 0.35 - pointerTarget.current.ny * 10
        : autoRx;
      const targetFloat = pointerTarget.current.active
        ? autoFloat * 0.5 - 2
        : autoFloat;

      currentRx += (targetRx - currentRx) * 0.085;
      currentRy += (targetRy - currentRy) * 0.085;
      currentFloat += (targetFloat - currentFloat) * 0.085;

      if (cardRef.current) {
        cardRef.current.style.transform = `translate3d(0, ${currentFloat.toFixed(2)}px, 0) rotateX(${currentRx.toFixed(2)}deg) rotateY(${currentRy.toFixed(2)}deg)`;
      }

      if (shadowRef.current) {
        const sx = (-currentRy * 0.75).toFixed(2);
        const sy = (10 + currentRx * 0.55 - currentFloat * 0.4).toFixed(2);
        shadowRef.current.style.transform = `translate3d(${sx}px, ${sy}px, -12px) scale(0.92)`;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    pointerTarget.current = {
      active: true,
      nx: Math.max(-1, Math.min(1, nx)),
      ny: Math.max(-1, Math.min(1, ny)),
    };
  }

  function handlePointerLeave() {
    pointerTarget.current = { active: false, nx: 0, ny: 0 };
  }

  return (
    <div
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`relative shrink-0 select-none ${cfg.box} ${className}`}
      style={{ perspective: "820px" }}
    >
      {/* Sombra proyectada dinámica */}
      <div
        ref={shadowRef}
        aria-hidden="true"
        className={`pointer-events-none absolute inset-1 ${cfg.radius} bg-black/60 blur-md`}
        style={{ transform: "translate3d(0, 10px, -12px) scale(0.92)" }}
      />

      {/* Placa 3D con volumen */}
      <div
        ref={cardRef}
        className={`relative h-full w-full ${cfg.radius}`}
        style={{
          transformStyle: "preserve-3d",
          willChange: "transform",
        }}
      >
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 ${cfg.radius} border border-[#F08A60]/40 bg-gradient-to-br from-[#8D4B32] via-[#102935] to-[#08161D]`}
          style={{
            transform: `translateZ(-${cfg.depth}px)`,
          }}
        />

        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 ${cfg.radius} border border-[#F5A07C]/35 bg-gradient-to-tr from-[#0B1F28] via-[#173D4D] to-[#C86E4A]/70`}
          style={{
            transform: `translateZ(-${Math.round(cfg.depth / 2)}px)`,
          }}
        />

        <div
          className={`relative h-full w-full overflow-hidden ${cfg.radius} border border-[#F5A07C]/50 bg-[#133442]`}
          style={{
            transform: "translateZ(4px)",
            boxShadow:
              "inset 0 -6px 14px rgba(5, 14, 20, 0.55), 0 8px 22px rgba(0, 0, 0, 0.32)",
          }}
        >
          <Image
            src="/andino-emblem.jpg"
            alt="Emblema Andino"
            width={cfg.px}
            height={cfg.px}
            priority={priority}
            className="h-full w-full scale-110 object-cover"
          />
        </div>
      </div>
    </div>
  );
}
