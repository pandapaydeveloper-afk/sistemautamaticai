"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

/**
 * Pantalla de carga inicial de la tienda:
 * La misma ficha 3D de Andino ocupa gran parte de la pantalla, da dos giros en 3D
 * y luego vuela suavemente directo a su lugar en la cabecera.
 */
export function AndinoIntroSplash({
  targetRef,
  onStageChange,
}: {
  targetRef: React.RefObject<HTMLElement | null>;
  onStageChange: (stage: "spinning" | "docking" | "done") => void;
}) {
  const [phase, setPhase] = useState<"spin" | "dock" | "done">("spin");
  const [dockTransform, setDockTransform] = useState<string>(
    "translate3d(0px, 0px, 0px) scale(1)",
  );
  const cardWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      const reducedTimer = window.setTimeout(() => {
        setPhase("done");
        onStageChange("done");
      }, 0);
      return () => window.clearTimeout(reducedTimer);
    }

    const spinTimer = window.setTimeout(() => {
      const targetRect = targetRef.current?.getBoundingClientRect();
      const cardRect = cardWrapRef.current?.getBoundingClientRect();

      if (targetRect && cardRect && cardRect.width > 0) {
        const vw = window.innerWidth || 1280;
        const vh = window.innerHeight || 800;
        const targetCenterX = targetRect.left + targetRect.width / 2;
        const targetCenterY = targetRect.top + targetRect.height / 2;
        const dx = targetCenterX - vw / 2;
        const dy = targetCenterY - vh / 2;
        const scale = targetRect.width / cardRect.width;
        setDockTransform(
          `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0px) scale(${scale.toFixed(4)})`,
        );
      }

      setPhase("dock");
      onStageChange("docking");
    }, 880);

    const doneTimer = window.setTimeout(() => {
      setPhase("done");
      onStageChange("done");
    }, 1500);

    return () => {
      window.clearTimeout(spinTimer);
      window.clearTimeout(doneTimer);
    };
  }, [onStageChange, targetRef]);

  function skipIntro() {
    if (phase === "done") return;
    setPhase("done");
    onStageChange("done");
  }

  if (phase === "done") {
    return null;
  }

  return (
    <div
      role="status"
      aria-label="Cargando Tienda Andino"
      onClick={skipIntro}
      className={`fixed inset-0 z-50 flex items-center justify-center ${
        phase === "dock" ? "pointer-events-none" : "cursor-pointer"
      }`}
    >
      {/* Fondo de pantalla de carga que se disuelve al acoplar */}
      <div
        aria-hidden="true"
        className="fixed inset-0 bg-[#07151C] transition-opacity duration-500 ease-out"
        style={{
          opacity: phase === "dock" ? 0 : 0.98,
        }}
      />

      {/* Contenedor que vuela desde el centro de la pantalla hasta el header */}
      <div
        ref={cardWrapRef}
        className="relative z-10 h-[min(78vw,72vh)] max-h-[520px] w-[min(78vw,72vh)] max-w-[520px]"
        style={{
          perspective: "1100px",
          willChange: "transform",
          transform:
            phase === "dock"
              ? dockTransform
              : "translate3d(0px, 0px, 0px) scale(1)",
          transition:
            phase === "dock"
              ? "transform 600ms cubic-bezier(0.22, 1, 0.36, 1)"
              : undefined,
        }}
      >
        {/* Sombra proyectada suave */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-3 rounded-[44px] transition-opacity duration-500"
          style={{
            opacity: phase === "dock" ? 0.2 : 0.85,
            transform: "translate3d(0, 22px, -24px) scale(0.94)",
            background:
              "radial-gradient(circle, rgba(0, 0, 0, 0.7) 0%, rgba(240, 138, 96, 0.16) 55%, transparent 75%)",
          }}
        />

        {/* Misma ficha 3D de Andino realizando sus giros */}
        <div
          className={`relative h-full w-full rounded-[44px] ${
            phase === "spin" ? "andino-intro-coin-spin" : ""
          }`}
          style={{
            transformStyle: "preserve-3d",
            willChange: "transform",
          }}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[44px] border border-[#F08A60]/45 bg-gradient-to-br from-[#8D4B32] via-[#102935] to-[#08161D]"
            style={{ transform: "translateZ(-16px)" }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[44px] border border-[#F5A07C]/40 bg-gradient-to-tr from-[#0B1F28] via-[#173D4D] to-[#C86E4A]/70"
            style={{ transform: "translateZ(-8px)" }}
          />
          <div
            className="relative h-full w-full overflow-hidden rounded-[44px] border-2 border-[#F5A07C]/60 bg-[#133442]"
            style={{
              transform: "translateZ(6px)",
              boxShadow:
                "inset 0 -10px 24px rgba(5, 14, 20, 0.55), 0 18px 46px rgba(0, 0, 0, 0.48)",
            }}
          >
            <Image
              src="/andino-emblem.jpg"
              alt="Emblema Andino"
              width={420}
              height={420}
              priority
              className="h-full w-full scale-110 object-cover"
            />
          </div>
        </div>

        {/* Etiqueta sutil de carga debajo de la ficha durante el giro */}
        <div
          className="mt-5 text-center transition-opacity duration-300"
          style={{ opacity: phase === "dock" ? 0 : 1 }}
        >
          <p className="text-xs font-light tracking-[0.28em] text-[#F5A07C] uppercase">
            Andino • Cargando Tienda
          </p>
        </div>
      </div>
    </div>
  );
}
