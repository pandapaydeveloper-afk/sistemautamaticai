"use client";

import Image from "next/image";
import { useRef } from "react";

export type MembershipCardVariant = "classic" | "gold";

/**
 * Tarjeta virtual interactiva de alta luminosidad para Club Andino:
 * - "classic": Acabado metálico plateado cromo muy brillante.
 * - "gold": Acabado metálico dorado 24K luminoso con destello continuo.
 */
export function MembershipVirtualCard({
  variant,
  tierName,
  holderName,
  code,
  discountPercent,
  earlyAccessHours,
  freeShipping,
  selected = false,
  compact = false,
  onClick,
}: {
  variant: MembershipCardVariant;
  tierName: string;
  holderName: string;
  code: string;
  discountPercent: number;
  earlyAccessHours?: number;
  freeShipping?: boolean;
  selected?: boolean;
  compact?: boolean;
  onClick?: () => void;
}) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const glareRef = useRef<HTMLDivElement | null>(null);

  const isGold = variant === "gold";

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    const rx = (0.5 - y) * 14;
    const ry = (x - 0.5) * 16;

    if (cardRef.current) {
      cardRef.current.style.transform = `perspective(900px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) scale3d(1.018, 1.018, 1.018)`;
    }
    if (glareRef.current) {
      glareRef.current.style.opacity = "1";
      glareRef.current.style.background = isGold
        ? `radial-gradient(280px circle at ${(x * 100).toFixed(1)}% ${(y * 100).toFixed(1)}%, rgba(255, 252, 232, 0.72), rgba(255, 215, 110, 0.25) 45%, transparent 72%)`
        : `radial-gradient(280px circle at ${(x * 100).toFixed(1)}% ${(y * 100).toFixed(1)}%, rgba(255, 255, 255, 0.78), rgba(203, 213, 225, 0.28) 45%, transparent 72%)`;
    }
  }

  function handlePointerLeave() {
    if (cardRef.current) {
      cardRef.current.style.transform =
        "perspective(900px) rotateX(0deg) rotateY(0deg) scale3d(1, 1, 1)";
    }
    if (glareRef.current) {
      glareRef.current.style.opacity = "0";
    }
  }

  const metallicSurface = isGold
    ? "linear-gradient(132deg, #9B6B16 0%, #F4C95D 22%, #FFF3B8 44%, #D99B26 66%, #FCE38A 86%, #8C5E10 100%)"
    : "linear-gradient(132deg, #64748B 0%, #E2E8F0 22%, #FFFFFF 45%, #94A3B8 68%, #F1F5F9 86%, #475569 100%)";

  return (
    <div
      ref={cardRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onClick={onClick}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      className={`group relative overflow-hidden rounded-[26px] border select-none transition-[transform,border-color] duration-200 ease-out ${
        onClick ? "cursor-pointer" : ""
      } ${
        isGold
          ? "virtual-card-gold border-[#FFF4C2]/90 text-[#231704]"
          : "virtual-card-silver border-white/90 text-[#0F172A]"
      } ${
        selected
          ? isGold
            ? "ring-2 ring-[#FFE58F] ring-offset-2 ring-offset-[#07151C]"
            : "ring-2 ring-white ring-offset-2 ring-offset-[#07151C]"
          : ""
      } ${compact ? "p-4" : "p-5 sm:p-6"}`}
      style={{
        backgroundImage: metallicSurface,
        boxShadow: isGold
          ? "inset 0 1px 2px rgba(255,255,255,0.85), inset 0 -4px 12px rgba(102,65,5,0.45)"
          : "inset 0 1px 2px rgba(255,255,255,0.95), inset 0 -4px 12px rgba(30,41,59,0.4)",
      }}
    >
      {/* Micro-textura metálica cepillada */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-20 mix-blend-overlay"
        style={{
          backgroundImage:
            "repeating-linear-gradient(115deg, rgba(255,255,255,0.35) 0px, rgba(255,255,255,0.35) 1px, transparent 1px, transparent 4px)",
        }}
      />

      {/* Destello prismático continuo que barre la tarjeta */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -inset-y-8 -left-1/2 w-[55%] mix-blend-screen ${
          isGold ? "virtual-card-sweep-delayed" : "virtual-card-sweep"
        }`}
        style={{
          background: isGold
            ? "linear-gradient(90deg, transparent 0%, rgba(255,250,220,0.2) 30%, rgba(255,255,255,0.85) 50%, rgba(255,224,130,0.35) 70%, transparent 100%)"
            : "linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.18) 30%, rgba(255,255,255,0.9) 50%, rgba(226,232,240,0.35) 70%, transparent 100%)",
        }}
      />

      {/* Reflejo especular reactivo al cursor */}
      <div
        ref={glareRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-0 mix-blend-screen transition-opacity duration-200"
      />

      {/* Contenido de la tarjeta virtual */}
      <div className="relative z-10 flex flex-col justify-between gap-4">
        {/* Fila superior: Emblema + Edición */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className={`h-10 w-10 overflow-hidden rounded-xl border p-0.5 shadow-inner ${
                isGold
                  ? "border-[#5D3D07]/40 bg-[#133442]"
                  : "border-[#1E293B]/30 bg-[#133442]"
              }`}
            >
              <Image
                src="/andino-emblem.jpg"
                alt="Emblema Andino"
                width={40}
                height={40}
                className="h-full w-full rounded-lg object-cover"
              />
            </div>
            <div>
              <p className="text-[10px] font-bold tracking-[0.26em] uppercase opacity-80">
                CLUB ANDINO
              </p>
              <p className="text-base font-black tracking-[0.12em] uppercase">
                {tierName}
              </p>
            </div>
          </div>

          <span
            className={`rounded-full border px-3 py-1 text-[10px] font-black tracking-[0.16em] uppercase shadow-sm ${
              isGold
                ? "border-[#5D3D07]/35 bg-[#1B1203] text-[#FFE082]"
                : "border-[#0F172A]/25 bg-[#0F172A] text-[#F8FAFC]"
            }`}
          >
            {isGold ? "★ GOLD VIP" : "◆ CLASSIC"}
          </span>
        </div>

        {/* Chip metálico + Beneficio destacado */}
        <div className="flex items-center justify-between gap-3 py-1">
          <div className="flex items-center gap-2.5">
            <div
              className={`h-7 w-10 rounded-md border shadow-inner ${
                isGold
                  ? "border-[#784F0C]/55 bg-gradient-to-br from-[#FFF8D6] via-[#E5B03A] to-[#9E6B12]"
                  : "border-[#475569]/55 bg-gradient-to-br from-white via-[#CBD5E1] to-[#64748B]"
              }`}
            />
            <span className="font-mono text-xs font-extrabold tracking-[0.2em]">
              {code}
            </span>
          </div>

          <div className="text-right">
            <p className="font-mono text-lg font-black leading-none">
              {discountPercent}% OFF
            </p>
            <p className="text-[10px] font-bold tracking-wide uppercase opacity-80">
              {freeShipping ? "Envío Gratis VIP" : "Beneficio Directo"}
            </p>
          </div>
        </div>

        {/* Pie de tarjeta */}
        <div className="flex items-end justify-between border-t border-black/15 pt-2.5 text-[11px]">
          <div>
            <p className="text-[9px] font-bold tracking-[0.2em] uppercase opacity-70">
              Titular de membresía
            </p>
            <p className="font-extrabold tracking-wider uppercase">
              {holderName}
            </p>
          </div>
          <div className="text-right font-mono text-[10px] font-bold opacity-85">
            {earlyAccessHours ? `DROPS ${earlyAccessHours}H ANTES` : "MEMBRESÍA ACTIVA"}
          </div>
        </div>
      </div>
    </div>
  );
}
