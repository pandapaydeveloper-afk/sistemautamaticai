"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  MembershipVirtualCard,
  type MembershipCardVariant,
} from "@/components/MembershipVirtualCard";
import type {
  ClubMember,
  ClubMemberStatus,
  MembershipTier,
  NahueSettings,
} from "@/modules/ai/store";

function resolveTierVariant(tier: MembershipTier | undefined): MembershipCardVariant {
  if (!tier) return "classic";
  const text = `${tier.name} ${tier.badge}`.toLowerCase();
  return /gold|vip|oro/.test(text) ? "gold" : "classic";
}

/**
 * Administración completa de Club Andino (Membresías Classic Plateada y Gold Dorada,
 * aprobación de solicitudes, control de beneficios y liquidación de afiliados).
 */
export function ClubAdminSection({
  settings,
  tiers,
  members,
  onSettingsChange,
  onRefresh,
  onBanner,
}: {
  settings: NahueSettings;
  tiers: MembershipTier[];
  members: ClubMember[];
  onSettingsChange: (next: NahueSettings) => void;
  onRefresh: () => Promise<void>;
  onBanner: (b: { tone: "ok" | "warn"; text: string }) => void;
}) {
  const [savingClubSettings, setSavingClubSettings] = useState(false);

  // Buscador y filtro del listado de socios
  const [memberQuery, setMemberQuery] = useState("");
  const [memberStatusFilter, setMemberStatusFilter] = useState<
    "todos" | ClubMemberStatus
  >("todos");

  // Editor de planes Classic / Gold
  const [editingTierId, setEditingTierId] = useState<string | null>(null);
  const [tierName, setTierName] = useState("");
  const [tierMonthly, setTierMonthly] = useState("12000");
  const [tierAnnual, setTierAnnual] = useState("115000");
  const [tierDiscount, setTierDiscount] = useState("10");
  const [tierCommission, setTierCommission] = useState("5");
  const [tierEarlyHours, setTierEarlyHours] = useState("24");
  const [tierFreeShip, setTierFreeShip] = useState(false);
  const [tierPerks, setTierPerks] = useState(
    "Tarjeta virtual Classic plateada con código personal\nDescuento preferencial en tienda y WhatsApp",
  );

  // Editor / Alta de socios y afiliados
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [memName, setMemName] = useState("");
  const [memPhone, setMemPhone] = useState("");
  const [memEmail, setMemEmail] = useState("");
  const [memTierId, setMemTierId] = useState(
    tiers[0]?.id ?? "tier-socio-clasico",
  );
  const [memCode, setMemCode] = useState("");
  const [memCycle, setMemCycle] = useState<"mensual" | "anual">("mensual");
  const [memStatus, setMemStatus] = useState<ClubMemberStatus>("activo");

  const activeMembers = useMemo(
    () => members.filter((m) => m.status === "activo"),
    [members],
  );
  const pendingMembers = useMemo(
    () => members.filter((m) => m.status === "pendiente"),
    [members],
  );
  const activeRatioPct =
    members.length > 0
      ? Math.round((activeMembers.length / members.length) * 100)
      : 0;
  const totalAffiliateSalesArs = useMemo(
    () => members.reduce((sum, m) => sum + (m.totalSalesReferredArs || 0), 0),
    [members],
  );
  const totalPendingCreditsArs = useMemo(
    () => members.reduce((sum, m) => sum + (m.affiliateCreditsArs || 0), 0),
    [members],
  );

  const filteredMembers = useMemo(() => {
    const q = memberQuery.trim().toLowerCase();
    return members.filter((m) => {
      if (memberStatusFilter !== "todos" && m.status !== memberStatusFilter) {
        return false;
      }
      if (!q) return true;
      const tier = tiers.find((t) => t.id === m.tierId);
      return (
        m.name.toLowerCase().includes(q) ||
        m.phone.toLowerCase().includes(q) ||
        m.referralCode.toLowerCase().includes(q) ||
        (tier?.name.toLowerCase().includes(q) ?? false)
      );
    });
  }, [members, memberQuery, memberStatusFilter, tiers]);

  async function saveClubSettings(e?: React.FormEvent, overridePatch?: Partial<NahueSettings>) {
    e?.preventDefault();
    setSavingClubSettings(true);
    try {
      const nextPatch = {
        clubEnabled: settings.clubEnabled,
        clubDropTitle: settings.clubDropTitle,
        clubEarlyAccessHours: settings.clubEarlyAccessHours,
        ...overridePatch,
      };
      const res = await fetch("/api/knowledge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_settings",
          settings: nextPatch,
        }),
      });
      if (res.ok) {
        onBanner({
          tone: "ok",
          text: "Beneficios y parámetros de Club Andino actualizados.",
        });
        await onRefresh();
      }
    } finally {
      setSavingClubSettings(false);
    }
  }

  function resetTierForm() {
    setEditingTierId(null);
    setTierName("");
    setTierMonthly("12000");
    setTierAnnual("115000");
    setTierDiscount("10");
    setTierCommission("5");
    setTierEarlyHours("24");
    setTierFreeShip(false);
    setTierPerks(
      "Tarjeta virtual Classic plateada con código personal\nDescuento preferencial en tienda y WhatsApp",
    );
  }

  function loadTierForEdit(t: MembershipTier) {
    setEditingTierId(t.id);
    setTierName(t.name);
    setTierMonthly(String(t.monthlyPrice));
    setTierAnnual(String(t.annualPrice));
    setTierDiscount(String(t.discountPercent));
    setTierCommission(String(t.affiliateCommissionPercent));
    setTierEarlyHours(String(t.earlyAccessHours));
    setTierFreeShip(t.freeShipping);
    setTierPerks(t.perks.join("\n"));
  }

  async function handleSaveTier(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/knowledge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "upsert_tier",
        tier: {
          id: editingTierId ?? undefined,
          name: tierName,
          monthlyPrice: Number(tierMonthly),
          annualPrice: Number(tierAnnual),
          discountPercent: Number(tierDiscount),
          affiliateCommissionPercent: Number(tierCommission),
          freeShipping: tierFreeShip,
          earlyAccessHours: Number(tierEarlyHours),
          perks: tierPerks
            .split("\n")
            .map((p) => p.trim())
            .filter(Boolean),
        },
      }),
    });
    if (res.ok) {
      resetTierForm();
      onBanner({ tone: "ok", text: "Plan de membresía guardado." });
      await onRefresh();
    }
  }

  async function handleToggleTier(tierId: string) {
    await fetch("/api/knowledge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "toggle_tier", tierId }),
    });
    await onRefresh();
  }

  async function handleDeleteTier(tierId: string) {
    await fetch("/api/knowledge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete_tier", tierId }),
    });
    await onRefresh();
  }

  function resetMemberForm() {
    setEditingMemberId(null);
    setMemName("");
    setMemPhone("");
    setMemEmail("");
    setMemTierId(tiers[0]?.id ?? "tier-socio-clasico");
    setMemCode("");
    setMemCycle("mensual");
    setMemStatus("activo");
  }

  function loadMemberForEdit(m: ClubMember) {
    setEditingMemberId(m.id);
    setMemName(m.name);
    setMemPhone(m.phone);
    setMemEmail(m.email);
    setMemTierId(m.tierId);
    setMemCode(m.referralCode);
    setMemCycle(m.billingCycle);
    setMemStatus(m.status);
  }

  async function handleSaveMember(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/knowledge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "upsert_member",
        member: {
          id: editingMemberId ?? undefined,
          name: memName,
          phone: memPhone,
          email: memEmail,
          tierId: memTierId,
          referralCode: memCode || undefined,
          billingCycle: memCycle,
          status: memStatus,
        },
      }),
    });
    if (res.ok) {
      resetMemberForm();
      onBanner({ tone: "ok", text: "Socio / Afiliado guardado en Club Andino." });
      await onRefresh();
    }
  }

  async function handleChangeMemberStatus(
    memberId: string,
    memberStatus: ClubMemberStatus,
  ) {
    const res = await fetch("/api/knowledge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "toggle_member",
        memberId,
        memberStatus,
      }),
    });
    if (res.ok) {
      onBanner({
        tone: "ok",
        text: `Estado del socio actualizado a "${memberStatus}".`,
      });
      await onRefresh();
    }
  }

  async function handleSettleCredits(m: ClubMember) {
    const res = await fetch("/api/knowledge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "settle_member_credits",
        memberId: m.id,
      }),
    });
    if (res.ok) {
      onBanner({
        tone: "ok",
        text: `Comisión de $${m.affiliateCreditsArs.toLocaleString("es-AR")} liquidada para ${m.name} (${m.referralCode}).`,
      });
      await onRefresh();
    }
  }

  async function handleDeleteMember(memberId: string) {
    await fetch("/api/knowledge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete_member", memberId }),
    });
    await onRefresh();
  }

  return (
    <div className="space-y-6">
      {/* Cabecera Club Andino */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[#FFE082]/35 bg-[#133442]/92 p-5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-black text-[#FAF4EE]">
              Administración de Membresías &amp; Afiliados (Club Andino)
            </h2>
            <span className="rounded-full border border-slate-200/40 bg-slate-200/15 px-2.5 py-0.5 text-[10px] font-bold text-slate-100">
              Classic (Plateada)
            </span>
            <span className="rounded-full border border-[#FFE082]/45 bg-[#F5C451]/20 px-2.5 py-0.5 text-[10px] font-bold text-[#FFE082]">
              Gold (Dorada)
            </span>
          </div>
          <p className="text-xs text-[#A9C0C9]">
            Aprobá socios, editá tarjetas Classic y Gold, controlá beneficios
            activos y liquidá comisiones por referidos.
          </p>
        </div>

        <Link
          href="/tienda"
          target="_blank"
          className="rounded-xl bg-gradient-to-r from-[#F5C451] to-[#FFE082] px-4 py-2 text-xs font-extrabold text-[#231704] transition hover:brightness-105"
        >
          Ver Suscripciones en /tienda ↗
        </Link>
      </div>

      {/* KPIs estilo mockup membresia-2-panel */}
      <div className="grid gap-3 md:grid-cols-3">
        <div className="rounded-2xl border border-white/10 bg-[#133442]/85 p-4">
          <p className="text-[11px] text-[#94ADB7]">Socios activos</p>
          <p className="mt-1 text-3xl font-black text-[#FAF4EE]">
            {activeMembers.length}
          </p>
          <p className="mt-1 text-[11px] text-emerald-300">
            {pendingMembers.length > 0
              ? `${pendingMembers.length} solicitud(es) pendientes de aprobar`
              : "Todos los socios al día"}
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#133442]/85 p-4">
          <p className="text-[11px] text-[#94ADB7]">Tasa de socios activos</p>
          <p className="mt-1 text-3xl font-black text-[#FAF4EE]">
            {activeRatioPct}%
          </p>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#0B1F28]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#F08A60] to-[#FFE082] transition-all duration-300"
              style={{ width: `${activeRatioPct}%` }}
            />
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#133442]/85 p-4">
          <p className="text-[11px] text-[#94ADB7]">Ventas por afiliados</p>
          <p className="mt-1 font-mono text-3xl font-black text-[#FFE082]">
            ${totalAffiliateSalesArs.toLocaleString("es-AR")}
          </p>
          <p className="mt-1 text-[11px] text-[#C7D6DC]">
            Comisiones acumuladas por liquidar:{" "}
            <strong className="text-emerald-300">
              ${totalPendingCreditsArs.toLocaleString("es-AR")}
            </strong>
          </p>
        </div>
      </div>

      {/* Solicitudes pendientes destacadas */}
      {pendingMembers.length > 0 && (
        <section className="space-y-3 rounded-3xl border border-amber-400/40 bg-amber-500/10 p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-amber-100">
              Solicitudes pendientes de activación ({pendingMembers.length})
            </h3>
            <span className="text-[11px] text-amber-200">
              Aprobá en 1 clic para habilitar su tarjeta y descuento
            </span>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {pendingMembers.map((m) => {
              const tier = tiers.find((t) => t.id === m.tierId);
              const waDigits = m.phone.replace(/\D/g, "");
              return (
                <div
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-400/30 bg-[#0B1F28]/85 p-3.5 text-xs"
                >
                  <div>
                    <p className="font-bold text-[#FAF4EE]">
                      {m.name} •{" "}
                      <span className="font-mono text-[#FFE082]">
                        {m.referralCode}
                      </span>
                    </p>
                    <p className="text-[11px] text-[#C7D6DC]">
                      {m.phone} • Plan {tier?.name ?? m.tierId} ({m.billingCycle})
                    </p>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleChangeMemberStatus(m.id, "activo")}
                      className="cursor-pointer rounded-lg bg-emerald-500 px-3 py-1.5 text-[11px] font-extrabold text-[#06181F] hover:bg-emerald-400"
                    >
                      Aprobar ✓
                    </button>
                    {waDigits.length >= 8 && (
                      <a
                        href={`https://wa.me/${waDigits}?text=${encodeURIComponent(`¡Hola ${m.name}! Ya activamos tu membresía ${tier?.name ?? ""} en Club ${settings.businessName}. Tu código personal es ${m.referralCode}.`)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-semibold text-[#FAF4EE]"
                      >
                        WhatsApp ↗
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Listado de Socios + Controles rápidos de Beneficios Activos (referencia membresia-2-panel.jpg) */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="space-y-3 rounded-3xl border border-white/10 bg-[#133442]/85 p-5 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#FAF4EE]">
              Listado de socios y afiliados ({filteredMembers.length})
            </h3>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={memberQuery}
                onChange={(e) => setMemberQuery(e.target.value)}
                placeholder="Buscar socio o código..."
                className="w-44 rounded-xl border border-white/15 bg-[#0B1F28] px-3 py-1.5 text-xs text-[#FAF4EE]"
              />
              <select
                value={memberStatusFilter}
                onChange={(e) =>
                  setMemberStatusFilter(
                    e.target.value as "todos" | ClubMemberStatus,
                  )
                }
                className="rounded-xl border border-white/15 bg-[#0B1F28] px-2.5 py-1.5 text-xs text-[#FAF4EE]"
              >
                <option value="todos">Todos</option>
                <option value="activo">Activos</option>
                <option value="pendiente">Pendientes</option>
                <option value="pausado">Pausados</option>
              </select>
            </div>
          </div>

          <div className="max-h-96 space-y-2.5 overflow-y-auto pr-1">
            {filteredMembers.map((m) => {
              const tier = tiers.find((t) => t.id === m.tierId);
              const isGold = resolveTierVariant(tier) === "gold";
              const waDigits = m.phone.replace(/\D/g, "");
              return (
                <div
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0B1F28]/78 p-3.5 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-[#FAF4EE]">{m.name}</span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                          isGold
                            ? "border-[#FFE082]/45 bg-[#F5C451]/20 text-[#FFE082]"
                            : "border-slate-200/40 bg-slate-200/15 text-slate-100"
                        }`}
                      >
                        {tier?.name ?? m.tierId}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          m.status === "activo"
                            ? "bg-emerald-500/20 text-emerald-200"
                            : m.status === "pendiente"
                              ? "bg-amber-500/20 text-amber-200"
                              : "bg-white/10 text-[#94ADB7]"
                        }`}
                      >
                        {m.status}
                      </span>
                      <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-[10px] font-bold text-[#FAF4EE]">
                        {m.referralCode}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#A9C0C9]">
                      {m.phone} • {m.totalOrdersReferred} ventas referidas •
                      Crédito acumulado:{" "}
                      <strong className="font-mono text-[#FFE082]">
                        ${m.affiliateCreditsArs.toLocaleString("es-AR")}
                      </strong>
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {m.status !== "activo" ? (
                      <button
                        type="button"
                        onClick={() =>
                          void handleChangeMemberStatus(m.id, "activo")
                        }
                        className="cursor-pointer rounded-lg bg-emerald-500/20 px-2.5 py-1 font-bold text-emerald-200"
                      >
                        Activar
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          void handleChangeMemberStatus(m.id, "pausado")
                        }
                        className="cursor-pointer rounded-lg bg-amber-500/20 px-2.5 py-1 font-bold text-amber-200"
                      >
                        Pausar
                      </button>
                    )}
                    {m.affiliateCreditsArs > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleSettleCredits(m)}
                        className="cursor-pointer rounded-lg bg-[#FFE082]/20 px-2.5 py-1 font-bold text-[#FFE082]"
                      >
                        Liquidar $
                      </button>
                    )}
                    {waDigits.length >= 8 && (
                      <a
                        href={`https://wa.me/${waDigits}?text=${encodeURIComponent(`Hola ${m.name}! Tu tarjeta ${tier?.name ?? ""} de Club ${settings.businessName} está ${m.status}. Código: ${m.referralCode}.`)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 font-semibold text-[#FAF4EE]"
                      >
                        WA ↗
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => loadMemberForEdit(m)}
                      className="cursor-pointer rounded-lg bg-[#F08A60]/20 px-2.5 py-1 font-bold text-[#F5A07C]"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteMember(m.id)}
                      className="cursor-pointer rounded-lg bg-rose-500/20 px-2.5 py-1 font-semibold text-rose-200"
                    >
                      Borrar
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Controles rápidos de Beneficios Activos y Drop */}
        <form
          onSubmit={(e) => void saveClubSettings(e)}
          className="space-y-4 rounded-3xl border border-white/10 bg-[#133442]/85 p-5 lg:col-span-4"
        >
          <h3 className="text-sm font-bold text-[#FAF4EE]">
            Beneficios activos del Club
          </h3>

          <label className="flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#0B1F28]/75 px-3.5 py-3 text-xs text-[#FAF4EE]">
            <div>
              <p className="font-bold">Club Andino habilitado</p>
              <p className="text-[11px] text-[#94ADB7]">
                Muestra botón VIP y acepta códigos
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.clubEnabled}
              onChange={(e) => {
                const next = e.target.checked;
                onSettingsChange({ ...settings, clubEnabled: next });
                void saveClubSettings(undefined, { clubEnabled: next });
              }}
              className="h-4 w-4 accent-[#FFE082]"
            />
          </label>

          <label className="block space-y-1 text-xs text-[#C7D6DC]">
            <span>Título del Drop Exclusivo</span>
            <input
              type="text"
              value={settings.clubDropTitle}
              onChange={(e) =>
                onSettingsChange({
                  ...settings,
                  clubDropTitle: e.target.value,
                })
              }
              className="w-full rounded-xl border border-white/15 bg-[#0B1F28] px-3 py-2 text-xs text-[#FAF4EE]"
            />
          </label>

          <label className="block space-y-1 text-xs text-[#C7D6DC]">
            <span>Horas de acceso anticipado</span>
            <input
              type="number"
              min={1}
              max={168}
              value={settings.clubEarlyAccessHours}
              onChange={(e) =>
                onSettingsChange({
                  ...settings,
                  clubEarlyAccessHours: Number(e.target.value) || 48,
                })
              }
              className="w-full rounded-xl border border-white/15 bg-[#0B1F28] px-3 py-2 text-xs text-[#FAF4EE]"
            />
          </label>

          <button
            type="submit"
            disabled={savingClubSettings}
            className="w-full cursor-pointer rounded-xl bg-[#F08A60] px-4 py-2.5 text-xs font-extrabold text-[#0B1F28] transition hover:bg-[#F5A07C] disabled:opacity-50"
          >
            {savingClubSettings ? "Guardando..." : "Guardar Drop y Beneficios"}
          </button>
        </form>
      </div>

      {/* Vista previa en vivo de Tarjetas Plateada y Dorada + Editor de Planes */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 rounded-3xl border border-white/10 bg-[#133442]/85 p-5 lg:col-span-7">
          <h3 className="text-sm font-bold text-[#FAF4EE]">
            Tarjetas y Planes Configurados ({tiers.length})
          </h3>
          <div className="grid gap-4 sm:grid-cols-2">
            {tiers.map((t) => {
              const variant = resolveTierVariant(t);
              return (
                <div key={t.id} className="space-y-3">
                  <MembershipVirtualCard
                    variant={variant}
                    tierName={t.name}
                    holderName={`Plan ${t.name}`}
                    code={variant === "gold" ? "ANDINO-GOLD" : "ANDINO-CLASSIC"}
                    discountPercent={t.discountPercent}
                    earlyAccessHours={t.earlyAccessHours}
                    freeShipping={t.freeShipping}
                    compact
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#0B1F28]/75 px-3 py-2 text-xs">
                    <span className="font-mono font-bold text-[#FAF4EE]">
                      ${t.monthlyPrice.toLocaleString("es-AR")}/mes
                    </span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => loadTierForEdit(t)}
                        className="cursor-pointer rounded-lg bg-[#F08A60]/20 px-2.5 py-1 font-bold text-[#F5A07C]"
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleTier(t.id)}
                        className="cursor-pointer rounded-lg bg-white/10 px-2.5 py-1 font-semibold text-[#FAF4EE]"
                      >
                        {t.active ? "Pausar" : "Activar"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteTier(t.id)}
                        className="cursor-pointer rounded-lg bg-rose-500/20 px-2.5 py-1 font-semibold text-rose-200"
                      >
                        Borrar
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Formularios rápidos: Editar Plan y Alta/Edición de Socio */}
        <div className="space-y-5 lg:col-span-5">
          <form
            onSubmit={handleSaveTier}
            className="space-y-3 rounded-3xl border border-white/10 bg-[#133442]/85 p-5"
          >
            <h3 className="text-sm font-bold text-[#FAF4EE]">
              {editingTierId ? `Editando plan: ${tierName}` : "Crear / Editar Plan"}
            </h3>
            <input
              type="text"
              required
              value={tierName}
              onChange={(e) => setTierName(e.target.value)}
              placeholder="Nombre del plan (ej: Classic o Gold)"
              className="w-full rounded-xl border border-white/15 bg-[#0B1F28] px-3 py-2 text-xs text-[#FAF4EE]"
            />
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1 text-[11px] text-[#A9C0C9]">
                <span>Mensual (ARS)</span>
                <input
                  type="number"
                  required
                  value={tierMonthly}
                  onChange={(e) => setTierMonthly(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-[#0B1F28] px-3 py-1.5 text-xs text-[#FAF4EE]"
                />
              </label>
              <label className="space-y-1 text-[11px] text-[#A9C0C9]">
                <span>Anual (ARS)</span>
                <input
                  type="number"
                  required
                  value={tierAnnual}
                  onChange={(e) => setTierAnnual(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-[#0B1F28] px-3 py-1.5 text-xs text-[#FAF4EE]"
                />
              </label>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <label className="space-y-1 text-[11px] text-[#A9C0C9]">
                <span>% OFF</span>
                <input
                  type="number"
                  min={0}
                  max={80}
                  value={tierDiscount}
                  onChange={(e) => setTierDiscount(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-[#0B1F28] px-3 py-1.5 text-xs text-[#FAF4EE]"
                />
              </label>
              <label className="space-y-1 text-[11px] text-[#A9C0C9]">
                <span>% Afiliado</span>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={tierCommission}
                  onChange={(e) => setTierCommission(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-[#0B1F28] px-3 py-1.5 text-xs text-[#FAF4EE]"
                />
              </label>
              <label className="space-y-1 text-[11px] text-[#A9C0C9]">
                <span>Drop (hs)</span>
                <input
                  type="number"
                  min={0}
                  value={tierEarlyHours}
                  onChange={(e) => setTierEarlyHours(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-[#0B1F28] px-3 py-1.5 text-xs text-[#FAF4EE]"
                />
              </label>
            </div>
            <label className="flex items-center gap-2 text-xs text-[#FAF4EE]">
              <input
                type="checkbox"
                checked={tierFreeShip}
                onChange={(e) => setTierFreeShip(e.target.checked)}
                className="h-4 w-4 accent-[#FFE082]"
              />
              <span>Incluye envíos bonificados</span>
            </label>
            <textarea
              rows={2}
              value={tierPerks}
              onChange={(e) => setTierPerks(e.target.value)}
              placeholder="Beneficios (uno por línea)"
              className="w-full rounded-xl border border-white/15 bg-[#0B1F28] px-3 py-2 text-xs text-[#FAF4EE]"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                className="cursor-pointer rounded-xl bg-gradient-to-r from-[#F5C451] to-[#FFE082] px-4 py-2 text-xs font-extrabold text-[#231704]"
              >
                {editingTierId ? "Actualizar plan" : "Guardar plan"}
              </button>
              {editingTierId && (
                <button
                  type="button"
                  onClick={resetTierForm}
                  className="cursor-pointer rounded-xl border border-white/15 px-3 py-2 text-xs text-[#C7D6DC]"
                >
                  Cancelar
                </button>
              )}
            </div>
          </form>

          <form
            onSubmit={handleSaveMember}
            className="space-y-2.5 rounded-3xl border border-white/10 bg-[#133442]/85 p-5"
          >
            <h3 className="text-sm font-bold text-[#FAF4EE]">
              {editingMemberId ? "Editar Socio / Afiliado" : "+ Nuevo Socio / Afiliado"}
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                value={memName}
                onChange={(e) => setMemName(e.target.value)}
                placeholder="Nombre completo"
                className="rounded-xl border border-white/15 bg-[#0B1F28] px-3 py-2 text-xs text-[#FAF4EE]"
              />
              <input
                type="text"
                required
                value={memPhone}
                onChange={(e) => setMemPhone(e.target.value)}
                placeholder="WhatsApp (+549...)"
                className="rounded-xl border border-white/15 bg-[#0B1F28] px-3 py-2 font-mono text-xs text-[#FAF4EE]"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="email"
                value={memEmail}
                onChange={(e) => setMemEmail(e.target.value)}
                placeholder="Email (opcional)"
                className="rounded-xl border border-white/15 bg-[#0B1F28] px-3 py-2 text-xs text-[#FAF4EE]"
              />
              <input
                type="text"
                value={memCode}
                onChange={(e) => setMemCode(e.target.value.toUpperCase())}
                placeholder="Código (auto si vacío)"
                className="rounded-xl border border-white/15 bg-[#0B1F28] px-3 py-2 font-mono text-xs text-[#FFE082]"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <select
                value={memTierId}
                onChange={(e) => setMemTierId(e.target.value)}
                className="rounded-xl border border-white/15 bg-[#0B1F28] px-2.5 py-2 text-xs text-[#FAF4EE]"
              >
                {tiers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <select
                value={memCycle}
                onChange={(e) =>
                  setMemCycle(e.target.value === "anual" ? "anual" : "mensual")
                }
                className="rounded-xl border border-white/15 bg-[#0B1F28] px-2.5 py-2 text-xs text-[#FAF4EE]"
              >
                <option value="mensual">Mensual</option>
                <option value="anual">Anual</option>
              </select>
              <select
                value={memStatus}
                onChange={(e) =>
                  setMemStatus(e.target.value as ClubMemberStatus)
                }
                className="rounded-xl border border-white/15 bg-[#0B1F28] px-2.5 py-2 text-xs text-[#FAF4EE]"
              >
                <option value="activo">Activo</option>
                <option value="pendiente">Pendiente</option>
                <option value="pausado">Pausado</option>
              </select>
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                className="cursor-pointer rounded-xl bg-[#F08A60] px-4 py-2 text-xs font-extrabold text-[#0B1F28]"
              >
                {editingMemberId ? "Actualizar socio" : "Agregar socio"}
              </button>
              {editingMemberId && (
                <button
                  type="button"
                  onClick={resetMemberForm}
                  className="cursor-pointer rounded-xl border border-white/15 px-3 py-2 text-xs text-[#C7D6DC]"
                >
                  Cancelar
                </button>
              )}
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
