"use client";

import { useEffect, useState } from "react";
import {
  MembershipVirtualCard,
  type MembershipCardVariant,
} from "@/components/MembershipVirtualCard";
import type {
  CatalogItem,
  ClubMember,
  MembershipTier,
  NahueSettings,
} from "@/modules/ai/store";

interface MatchedClubView {
  id?: string;
  name: string;
  referralCode: string;
  tierName: string;
  badge: string;
  discountPercent: number;
  affiliateCommissionPercent?: number;
  freeShipping: boolean;
  earlyAccessHours: number;
  affiliateCreditsArs?: number;
  totalOrdersReferred?: number;
}

function getCardVariant(tier: { name: string; badge?: string }, index: number): MembershipCardVariant {
  const combined = `${tier.name} ${tier.badge ?? ""}`.toLowerCase();
  if (/gold|vip|oro/.test(combined)) return "gold";
  if (/classic|clasico|clásico|plata|silver/.test(combined)) return "classic";
  return index > 0 ? "gold" : "classic";
}

/**
 * Apartado completo de Club Andino (Tarjetas Virtuales Classic Plateada y Gold Dorada,
 * Credencial del Socio, Drops Exclusivos y Billetera de Afiliados).
 */
export function ClubAndinoShowcase({
  settings,
  tiers,
  initialMembers,
  featuredDropItem,
  onApplyCodeToStore,
  onReserveDropItem,
  onBackToProducts,
}: {
  settings: NahueSettings;
  tiers: MembershipTier[];
  initialMembers: ClubMember[];
  featuredDropItem: CatalogItem | null;
  onApplyCodeToStore: (code: string) => void;
  onReserveDropItem: (item: CatalogItem) => void;
  onBackToProducts: () => void;
}) {
  const defaultMember = initialMembers[0] ?? null;
  const defaultTier = defaultMember
    ? tiers.find((t) => t.id === defaultMember.tierId) ?? tiers[0]
    : tiers[0];

  const [lookupInput, setLookupInput] = useState(
    defaultMember?.referralCode ?? "ANDINO-VIP",
  );
  const [matchedView, setMatchedView] = useState<MatchedClubView | null>(
    defaultMember && defaultTier
      ? {
          id: defaultMember.id,
          name: defaultMember.name,
          referralCode: defaultMember.referralCode,
          tierName: defaultTier.name,
          badge: defaultTier.badge,
          discountPercent: defaultTier.discountPercent,
          affiliateCommissionPercent: defaultTier.affiliateCommissionPercent,
          freeShipping: defaultTier.freeShipping,
          earlyAccessHours: defaultTier.earlyAccessHours,
          affiliateCreditsArs: defaultMember.affiliateCreditsArs,
          totalOrdersReferred: defaultMember.totalOrdersReferred,
        }
      : null,
  );
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookingUp, setLookingUp] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);

  const [planCycle, setPlanCycle] = useState<"mensual" | "anual">("mensual");
  const [joinTierId, setJoinTierId] = useState(
    tiers[1]?.id ?? tiers[0]?.id ?? "tier-artesano-vip",
  );
  const [joinName, setJoinName] = useState("");
  const [joinPhone, setJoinPhone] = useState("");
  const [joinEmail, setJoinEmail] = useState("");
  const [joinRefCode, setJoinRefCode] = useState("");
  const [joiningClub, setJoiningClub] = useState(false);
  const [clubMsg, setClubMsg] = useState<string | null>(null);

  const [secondsLeft, setSecondsLeft] = useState(
    Math.max(1, settings.clubEarlyAccessHours || 48) * 3600 - 42,
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const cdHours = String(Math.floor(secondsLeft / 3600)).padStart(2, "0");
  const cdMins = String(Math.floor((secondsLeft % 3600) / 60)).padStart(2, "0");
  const cdSecs = String(secondsLeft % 60).padStart(2, "0");

  async function handleLookupMember(e: React.FormEvent) {
    e.preventDefault();
    const clean = lookupInput.trim();
    if (!clean || lookingUp) return;
    setLookingUp(true);
    setLookupError(null);
    try {
      const qs = /\d{6,}/.test(clean.replace(/\D/g, ""))
        ? `phone=${encodeURIComponent(clean)}`
        : `code=${encodeURIComponent(clean.toUpperCase())}`;
      const res = await fetch(`/api/club?${qs}`);
      if (!res.ok) return;
      const data = (await res.json()) as { match: MatchedClubView | null };
      if (data.match) {
        setMatchedView(data.match);
      } else {
        setLookupError(
          `No encontramos un socio activo con "${clean}". Podés solicitar tu membresía abajo.`,
        );
      }
    } finally {
      setLookingUp(false);
    }
  }

  async function handleJoinClub(e: React.FormEvent) {
    e.preventDefault();
    if (joiningClub) return;
    setJoiningClub(true);
    setClubMsg(null);
    try {
      const res = await fetch("/api/club", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: joinName,
          phone: joinPhone,
          email: joinEmail,
          tierId: joinTierId,
          billingCycle: planCycle,
          referredByCode: joinRefCode.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        member?: { referralCode: string; status: string };
      };
      if (res.ok && data.member) {
        setClubMsg(
          `Solicitud enviada. Tu código reservado es ${data.member.referralCode} (queda "${data.member.status}" hasta que ${settings.adminName} lo active desde /panel).`,
        );
        setJoinName("");
        setJoinPhone("");
        setJoinEmail("");
        setJoinRefCode("");
      } else {
        setClubMsg(data.error || "No se pudo enviar la solicitud.");
      }
    } finally {
      setJoiningClub(false);
    }
  }

  const activeCode = matchedView?.referralCode ?? "ANDINO-VIP";
  const matchedVariant: MembershipCardVariant = matchedView
    ? getCardVariant(
        { name: matchedView.tierName, badge: matchedView.badge },
        1,
      )
    : "gold";

  const shareUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/tienda?code=${encodeURIComponent(activeCode)}`
      : `/tienda?code=${encodeURIComponent(activeCode)}`;

  return (
    <section className="space-y-9">
      {/* Cabecera del Club Andino */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5">
        <div className="space-y-1">
          <span className="text-[10px] font-medium tracking-[0.26em] text-[#F5A07C] uppercase">
            ✦ Membresías &amp; Afiliados • {settings.businessName}
          </span>
          <h2 className="text-2xl font-light tracking-[0.04em] text-[#FAF4EE] sm:text-3xl">
            Club Andino — Tarjetas Classic y Gold
          </h2>
          <p className="text-xs font-light text-[#B8CDD6]">
            {settings.clubDropTitle} — Elegí tu tarjeta virtual brillante y
            accedé a descuentos exclusivos, envíos bonificados y comisiones.
          </p>
        </div>

        <button
          type="button"
          onClick={onBackToProducts}
          className="cursor-pointer rounded-full border border-white/15 bg-white/5 px-4 py-2 text-xs font-medium text-[#FAF4EE] backdrop-blur-md transition hover:border-white/30"
        >
          ← Volver a los sombreros
        </button>
      </div>

      {/* 1. Tarjetas Virtuales Classic (Plateada) y Gold (Dorada) + Detalle del Plan */}
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-medium tracking-wider text-[#C7D6DC] uppercase">
            Tocá una tarjeta virtual para elegir tu membresía (mové el mouse
            sobre las tarjetas para ver los reflejos)
          </p>
          <div className="inline-flex rounded-full border border-white/15 bg-[#0B1F28]/80 p-1 text-[11px]">
            <button
              type="button"
              onClick={() => setPlanCycle("mensual")}
              className={`cursor-pointer rounded-full px-3 py-1 font-semibold transition ${
                planCycle === "mensual"
                  ? "bg-[#F08A60] text-[#0B1F28]"
                  : "text-[#C7D6DC]"
              }`}
            >
              Mensual
            </button>
            <button
              type="button"
              onClick={() => setPlanCycle("anual")}
              className={`cursor-pointer rounded-full px-3 py-1 font-semibold transition ${
                planCycle === "anual"
                  ? "bg-[#F08A60] text-[#0B1F28]"
                  : "text-[#C7D6DC]"
              }`}
            >
              Anual (ahorro)
            </button>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          {tiers.map((tier, idx) => {
            const variant = getCardVariant(tier, idx);
            const isGold = variant === "gold";
            const priceShown =
              planCycle === "anual" ? tier.annualPrice : tier.monthlyPrice;
            const selected = joinTierId === tier.id;

            return (
              <div
                key={tier.id}
                className={`space-y-4 rounded-[30px] border p-5 transition duration-200 ${
                  selected
                    ? isGold
                      ? "border-[#FFE082]/70 bg-[#133442]/92 shadow-[0_18px_46px_rgba(245,196,81,0.16)]"
                      : "border-slate-200/65 bg-[#133442]/92 shadow-[0_18px_46px_rgba(226,232,240,0.12)]"
                    : "border-white/12 bg-[#133442]/75"
                }`}
              >
                {/* Tarjeta Virtual Metálica Brillante (Plateada o Dorada) */}
                <MembershipVirtualCard
                  variant={variant}
                  tierName={tier.name}
                  holderName={`Socio ${tier.name}`}
                  code={isGold ? "ANDINO-GOLD" : "ANDINO-CLASSIC"}
                  discountPercent={tier.discountPercent}
                  earlyAccessHours={tier.earlyAccessHours}
                  freeShipping={tier.freeShipping}
                  selected={selected}
                  onClick={() => setJoinTierId(tier.id)}
                />

                {/* Detalles, precio y beneficios de esta tarjeta */}
                <div className="space-y-3 px-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div>
                      <h3 className="text-lg font-bold text-[#FAF4EE]">
                        Membresía {tier.name}
                      </h3>
                      <p className="text-xs text-[#A9C0C9]">
                        {isGold
                          ? "Tarjeta dorada luminosa • Máximo nivel"
                          : "Tarjeta plateada brillante • Acceso preferencial"}
                      </p>
                    </div>
                    <div className="text-right">
                      <span
                        className={`font-mono text-2xl font-black ${
                          isGold ? "text-[#FFE082]" : "text-slate-100"
                        }`}
                      >
                        ${priceShown.toLocaleString("es-AR")}
                      </span>
                      <span className="text-xs text-[#A9C0C9]">
                        /{planCycle === "anual" ? "año" : "mes"}
                      </span>
                    </div>
                  </div>

                  <ul className="space-y-1.5 border-t border-white/10 pt-3 text-xs text-[#D7E2E6]">
                    {tier.perks.map((perk, pIdx) => (
                      <li key={pIdx} className="flex items-start gap-2">
                        <span
                          className={
                            isGold ? "text-[#FFE082]" : "text-slate-200"
                          }
                        >
                          ✓
                        </span>
                        <span>{perk}</span>
                      </li>
                    ))}
                  </ul>

                  <button
                    type="button"
                    onClick={() => {
                      setJoinTierId(tier.id);
                      const el = document.getElementById("club-join-form");
                      el?.scrollIntoView({ behavior: "smooth", block: "nearest" });
                    }}
                    className={`w-full cursor-pointer rounded-xl px-4 py-2.5 text-xs font-extrabold transition ${
                      isGold
                        ? "bg-gradient-to-r from-[#F5C451] to-[#FFE082] text-[#231704] hover:brightness-105"
                        : "bg-gradient-to-r from-slate-200 to-white text-[#0F172A] hover:brightness-105"
                    }`}
                  >
                    {selected
                      ? `Plan ${tier.name} seleccionado ✓`
                      : `Solicitar tarjeta ${tier.name}`}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 2. Tu Credencial Digital + Verificador de Socio + Billetera de Afiliados */}
      <div className="grid items-start gap-6 lg:grid-cols-12">
        {/* Verificador + Credencial Personal del Socio */}
        <div className="space-y-4 rounded-3xl border border-white/12 bg-[#0B1F28]/82 p-5 lg:col-span-6">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-[#FAF4EE]">
              Validá tu Credencial Digital
            </h3>
            <p className="text-xs text-[#A9C0C9]">
              Ingresá tu código o WhatsApp para visualizar tu tarjeta activa y
              aplicar tu descuento directo en la tienda.
            </p>
          </div>

          <form onSubmit={handleLookupMember} className="flex gap-2">
            <input
              type="text"
              value={lookupInput}
              onChange={(e) => setLookupInput(e.target.value)}
              placeholder="Ej: ANDINO-VIP o +549388..."
              className="flex-1 rounded-xl border border-white/15 bg-[#133442]/80 px-3 py-2 font-mono text-xs text-[#FAF4EE]"
            />
            <button
              type="submit"
              disabled={lookingUp}
              className="cursor-pointer rounded-xl border border-[#F08A60]/45 bg-[#F08A60]/15 px-3.5 py-2 text-xs font-bold text-[#F5A07C] transition hover:bg-[#F08A60]/25"
            >
              {lookingUp ? "..." : "Verificar"}
            </button>
          </form>

          {lookupError && (
            <p className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-100">
              {lookupError}
            </p>
          )}

          <MembershipVirtualCard
            variant={matchedVariant}
            tierName={matchedView?.tierName ?? "Gold"}
            holderName={matchedView?.name ?? "Socio Andino"}
            code={activeCode}
            discountPercent={matchedView?.discountPercent ?? 20}
            earlyAccessHours={
              matchedView?.earlyAccessHours ?? settings.clubEarlyAccessHours
            }
            freeShipping={matchedView?.freeShipping ?? true}
            compact
          />

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-xs text-[#C7D6DC]">
              Descuento vigente:{" "}
              <strong className="text-emerald-300">
                {matchedView?.discountPercent ?? 20}% OFF
              </strong>
            </span>
            <button
              type="button"
              onClick={() => onApplyCodeToStore(activeCode)}
              className="cursor-pointer rounded-xl bg-[#F08A60] px-4 py-2 text-xs font-extrabold text-[#0B1F28] transition hover:bg-[#F5A07C]"
            >
              Aplicar {activeCode} en la tienda →
            </button>
          </div>
        </div>

        {/* Drop Exclusivo + Billetera de Afiliados */}
        <div className="space-y-4 lg:col-span-6">
          <div className="space-y-3 rounded-3xl border border-[#F08A60]/35 bg-[#133442]/85 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="rounded-full bg-[#F08A60] px-3 py-1 text-[10px] font-extrabold tracking-wide text-[#0B1F28] uppercase">
                Drop Exclusivo Socios —{" "}
                {matchedView?.earlyAccessHours ?? settings.clubEarlyAccessHours}{" "}
                hs antes
              </span>
              {matchedView?.freeShipping && (
                <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-200">
                  Envío bonificado
                </span>
              )}
            </div>

            <div className="grid items-center gap-4 sm:grid-cols-12">
              <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#08171E] sm:col-span-5">
                {featuredDropItem?.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={featuredDropItem.imageUrl}
                    alt={featuredDropItem.name}
                    className="aspect-[4/3] w-full object-cover"
                  />
                ) : (
                  <div className="flex aspect-[4/3] items-center justify-center text-3xl">
                    🎩
                  </div>
                )}
              </div>

              <div className="space-y-2.5 sm:col-span-7">
                <h3 className="text-base font-extrabold text-[#FAF4EE]">
                  {featuredDropItem?.name ?? settings.clubDropTitle}
                </h3>
                <div className="inline-flex items-center gap-3 rounded-2xl border border-white/10 bg-[#0B1F28]/90 px-3.5 py-1.5 font-mono">
                  <div className="text-center">
                    <p className="text-base font-black text-[#FAF4EE]">
                      {cdHours}
                    </p>
                    <p className="text-[9px] text-[#94ADB7]">HS</p>
                  </div>
                  <span className="text-[#F08A60]">:</span>
                  <div className="text-center">
                    <p className="text-base font-black text-[#FAF4EE]">
                      {cdMins}
                    </p>
                    <p className="text-[9px] text-[#94ADB7]">MIN</p>
                  </div>
                  <span className="text-[#F08A60]">:</span>
                  <div className="text-center">
                    <p className="text-base font-black text-[#F5A07C]">
                      {cdSecs}
                    </p>
                    <p className="text-[9px] text-[#94ADB7]">SEG</p>
                  </div>
                </div>

                {featuredDropItem && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-base font-black text-[#F08A60]">
                      ${featuredDropItem.price.toLocaleString("es-AR")}
                    </span>
                    <button
                      type="button"
                      onClick={() => onReserveDropItem(featuredDropItem)}
                      className="cursor-pointer rounded-xl bg-[#0B1F28] px-3.5 py-2 text-xs font-extrabold text-[#FAF4EE] ring-1 ring-[#F08A60]/50 transition hover:bg-[#F08A60] hover:text-[#0B1F28]"
                    >
                      Reservar ahora →
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Enlace de afiliado + Billetera */}
          <div className="space-y-3 rounded-3xl border border-white/12 bg-[#0B1F28]/88 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-[#FAF4EE]">
                  Billetera de Referidos ({activeCode})
                </p>
                <p className="text-[11px] text-[#A9C0C9]">
                  {matchedView?.totalOrdersReferred ?? 0} ventas recomendadas
                </p>
              </div>
              <p className="font-mono text-xl font-black text-[#FFE082]">
                ${(matchedView?.affiliateCreditsArs ?? 0).toLocaleString("es-AR")}{" "}
                <span className="text-xs font-normal text-[#A9C0C9]">ARS</span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1 truncate rounded-xl border border-white/10 bg-[#133442] px-3 py-2 font-mono text-[11px] text-[#FAF4EE]">
                {shareUrl}
              </span>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(shareUrl);
                  setCopiedShare(true);
                  window.setTimeout(() => setCopiedShare(false), 2000);
                }}
                className="cursor-pointer rounded-xl bg-[#F08A60] px-3.5 py-2 text-xs font-extrabold text-[#0B1F28] transition hover:bg-[#F5A07C]"
              >
                {copiedShare ? "Enlace copiado ✓" : "Compartir enlace"}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Formulario de solicitud para nuevos socios */}
      <form
        id="club-join-form"
        onSubmit={handleJoinClub}
        className="space-y-3 rounded-3xl border border-[#B784FF]/30 bg-[#133442]/80 p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#FAF4EE]">
            Solicitar alta en Club Andino
          </h3>
          <span className="text-[11px] text-[#C7D6DC]">
            Elegí Classic (plateada) o Gold (dorada) y recibí tu código personal.
          </span>
        </div>
        {clubMsg && (
          <p className="rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 py-2 text-xs text-emerald-100">
            {clubMsg}
          </p>
        )}
        <div className="grid gap-2.5 sm:grid-cols-3">
          <select
            value={joinTierId}
            onChange={(e) => setJoinTierId(e.target.value)}
            className="rounded-xl border border-white/15 bg-[#0B1F28] px-3 py-2 text-xs text-[#FAF4EE]"
          >
            {tiers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.discountPercent}% OFF)
              </option>
            ))}
          </select>
          <input
            type="text"
            required
            value={joinName}
            onChange={(e) => setJoinName(e.target.value)}
            placeholder="Tu nombre completo"
            className="rounded-xl border border-white/15 bg-[#0B1F28] px-3 py-2 text-xs text-[#FAF4EE]"
          />
          <input
            type="text"
            required
            value={joinPhone}
            onChange={(e) => setJoinPhone(e.target.value)}
            placeholder="Tu WhatsApp (ej: +549388...)"
            className="rounded-xl border border-white/15 bg-[#0B1F28] px-3 py-2 font-mono text-xs text-[#FAF4EE]"
          />
        </div>
        <div className="grid gap-2.5 sm:grid-cols-3">
          <input
            type="email"
            value={joinEmail}
            onChange={(e) => setJoinEmail(e.target.value)}
            placeholder="Email (opcional)"
            className="rounded-xl border border-white/15 bg-[#0B1F28] px-3 py-2 text-xs text-[#FAF4EE]"
          />
          <input
            type="text"
            value={joinRefCode}
            onChange={(e) => setJoinRefCode(e.target.value.toUpperCase())}
            placeholder="Código de quien te recomendó (opcional)"
            className="rounded-xl border border-white/15 bg-[#0B1F28] px-3 py-2 font-mono text-xs text-[#FAF4EE]"
          />
          <button
            type="submit"
            disabled={joiningClub}
            className="cursor-pointer rounded-xl bg-[#B784FF] px-4 py-2 text-xs font-extrabold text-[#0B1F28] transition hover:brightness-110 disabled:opacity-50"
          >
            {joiningClub ? "Enviando..." : "Solicitar tarjeta virtual"}
          </button>
        </div>
      </form>
    </section>
  );
}
