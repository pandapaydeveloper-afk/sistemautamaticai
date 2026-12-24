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
 * Isotipo tridimensional de Andino:
 * - Usa animación CSS pura en reposo (sin rAF permanente a 60fps).
 * - Solo activa interpolación rAF mientras el puntero interactúa encima.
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

  const stateRef = useRef({
    active: false,
    targetRx: 0,
    targetRy: 0,
    currentRx: 0,
    currentRy: 0,
    rafId: 0,
  });

  useEffect(() => {
    const st = stateRef.current;
    return () => {
      if (st.rafId !== 0) {
        window.cancelAnimationFrame(st.rafId);
      }
    };
  }, []);

  function runTiltStep() {
    const st = stateRef.current;
    st.currentRx += (st.targetRx - st.currentRx) * 0.14;
    st.currentRy += (st.targetRy - st.currentRy) * 0.14;

    if (cardRef.current) {
      if (
        !st.active &&
        Math.abs(st.currentRx) < 0.05 &&
        Math.abs(st.currentRy) < 0.05
      ) {
        cardRef.current.style.transform = "";
        st.currentRx = 0;
        st.currentRy = 0;
        st.rafId = 0;
        return;
      }
      cardRef.current.style.transform = `translate3d(0, -2px, 0) rotateX(${st.currentRx.toFixed(2)}deg) rotateY(${st.currentRy.toFixed(2)}deg)`;
    }

    st.rafId = window.requestAnimationFrame(runTiltStep);
  }

  function scheduleTilt() {
    if (stateRef.current.rafId === 0) {
      stateRef.current.rafId = window.requestAnimationFrame(runTiltStep);
    }
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    stateRef.current.active = true;
    stateRef.current.targetRy = Math.max(-1, Math.min(1, nx)) * 12;
    stateRef.current.targetRx = -Math.max(-1, Math.min(1, ny)) * 10;
    scheduleTilt();
  }

  function handlePointerLeave() {
    stateRef.current.active = false;
    stateRef.current.targetRx = 0;
    stateRef.current.targetRy = 0;
    scheduleTilt();
  }

  return (
    <div
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`relative shrink-0 select-none ${cfg.box} ${className}`}
      style={{ perspective: "820px" }}
    >
      {/* Sombra proyectada ligera sin Gaussian blur por frame */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-1 ${cfg.radius}`}
        style={{
          transform: "translate3d(0, 10px, -12px) scale(0.92)",
          background:
            "radial-gradient(circle, rgba(0, 0, 0, 0.55) 0%, rgba(0, 0, 0, 0.2) 60%, transparent 100%)",
        }}
      />

      {/* Placa 3D con volumen */}
      <div
        ref={cardRef}
        className={`andino-3d-float relative h-full w-full ${cfg.radius}`}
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
