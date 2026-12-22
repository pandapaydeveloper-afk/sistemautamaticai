"use client";

import { useMemo, useState } from "react";
import type { ActivityLogEntry } from "@/modules/ai/store";

export interface HistorySummaryItem {
  id: string;
  code: string;
  createdAt: string;
  actorPhone: string;
  actorName: string;
  channel: "whatsapp" | "web";
  inputType: "text" | "audio" | "ui";
  rawCommand: string;
  summary: string;
  revertedAt: string | null;
  revertedBy: string | null;
}

interface AuditHistorySectionProps {
  history: HistorySummaryItem[];
  logs: ActivityLogEntry[];
  revertingCode: string | null;
  onRevert: (code: string) => Promise<void>;
}

type AuditCategory = "all" | "catalog" | "config" | "conversations";

function classifyHistoryEntry(entry: HistorySummaryItem): "catalog" | "config" {
  const haystack = `${entry.rawCommand} ${entry.summary}`.toLowerCase();
  if (
    /(catalog|stock|precio|producto|modelo|sombrero|adjust_stock|toggle_catalog|delete_catalog|upsert_catalog)/.test(
      haystack,
    )
  ) {
    return "catalog";
  }
  return "config";
}

export function AuditHistorySection({
  history,
  logs,
  revertingCode,
  onRevert,
}: AuditHistorySectionProps) {
  const [filter, setFilter] = useState<AuditCategory>("all");
  const [search, setSearch] = useState("");

  const items = useMemo(() => {
    const q = search.trim().toLowerCase();

    const changeItems = history.map((h) => ({
      kind: "change" as const,
      category: classifyHistoryEntry(h),
      createdAt: h.createdAt,
      id: h.id,
      entry: h,
    }));

    const conversationItems = logs.map((l) => ({
      kind: "conversation" as const,
      category: "conversations" as const,
      createdAt: l.createdAt,
      id: l.id,
      log: l,
    }));

    return [...changeItems, ...conversationItems]
      .filter((item) => {
        if (filter !== "all" && item.category !== filter) return false;
        if (!q) return true;
        if (item.kind === "change") {
          return `${item.entry.code} ${item.entry.summary} ${item.entry.rawCommand} ${item.entry.actorName}`
            .toLowerCase()
            .includes(q);
        }
        return `${item.log.fromPhone ?? ""} ${item.log.userMessage} ${item.log.replyPreview} ${item.log.source}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }, [history, logs, filter, search]);

  const catalogCount = history.filter(
    (h) => classifyHistoryEntry(h) === "catalog",
  ).length;
  const configCount = history.length - catalogCount;

  return (
    <section className="space-y-4 rounded-3xl border border-white/10 bg-[#133442]/85 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[#FAF4EE]">
            Trazabilidad e historial auditable ({items.length})
          </h3>
          <p className="text-xs text-[#A9C0C9]">
            Registro unificado de cambios de precio, stock, configuración y
            conversaciones del bot con reversión en 1 clic.
          </p>
        </div>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar código REV, producto o chat..."
          className="w-full rounded-xl border border-white/15 bg-[#0B1F28]/85 px-3 py-2 text-xs text-[#FAF4EE] focus:border-[#F08A60] focus:outline-none sm:w-64"
        />
      </div>

      {/* Filtros de categoría */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: "all", label: `Todo (${history.length + logs.length})` },
            { id: "catalog", label: `Precios y Stock (${catalogCount})` },
            { id: "config", label: `Configuración (${configCount})` },
            { id: "conversations", label: `Conversaciones (${logs.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`cursor-pointer rounded-full border px-3 py-1 text-[11px] font-bold transition ${
              filter === tab.id
                ? "border-[#F08A60] bg-[#F08A60] text-[#0B1F28]"
                : "border-white/10 bg-[#0B1F28]/70 text-[#C7D6DC] hover:border-white/25"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {items.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-white/15 bg-[#0B1F28]/50 p-6 text-center text-xs text-[#94ADB7]">
          No hay registros todavía para esta categoría. Cada ajuste de precio,
          stock o conversación quedará auditado automáticamente acá.
        </p>
      ) : (
        <div className="space-y-2.5">
          {items.map((item) => {
            if (item.kind === "change") {
              const entry = item.entry;
              return (
                <div
                  key={entry.id}
                  className="panel-card-interactive rounded-2xl border border-white/10 bg-[#0B1F28]/75 p-3.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#94ADB7]">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="font-mono text-[#F5A07C]">
                        {entry.code}
                      </strong>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase ${
                          item.category === "catalog"
                            ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                            : "border-cyan-400/35 bg-cyan-500/15 text-cyan-200"
                        }`}
                      >
                        {item.category === "catalog"
                          ? "Precio / Stock"
                          : "Configuración"}
                      </span>
                      <span>
                        {entry.actorName} ({entry.channel}/{entry.inputType})
                      </span>
                    </div>
                    <span>
                      {new Date(entry.createdAt).toLocaleString("es-AR")}
                    </span>
                  </div>
                  <p className="mt-1.5 whitespace-pre-line text-[#FAF4EE]">
                    {entry.summary}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[10px] text-[#7D9AA6]">
                      Origen: {entry.rawCommand}
                    </span>
                    {entry.revertedAt ? (
                      <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] text-[#94ADB7]">
                        Revertido
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={revertingCode !== null}
                        onClick={() => void onRevert(entry.code)}
                        className="cursor-pointer rounded-lg border border-[#F08A60]/40 bg-[#F08A60]/15 px-3 py-1 text-[10px] font-bold text-[#F5A07C] hover:bg-[#F08A60]/25 disabled:opacity-50"
                      >
                        {revertingCode === entry.code
                          ? "Revirtiendo..."
                          : "Deshacer cambio"}
                      </button>
                    )}
                  </div>
                </div>
              );
            }

            const log = item.log;
            return (
              <div
                key={log.id}
                className="rounded-2xl border border-white/10 bg-[#0B1F28]/60 p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#94ADB7]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full border border-purple-400/35 bg-purple-500/15 px-2 py-0.5 text-[9px] font-bold uppercase text-purple-200">
                      Conversación ({log.channel})
                    </span>
                    <span className="font-semibold text-[#FAF4EE]">
                      {log.fromPhone || "Cliente"}
                    </span>
                    <span>• Motor: {log.source}</span>
                    {log.needsHuman && (
                      <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-amber-200">
                        Derivado
                      </span>
                    )}
                  </div>
                  <span>{new Date(log.createdAt).toLocaleString("es-AR")}</span>
                </div>
                <p className="mt-1.5 text-[#FAF4EE]">
                  <strong className="text-[#F5A07C]">Entrada:</strong>{" "}
                  {log.userMessage}
                </p>
                <p className="mt-0.5 text-[#C7D6DC]">
                  <strong className="text-emerald-300">Respuesta:</strong>{" "}
                  {log.replyPreview}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
