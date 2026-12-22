"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";

type LogoSize = "sm" | "md" | "lg";

const SIZE_CONFIG: Record<
  LogoSize,
  { box: string; radius: string; px: number; depth: number }
> = {
  sm: {
    box: "h-16 w-16",
    radius: "rounded-2xl",
    px: 64,
    depth: 5,
  },
  md: {
    box: "h-20 w-20 sm:h-24 sm:w-24",
    radius: "rounded-2xl",
    px: 96,
    depth: 7,
  },
  lg: {
    box: "h-32 w-32 sm:h-36 sm:w-36",
    radius: "rounded-3xl",
    px: 144,
    depth: 9,
  },
};

/**
 * Logo tridimensional de Andino con relieve, movimiento orgánico sutil
 * y reflejos especulares acoplados en tiempo real al ángulo de inclinación.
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
  const spotRef = useRef<HTMLDivElement | null>(null);
  const streakRef = useRef<HTMLDivElement | null>(null);
  const rimRef = useRef<HTMLDivElement | null>(null);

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

      // Sombra ambiental opuesta al ángulo de inclinación
      if (shadowRef.current) {
        const sx = (-currentRy * 0.75).toFixed(2);
        const sy = (10 + currentRx * 0.55 - currentFloat * 0.4).toFixed(2);
        shadowRef.current.style.transform = `translate3d(${sx}px, ${sy}px, -12px) scale(0.92)`;
      }

      // Reflejo especular radial que se desplaza al moverse la placa
      if (spotRef.current) {
        const lx = (currentRy * 2.9).toFixed(2);
        const ly = (-currentRx * 2.9).toFixed(2);
        spotRef.current.style.transform = `translate3d(${lx}%, ${ly}%, 0)`;
      }

      // Banda diagonal de brillo que barre acorde al ángulo
      if (streakRef.current) {
        const shift = (currentRy * 5.5 + currentRx * 2.8).toFixed(2);
        const tilt = (-22 + currentRy * 0.6).toFixed(2);
        streakRef.current.style.transform = `translate3d(${shift}%, 0, 0) skewX(${tilt}deg)`;
        const intensity = Math.min(
          0.95,
          0.38 + (Math.abs(currentRy) + Math.abs(currentRx)) / 24,
        );
        streakRef.current.style.opacity = intensity.toFixed(2);
      }

      // Brillo de borde biselado sincronizado con la luz
      if (rimRef.current) {
        const angle = (125 + currentRy * 4 - currentRx * 3).toFixed(1);
        rimRef.current.style.background = `linear-gradient(${angle}deg, rgba(255,232,216,0.52) 0%, rgba(240,138,96,0.18) 38%, rgba(11,31,40,0.25) 70%, rgba(250,244,238,0.3) 100%)`;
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
        {/* Capa posterior de grosor / extrusión */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 ${cfg.radius} border border-[#F08A60]/40 bg-gradient-to-br from-[#8D4B32] via-[#102935] to-[#08161D]`}
          style={{
            transform: `translateZ(-${cfg.depth}px)`,
          }}
        />

        {/* Capa media de bisel metálico cálido */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 ${cfg.radius} border border-[#F5A07C]/35 bg-gradient-to-tr from-[#0B1F28] via-[#173D4D] to-[#C86E4A]/70`}
          style={{
            transform: `translateZ(-${Math.round(cfg.depth / 2)}px)`,
          }}
        />

        {/* Cara frontal con el logo oficial y reflejos dinámicos */}
        <div
          className={`relative h-full w-full overflow-hidden ${cfg.radius} border border-[#F5A07C]/60 bg-[#133442]`}
          style={{
            transform: "translateZ(4px)",
            boxShadow:
              "inset 0 1px 1px rgba(255, 236, 224, 0.5), inset 0 -6px 14px rgba(5, 14, 20, 0.65), 0 8px 22px rgba(240, 138, 96, 0.22)",
          }}
        >
          <Image
            src="/andino-logo.png"
            alt="Logo Andino"
            width={cfg.px}
            height={cfg.px}
            priority={priority}
            className="h-full w-full object-contain"
          />

          {/* Borde luminoso biselado que cambia con la inclinación */}
          <div
            ref={rimRef}
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 ${cfg.radius} mix-blend-screen opacity-45`}
            style={{
              WebkitMask:
                "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
              WebkitMaskComposite: "xor",
              maskComposite: "exclude",
              padding: "1.5px",
            }}
          />

          {/* Reflejo especular radial que acompaña el movimiento */}
          <div
            ref={spotRef}
            aria-hidden="true"
            className="pointer-events-none absolute -inset-6 mix-blend-screen"
            style={{
              background:
                "radial-gradient(circle at 38% 30%, rgba(255, 242, 232, 0.36) 0%, rgba(245, 160, 124, 0.14) 34%, transparent 66%)",
            }}
          />

          {/* Destello diagonal satinado sincronizado con la rotación */}
          <div
            ref={streakRef}
            aria-hidden="true"
            className="pointer-events-none absolute -inset-y-4 -left-1/2 w-[90%] mix-blend-screen opacity-55"
            style={{
              background:
                "linear-gradient(90deg, transparent 0%, rgba(255, 255, 255, 0.08) 32%, rgba(255, 244, 236, 0.34) 50%, rgba(245, 160, 124, 0.16) 62%, transparent 100%)",
              transform: "translate3d(0%, 0, 0) skewX(-22deg)",
            }}
          />
        </div>
      </div>
    </div>
  );
}
