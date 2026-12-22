"use client";

import { useMemo, useState } from "react";
import type {
  CustomerIntent,
  CustomerProfile,
  CustomerStage,
  NahueSettings,
} from "@/modules/ai/store";

interface CrmRecoverySectionProps {
  customers: CustomerProfile[];
  recoverableIds: string[];
  settings: NahueSettings;
  onRefresh: () => Promise<void>;
  onBanner: (banner: { tone: "ok" | "warn"; text: string }) => void;
  onOpenRecoveryConfig: () => void;
}

const INTENT_META: Record<
  CustomerIntent,
  { label: string; className: string }
> = {
  compra: {
    label: "Alta intención de compra",
    className: "border-emerald-400/45 bg-emerald-500/20 text-emerald-200",
  },
  consulta_precio: {
    label: "Consulta de precio",
    className: "border-[#F08A60]/45 bg-[#F08A60]/20 text-[#F5A07C]",
  },
  talles_envios: {
    label: "Talles / Envíos / Pago",
    className: "border-cyan-400/45 bg-cyan-500/20 text-cyan-200",
  },
  soporte: {
    label: "Atención humana",
    className: "border-amber-400/45 bg-amber-500/20 text-amber-200",
  },
  general: {
    label: "Consulta general",
    className: "border-white/15 bg-white/10 text-[#C7D6DC]",
  },
};

const STAGE_OPTIONS: Array<{
  id: CustomerStage;
  label: string;
  badgeClass: string;
}> = [
  {
    id: "nuevo",
    label: "Nuevo",
    badgeClass: "border-white/20 bg-white/10 text-[#FAF4EE]",
  },
  {
    id: "interesado",
    label: "Interesado",
    badgeClass: "border-[#F08A60]/45 bg-[#F08A60]/20 text-[#F5A07C]",
  },
  {
    id: "recuperar",
    label: "Seguimiento enviado",
    badgeClass: "border-purple-400/45 bg-purple-500/20 text-purple-200",
  },
  {
    id: "cerrado",
    label: "Venta cerrada",
    badgeClass: "border-emerald-400/45 bg-emerald-500/20 text-emerald-200",
  },
];

function previewRecoveryMessage(
  customer: CustomerProfile,
  settings: NahueSettings,
): string {
  const nombre = customer.name?.trim().split(/\s+/)[0] || "amigo/a";
  const interes = customer.interests[0] || "nuestros sombreros artesanales";
  return settings.recoveryTemplate
    .replace(/\{\{\s*nombre\s*\}\}/gi, nombre)
    .replace(/\{\{\s*interes\s*\}\}/gi, interes);
}

export function CrmRecoverySection({
  customers,
  recoverableIds,
  settings,
  onRefresh,
  onBanner,
  onOpenRecoveryConfig,
}: CrmRecoverySectionProps) {
  const [search, setSearch] = useState("");
  const [stageFilter, setStageFilter] = useState<"all" | CustomerStage>("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editingNotes, setEditingNotes] = useState<Record<string, string>>({});
  const [editingNames, setEditingNames] = useState<Record<string, string>>({});
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [runningBatch, setRunningBatch] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);

  const recoverableSet = useMemo(
    () => new Set(recoverableIds),
    [recoverableIds],
  );

  const recoverableList = useMemo(
    () => customers.filter((c) => recoverableSet.has(c.id)),
    [customers, recoverableSet],
  );

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (stageFilter !== "all" && c.purchaseStage !== stageFilter) return false;
      if (!q) return true;
      const haystack = [
        c.name ?? "",
        c.phone,
        c.notes,
        ...c.interests,
        INTENT_META[c.lastIntent].label,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [customers, search, stageFilter]);

  const highIntentCount = customers.filter(
    (c) =>
      c.lastIntent === "compra" ||
      c.lastIntent === "consulta_precio" ||
      c.purchaseStage === "interesado",
  ).length;
  const namedCount = customers.filter((c) => Boolean(c.name?.trim())).length;

  async function handleRunAllRecovery() {
    if (runningBatch) return;
    setRunningBatch(true);
    try {
      const res = await fetch("/api/recovery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ runAll: true }),
      });
      const data = (await res.json()) as {
        sentCount?: number;
        message?: string;
        error?: string;
      };
      if (res.ok) {
        onBanner({
          tone: "ok",
          text:
            data.message ??
            `Se enviaron ${data.sentCount ?? 0} mensajes de seguimiento.`,
        });
        await onRefresh();
      } else {
        onBanner({
          tone: "warn",
          text: data.error ?? "No se pudo ejecutar el recuperador.",
        });
      }
    } finally {
      setRunningBatch(false);
    }
  }

  async function handleSendSingleRecovery(customer: CustomerProfile) {
    if (sendingId) return;
    setSendingId(customer.id);
    try {
      const res = await fetch("/api/recovery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customerId: customer.id }),
      });
      const data = (await res.json()) as {
        results?: Array<{ detail?: string }>;
        error?: string;
      };
      if (res.ok) {
        onBanner({
          tone: "ok",
          text:
            data.results?.[0]?.detail ??
            `Seguimiento enviado a ${customer.name || customer.phone}.`,
        });
        await onRefresh();
      } else {
        onBanner({
          tone: "warn",
          text: data.error ?? "No se pudo enviar el seguimiento.",
        });
      }
    } finally {
      setSendingId(null);
    }
  }

  async function handleUpdateCustomer(
    customerId: string,
    patch: {
      name?: string | null;
      purchaseStage?: CustomerStage;
      notes?: string;
    },
  ) {
    setSavingId(customerId);
    try {
      const res = await fetch("/api/knowledge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_customer",
          customerId,
          customerPatch: patch,
        }),
      });
      if (res.ok) {
        onBanner({
          tone: "ok",
          text: "Ficha del cliente actualizada en el CRM.",
        });
        await onRefresh();
      }
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* KPIs del CRM */}
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="panel-card-interactive rounded-2xl border border-white/10 bg-[#133442]/85 p-4">
          <p className="text-[11px] text-[#94ADB7]">Clientes registrados</p>
          <p className="mt-1 text-2xl font-black text-[#FAF4EE]">
            {customers.length}
          </p>
          <p className="text-[11px] text-emerald-300">
            {namedCount} con nombre identificado
          </p>
        </div>
        <div className="panel-card-interactive rounded-2xl border border-white/10 bg-[#133442]/85 p-4">
          <p className="text-[11px] text-[#94ADB7]">Con intención comercial</p>
          <p className="mt-1 text-2xl font-black text-[#F08A60]">
            {highIntentCount}
          </p>
          <p className="text-[11px] text-[#A9C0C9]">
            precio, talles o compra
          </p>
        </div>
        <div className="panel-card-interactive rounded-2xl border border-white/10 bg-[#133442]/85 p-4">
          <p className="text-[11px] text-[#94ADB7]">Listos para recuperar</p>
          <p className="mt-1 text-2xl font-black text-purple-300">
            {recoverableList.length}
          </p>
          <p className="text-[11px] text-[#A9C0C9]">
            tras {settings.recoveryDelayMinutes} min sin cierre
          </p>
        </div>
        <div className="panel-card-interactive rounded-2xl border border-white/10 bg-[#133442]/85 p-4">
          <p className="text-[11px] text-[#94ADB7]">Ventas cerradas</p>
          <p className="mt-1 text-2xl font-black text-emerald-300">
            {customers.filter((c) => c.purchaseStage === "cerrado").length}
          </p>
          <p className="text-[11px] text-[#A9C0C9]">
            marcadas desde este CRM
          </p>
        </div>
      </div>

      {/* Recuperador automático de ventas */}
      <section className="space-y-4 rounded-3xl border border-[#F08A60]/35 bg-gradient-to-br from-[#133442]/95 via-[#153144]/95 to-[#1E2440]/95 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                  settings.recoveryEnabled
                    ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                    : "border-white/15 bg-white/10 text-[#94ADB7]"
                }`}
              >
                {settings.recoveryEnabled
                  ? `● Activo (demora: ${settings.recoveryDelayMinutes} min)`
                  : "Pausado"}
              </span>
              <span className="text-[11px] font-semibold text-[#F5A07C]">
                Recuperador automático de ventas
              </span>
            </div>
            <h3 className="text-base font-black text-[#FAF4EE]">
              Seguimiento de consultas no concretadas
            </h3>
            <p className="text-xs text-[#C7D6DC]">
              Detecta clientes que preguntaron por precios, modelos o envíos y
              no concretaron tras{" "}
              <strong className="text-[#FAF4EE]">
                {settings.recoveryDelayMinutes} minutos
              </strong>{" "}
              para enviar un mensaje personalizado y destrabar la compra.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenRecoveryConfig}
              className="cursor-pointer rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-[#FAF4EE] transition hover:bg-white/10"
            >
              Configurar tiempo y texto
            </button>
            <button
              type="button"
              disabled={runningBatch || recoverableList.length === 0}
              onClick={() => void handleRunAllRecovery()}
              className="cursor-pointer rounded-xl bg-[#F08A60] px-4 py-2 text-xs font-extrabold text-[#0B1F28] shadow transition hover:bg-[#F5A07C] disabled:opacity-45"
            >
              {runningBatch
                ? "Enviando..."
                : `Recuperar pendientes (${recoverableList.length})`}
            </button>
          </div>
        </div>

        {recoverableList.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-[#0B1F28]/65 px-4 py-3 text-xs text-[#A9C0C9]">
            No hay consultas vencidas pendientes en este momento. Apenas un
            cliente consulte por precios o sombreros y pasen{" "}
            {settings.recoveryDelayMinutes} minutos sin cerrar, aparecerá acá
            listo para recuperar (también podés enviar seguimiento manual desde
            cualquier ficha abajo).
          </div>
        ) : (
          <div className="space-y-2.5">
            {recoverableList.map((c) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#F08A60]/30 bg-[#0B1F28]/80 p-3.5 text-xs"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold text-[#FAF4EE]">
                      {c.name || "Sin nombre todavía"}
                    </span>
                    <span className="font-mono text-[11px] text-[#94ADB7]">
                      {c.phone}
                    </span>
                    {c.interests[0] && (
                      <span className="rounded-full bg-[#F08A60]/15 px-2 py-0.5 text-[10px] font-bold text-[#F5A07C]">
                        Interés: {c.interests[0]}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] italic text-[#C7D6DC]">
                    &ldquo;{previewRecoveryMessage(c, settings)}&rdquo;
                  </p>
                </div>
                <button
                  type="button"
                  disabled={sendingId === c.id}
                  onClick={() => void handleSendSingleRecovery(c)}
                  className="cursor-pointer rounded-xl bg-emerald-400 px-3.5 py-2 text-[11px] font-extrabold text-[#0B1F28] transition hover:bg-emerald-300 disabled:opacity-50"
                >
                  {sendingId === c.id
                    ? "Enviando..."
                    : "Enviar seguimiento ahora"}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Listado CRM y bitácora por cliente */}
      <section className="space-y-4 rounded-3xl border border-white/10 bg-[#133442]/85 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#FAF4EE]">
              CRM de clientes y trazabilidad ({filteredCustomers.length})
            </h3>
            <p className="text-xs text-[#A9C0C9]">
              El asistente solicita el nombre desde el inicio y registra cada
              consulta, interés específico e intención de compra.
            </p>
          </div>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nombre, WhatsApp o interés..."
            className="w-full rounded-xl border border-white/15 bg-[#0B1F28]/85 px-3 py-2 text-xs text-[#FAF4EE] focus:border-[#F08A60] focus:outline-none sm:w-64"
          />
        </div>

        {/* Filtros de etapa */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setStageFilter("all")}
            className={`cursor-pointer rounded-full border px-3 py-1 text-[11px] font-bold transition ${
              stageFilter === "all"
                ? "border-[#F08A60] bg-[#F08A60] text-[#0B1F28]"
                : "border-white/10 bg-[#0B1F28]/70 text-[#C7D6DC] hover:border-white/25"
            }`}
          >
            Todos ({customers.length})
          </button>
          {STAGE_OPTIONS.map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setStageFilter(st.id)}
              className={`cursor-pointer rounded-full border px-3 py-1 text-[11px] font-bold transition ${
                stageFilter === st.id
                  ? "border-[#F08A60] bg-[#F08A60] text-[#0B1F28]"
                  : "border-white/10 bg-[#0B1F28]/70 text-[#C7D6DC] hover:border-white/25"
              }`}
            >
              {st.label} (
              {customers.filter((c) => c.purchaseStage === st.id).length})
            </button>
          ))}
        </div>

        {filteredCustomers.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/15 bg-[#0B1F28]/50 p-6 text-center text-xs text-[#94ADB7]">
            {customers.length === 0
              ? "Todavía no hay clientes registrados. Apenas alguien escriba por WhatsApp o por el Simulador Web, el bot pedirá su nombre y creará su ficha CRM automáticamente."
              : "No hay clientes que coincidan con el filtro aplicado."}
          </div>
        ) : (
          <div className="space-y-3">
            {filteredCustomers.map((c) => {
              const isExpanded = expandedId === c.id;
              const intent = INTENT_META[c.lastIntent];
              const isRecoverable = recoverableSet.has(c.id);
              const noteDraft = editingNotes[c.id] ?? c.notes;
              const nameDraft = editingNames[c.id] ?? (c.name ?? "");

              return (
                <article
                  key={c.id}
                  className="panel-card-interactive space-y-3 rounded-2xl border border-white/10 bg-[#0B1F28]/75 p-4 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-black text-[#FAF4EE]">
                          {c.name || "Cliente sin nombre"}
                        </span>
                        <span className="rounded-md bg-white/10 px-2 py-0.5 font-mono text-[10px] text-[#C7D6DC]">
                          {c.phone}
                        </span>
                        <span className="rounded-md border border-white/10 px-2 py-0.5 text-[10px] uppercase text-[#94ADB7]">
                          {c.channel}
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${intent.className}`}
                        >
                          {intent.label}
                        </span>
                        {isRecoverable && (
                          <span className="rounded-full border border-purple-400/50 bg-purple-500/20 px-2 py-0.5 text-[10px] font-bold text-purple-200">
                            ⏰ Recuperable
                          </span>
                        )}
                      </div>

                      {/* Intereses detectados */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] text-[#7D9AA6]">
                          {c.messageCount} mensajes • Última actividad:{" "}
                          {new Date(c.lastSeenAt).toLocaleString("es-AR")}
                        </span>
                        {c.interests.map((interest) => (
                          <span
                            key={interest}
                            className="rounded-full border border-[#F08A60]/35 bg-[#F08A60]/10 px-2 py-0.5 text-[10px] font-semibold text-[#F5A07C]"
                          >
                            {interest}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={c.purchaseStage}
                        disabled={savingId === c.id}
                        onChange={(e) =>
                          void handleUpdateCustomer(c.id, {
                            purchaseStage: e.target.value as CustomerStage,
                          })
                        }
                        className="rounded-xl border border-white/15 bg-[#133442] px-2.5 py-1.5 text-[11px] font-bold text-[#FAF4EE] focus:border-[#F08A60] focus:outline-none"
                      >
                        {STAGE_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>

                      {c.purchaseStage !== "cerrado" && (
                        <button
                          type="button"
                          disabled={sendingId === c.id}
                          onClick={() => void handleSendSingleRecovery(c)}
                          className="cursor-pointer rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-[11px] font-bold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
                        >
                          {sendingId === c.id ? "Enviando..." : "Seguimiento"}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedId(isExpanded ? null : c.id)
                        }
                        className="cursor-pointer rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-semibold text-[#C7D6DC] hover:bg-white/10"
                      >
                        {isExpanded
                          ? "Ocultar bitácora ▲"
                          : `Bitácora (${c.interactions.length}) ▼`}
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="panel-tab-enter space-y-3 border-t border-white/10 pt-3">
                      {/* Edición rápida de nombre y notas */}
                      <div className="grid gap-2.5 sm:grid-cols-12">
                        <input
                          type="text"
                          value={nameDraft}
                          onChange={(e) =>
                            setEditingNames((prev) => ({
                              ...prev,
                              [c.id]: e.target.value,
                            }))
                          }
                          placeholder="Nombre del cliente"
                          className="rounded-xl border border-white/15 bg-[#133442]/80 px-3 py-1.5 text-xs text-[#FAF4EE] focus:border-[#F08A60] focus:outline-none sm:col-span-4"
                        />
                        <input
                          type="text"
                          value={noteDraft}
                          onChange={(e) =>
                            setEditingNotes((prev) => ({
                              ...prev,
                              [c.id]: e.target.value,
                            }))
                          }
                          placeholder="Nota comercial (ej: busca talle 58 en marrón oscuro)"
                          className="rounded-xl border border-white/15 bg-[#133442]/80 px-3 py-1.5 text-xs text-[#FAF4EE] focus:border-[#F08A60] focus:outline-none sm:col-span-6"
                        />
                        <button
                          type="button"
                          disabled={savingId === c.id}
                          onClick={() =>
                            void handleUpdateCustomer(c.id, {
                              name: nameDraft,
                              notes: noteDraft,
                            })
                          }
                          className="cursor-pointer rounded-xl bg-[#F08A60] px-3 py-1.5 text-[11px] font-extrabold text-[#0B1F28] hover:bg-[#F5A07C] disabled:opacity-50 sm:col-span-2"
                        >
                          {savingId === c.id ? "Guardando..." : "Guardar ficha"}
                        </button>
                      </div>

                      {/* Historial de interacciones */}
                      <div className="space-y-2">
                        <p className="text-[10px] font-bold tracking-wider text-[#94ADB7] uppercase">
                          Bitácora de actividad ({c.interactions.length})
                        </p>
                        {c.interactions.map((it) => (
                          <div
                            key={it.id}
                            className={`rounded-xl border p-2.5 text-[11px] ${
                              it.direction === "recovery"
                                ? "border-purple-400/35 bg-purple-500/10"
                                : "border-white/10 bg-[#133442]/55"
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#94ADB7]">
                              <span>
                                {it.direction === "recovery"
                                  ? "🔁 Seguimiento de recuperación"
                                  : `💬 Consulta (${INTENT_META[it.intent].label})`}
                                {it.interest ? ` • ${it.interest}` : ""}
                              </span>
                              <span>
                                {new Date(it.createdAt).toLocaleString("es-AR")}
                              </span>
                            </div>
                            {it.direction !== "recovery" && (
                              <p className="mt-1 text-[#FAF4EE]">
                                <strong className="text-[#F5A07C]">
                                  Cliente:
                                </strong>{" "}
                                {it.userMessage}
                              </p>
                            )}
                            <p className="mt-0.5 text-[#C7D6DC]">
                              <strong className="text-emerald-300">
                                {settings.assistantName}:
                              </strong>{" "}
                              {it.replyPreview}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
