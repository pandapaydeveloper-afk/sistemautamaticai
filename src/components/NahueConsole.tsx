"use client";

import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import type {
  ActivityLogEntry,
  KnowledgeFaqItem,
  NahueSettings,
} from "@/modules/ai/store";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  source?: "gemini" | "knowledge_base";
  needsHuman?: boolean;
}

function formatRichText(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[\s\S]+?\*\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={i} className="font-bold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={i}
          className="rounded bg-white/10 px-1 py-0.5 font-mono text-[11px] text-cyan-300"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

const STORAGE_KEY = "nahue_auto_reply_chat_v1";

export function NahueConsole({
  initialSettings,
  initialFaqs,
  initialLogs,
  geminiConfigured,
}: {
  initialSettings: NahueSettings;
  initialFaqs: KnowledgeFaqItem[];
  initialLogs: ActivityLogEntry[];
  geminiConfigured: boolean;
}) {
  const [tab, setTab] = useState<"chat" | "knowledge" | "whatsapp">("chat");
  const [settings, setSettings] = useState<NahueSettings>(initialSettings);
  const [faqs, setFaqs] = useState<KnowledgeFaqItem[]>(initialFaqs);
  const [logs, setLogs] = useState<ActivityLogEntry[]>(initialLogs);

  // Estado del chat en vivo con TTL configurable
  const [customerName, setCustomerName] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: "assistant", content: initialSettings.greeting },
  ]);
  const [lastActivityAt, setLastActivityAt] = useState<number>(() =>
    Date.now(),
  );
  const [hydrated, setHydrated] = useState(false);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [purgeBanner, setPurgeBanner] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Formularios de Base de Conocimiento
  const [newQuestion, setNewQuestion] = useState("");
  const [newKeywords, setNewKeywords] = useState("");
  const [newAnswer, setNewAnswer] = useState("");
  const [savingMsg, setSavingMsg] = useState<string | null>(null);

  const ttlMs = Math.max(1, settings.autoPurgeMinutes) * 60 * 1000;

  const purgeChat = useCallback(
    (showNotice: boolean) => {
      try {
        window.localStorage.removeItem(STORAGE_KEY);
      } catch {
        // Silencioso
      }
      setMessages([{ role: "assistant", content: settings.greeting }]);
      setLastActivityAt(Date.now());
      setPurgeBanner(showNotice);
    },
    [settings.greeting],
  );

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          messages?: ChatMessage[];
          lastActivityAt?: number;
        };
        if (
          typeof parsed.lastActivityAt === "number" &&
          Date.now() - parsed.lastActivityAt < ttlMs &&
          Array.isArray(parsed.messages) &&
          parsed.messages.length > 0
        ) {
          setMessages(parsed.messages);
          setLastActivityAt(parsed.lastActivityAt);
        } else {
          window.localStorage.removeItem(STORAGE_KEY);
        }
      }
    } catch {
      // Silencioso
    } finally {
      setHydrated(true);
    }
  }, [ttlMs]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ messages, lastActivityAt }),
      );
    } catch {
      // Silencioso
    }
  }, [hydrated, lastActivityAt, messages]);

  useEffect(() => {
    const check = () => {
      const hasUserTurns = messages.some((m) => m.role === "user");
      if (hasUserTurns && Date.now() - lastActivityAt >= ttlMs) {
        purgeChat(true);
      }
    };
    const timer = window.setInterval(check, 15000);
    return () => window.clearInterval(timer);
  }, [lastActivityAt, messages, purgeChat, ttlMs]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, sending]);

  async function refreshServerState() {
    const res = await fetch("/api/knowledge");
    if (res.ok) {
      const data = (await res.json()) as {
        settings: NahueSettings;
        faqs: KnowledgeFaqItem[];
        logs: ActivityLogEntry[];
      };
      setSettings(data.settings);
      setFaqs(data.faqs);
      setLogs(data.logs);
    }
  }

  async function handleSend(text: string) {
    const clean = text.trim();
    if (!clean || sending) return;

    setPurgeBanner(false);
    const nextHistory: ChatMessage[] = [
      ...messages,
      { role: "user", content: clean },
    ];
    setMessages(nextHistory);
    setLastActivityAt(Date.now());
    setInput("");
    setSending(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName: customerName.trim() || undefined,
          messages: nextHistory.map((m) => ({
            role: m.role,
            content: m.content,
          })),
        }),
      });
      const data = (await res.json()) as {
        reply?: string;
        source?: "gemini" | "knowledge_base";
        needsHuman?: boolean;
      };
      if (res.ok && data.reply) {
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: data.reply!,
            source: data.source,
            needsHuman: data.needsHuman,
          },
        ]);
        setLastActivityAt(Date.now());
        void refreshServerState();
      }
    } finally {
      setSending(false);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingMsg(null);
    const res = await fetch("/api/knowledge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "update_settings", settings }),
    });
    if (res.ok) {
      setSavingMsg("Configuración de Nahue guardada.");
      void refreshServerState();
    }
  }

  async function handleAddFaq(e: React.FormEvent) {
    e.preventDefault();
    setSavingMsg(null);
    const res = await fetch("/api/knowledge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "add_faq",
        faq: {
          question: newQuestion,
          answer: newAnswer,
          keywords: newKeywords
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
        },
      }),
    });
    if (res.ok) {
      setNewQuestion("");
      setNewKeywords("");
      setNewAnswer("");
      setSavingMsg("Respuesta rápida agregada a la base de conocimiento.");
      void refreshServerState();
    }
  }

  async function handleToggleFaq(id: string) {
    await fetch("/api/knowledge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "toggle_faq", faqId: id }),
    });
    void refreshServerState();
  }

  async function handleDeleteFaq(id: string) {
    await fetch("/api/knowledge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete_faq", faqId: id }),
    });
    void refreshServerState();
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-white/10 bg-slate-900/75 px-6 py-4 backdrop-blur-xl">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-indigo-600 text-sm font-black text-slate-950">
              N
            </span>
            <h1 className="text-xl font-extrabold text-white">
              Sistema respuesta con IA Nahue
            </h1>
          </div>
          <p className="text-xs text-slate-400">
            Atención automática conversacional • Chat Web + Webhook WhatsApp
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${
              geminiConfigured
                ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                : "border-amber-400/40 bg-amber-500/15 text-amber-200"
            }`}
          >
            {geminiConfigured
              ? "Gemini Conectado"
              : "Modo Base Local (cargá GEMINI_API_KEY)"}
          </span>

          <div className="inline-flex rounded-xl border border-white/10 bg-slate-950/70 p-1">
            {(
              [
                { id: "chat", label: "Chat en vivo" },
                { id: "knowledge", label: "Base y Reglas" },
                { id: "whatsapp", label: "WhatsApp & Logs" },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  tab === item.id
                    ? "bg-gradient-to-r from-cyan-500 to-indigo-600 text-white"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {tab === "chat" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <section className="space-y-4 rounded-3xl border border-white/10 bg-slate-900/70 p-5 lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-white">
                  Simulador de conversación — {settings.assistantName}
                </h2>
                <p className="text-xs text-slate-400">
                  Depuración automática tras {settings.autoPurgeMinutes} min de
                  inactividad.
                </p>
              </div>
              <button
                type="button"
                onClick={() => purgeChat(false)}
                className="cursor-pointer rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/10"
              >
                Reiniciar charla
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Nombre del cliente (opcional, ej: Sofía)"
                className="flex-1 rounded-xl border border-white/10 bg-slate-950/70 px-3 py-2 text-xs text-white"
              />
              {faqs
                .filter((f) => f.active)
                .slice(0, 3)
                .map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    disabled={sending}
                    onClick={() => void handleSend(f.question)}
                    className="cursor-pointer rounded-full border border-cyan-400/30 bg-cyan-500/10 px-3 py-1 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-500/20"
                  >
                    {f.question}
                  </button>
                ))}
            </div>

            <div
              ref={scrollRef}
              className="h-80 space-y-3 overflow-y-auto rounded-2xl border border-white/10 bg-slate-950/80 p-4"
            >
              {messages.map((m, idx) => (
                <div
                  key={`${m.role}-${idx}`}
                  className={`flex ${
                    m.role === "user" ? "justify-end" : "justify-start"
                  }`}
                >
                  <div
                    className={`max-w-[85%] whitespace-pre-line rounded-2xl px-4 py-2.5 text-xs leading-relaxed ${
                      m.role === "user"
                        ? "bg-gradient-to-r from-cyan-500 to-indigo-600 font-medium text-white"
                        : "border border-white/10 bg-slate-800/80 text-slate-100"
                    }`}
                  >
                    {m.role === "assistant" && (
                      <div className="mb-1 flex items-center gap-2 text-[10px] font-bold text-cyan-300 uppercase">
                        <span>{settings.assistantName}</span>
                        {m.source && (
                          <span className="rounded bg-white/10 px-1.5 py-0.5 text-[9px] text-slate-300">
                            {m.source}
                          </span>
                        )}
                      </div>
                    )}
                    {m.role === "assistant"
                      ? formatRichText(m.content)
                      : m.content}
                  </div>
                </div>
              ))}
              {sending && (
                <div className="text-xs text-slate-400">
                  {settings.assistantName} está escribiendo...
                </div>
              )}
            </div>

            {purgeBanner && (
              <p className="text-xs text-amber-300">
                La conversación previa se depuró por inactividad (
                {settings.autoPurgeMinutes} min).
              </p>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSend(input);
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={`Escribile a ${settings.assistantName}...`}
                className="flex-1 rounded-xl border border-white/15 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                className="cursor-pointer rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 px-5 py-2.5 text-xs font-bold text-white disabled:opacity-50"
              >
                Enviar
              </button>
            </form>
          </section>

          <aside className="space-y-4 rounded-3xl border border-white/10 bg-slate-900/70 p-5 lg:col-span-4">
            <h3 className="text-sm font-bold text-white">Estado del sistema</h3>
            <div className="space-y-2 text-xs text-slate-300">
              <p>
                Negocio:{" "}
                <strong className="text-white">{settings.businessName}</strong>
              </p>
              <p>
                Asistente:{" "}
                <strong className="text-cyan-300">
                  {settings.assistantName}
                </strong>{" "}
                ({settings.tone})
              </p>
              <p>
                Reglas activas:{" "}
                <strong className="text-white">
                  {faqs.filter((f) => f.active).length} FAQs
                </strong>
              </p>
              <p>
                Escalación:{" "}
                <strong className="text-white">
                  {settings.escalationContact}
                </strong>
              </p>
            </div>
          </aside>
        </div>
      )}

      {tab === "knowledge" && (
        <div className="space-y-6">
          {savingMsg && (
            <p className="rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-4 py-2.5 text-xs text-emerald-200">
              {savingMsg}
            </p>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            <form
              onSubmit={handleSaveSettings}
              className="space-y-3 rounded-3xl border border-white/10 bg-slate-900/70 p-5"
            >
              <h2 className="text-base font-bold text-white">
                Identidad y Comportamiento de {settings.assistantName}
              </h2>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  value={settings.assistantName}
                  onChange={(e) =>
                    setSettings({ ...settings, assistantName: e.target.value })
                  }
                  placeholder="Nombre asistente"
                  className="rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2 text-xs text-white"
                />
                <input
                  type="text"
                  value={settings.businessName}
                  onChange={(e) =>
                    setSettings({ ...settings, businessName: e.target.value })
                  }
                  placeholder="Nombre negocio"
                  className="rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2 text-xs text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <select
                  value={settings.tone}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      tone: e.target.value as NahueSettings["tone"],
                    })
                  }
                  className="rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2 text-xs text-white"
                >
                  <option value="cercano">Tono cercano</option>
                  <option value="formal">Tono formal</option>
                  <option value="comercial">Tono comercial</option>
                </select>
                <input
                  type="number"
                  min={1}
                  max={120}
                  value={settings.autoPurgeMinutes}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      autoPurgeMinutes: Number(e.target.value) || 10,
                    })
                  }
                  placeholder="Minutos depuración"
                  className="rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2 text-xs text-white"
                />
              </div>

              <input
                type="text"
                value={settings.escalationContact}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    escalationContact: e.target.value,
                  })
                }
                placeholder="Email o WhatsApp de derivación"
                className="w-full rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2 text-xs text-white"
              />

              <textarea
                rows={3}
                value={settings.systemRules}
                onChange={(e) =>
                  setSettings({ ...settings, systemRules: e.target.value })
                }
                placeholder="Instrucciones del sistema"
                className="w-full rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2 text-xs text-white"
              />

              <button
                type="submit"
                className="cursor-pointer rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 px-4 py-2.5 text-xs font-bold text-white"
              >
                Guardar configuración
              </button>
            </form>

            <form
              onSubmit={handleAddFaq}
              className="space-y-3 rounded-3xl border border-white/10 bg-slate-900/70 p-5"
            >
              <h2 className="text-base font-bold text-white">
                Agregar Respuesta Rápida / FAQ
              </h2>
              <input
                type="text"
                required
                value={newQuestion}
                onChange={(e) => setNewQuestion(e.target.value)}
                placeholder="Pregunta frecuente (ej: ¿Tienen cuotas sin interés?)"
                className="w-full rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                value={newKeywords}
                onChange={(e) => setNewKeywords(e.target.value)}
                placeholder="Palabras clave separadas por coma (ej: cuotas, tarjeta, interes)"
                className="w-full rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2 text-xs text-white"
              />
              <textarea
                rows={3}
                required
                value={newAnswer}
                onChange={(e) => setNewAnswer(e.target.value)}
                placeholder="Respuesta oficial que dará Nahue..."
                className="w-full rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2 text-xs text-white"
              />
              <button
                type="submit"
                className="cursor-pointer rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-500 px-4 py-2.5 text-xs font-bold text-white"
              >
                Agregar a la base de Nahue
              </button>
            </form>
          </div>

          <section className="space-y-3 rounded-3xl border border-white/10 bg-slate-900/70 p-5">
            <h3 className="text-sm font-bold text-white">
              Respuestas cargadas ({faqs.length})
            </h3>
            <div className="space-y-2">
              {faqs.map((f) => (
                <div
                  key={f.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-slate-950/60 px-4 py-3 text-xs"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="font-bold text-white">{f.question}</p>
                    <p className="text-slate-300">{f.answer}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleToggleFaq(f.id)}
                      className={`cursor-pointer rounded-lg px-2.5 py-1 font-semibold ${
                        f.active
                          ? "bg-emerald-500/20 text-emerald-200"
                          : "bg-slate-700 text-slate-300"
                      }`}
                    >
                      {f.active ? "Activa" : "Pausada"}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteFaq(f.id)}
                      className="cursor-pointer rounded-lg bg-rose-500/20 px-2.5 py-1 font-semibold text-rose-200"
                    >
                      Eliminar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {tab === "whatsapp" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="space-y-3 rounded-3xl border border-white/10 bg-slate-900/70 p-5">
            <h2 className="text-base font-bold text-white">
              Conexión Webhook WhatsApp Cloud API
            </h2>
            <p className="text-xs leading-relaxed text-slate-300">
              Conectá tu número de Meta / WhatsApp Business apuntando el webhook
              a esta ruta. Cada mensaje entrante responde automáticamente usando
              Gemini y la base de conocimiento de Nahue.
            </p>
            <div className="space-y-2 rounded-2xl border border-white/10 bg-slate-950/80 p-3.5 font-mono text-xs text-cyan-300">
              <p>GET / POST /api/webhooks/whatsapp</p>
              <p className="text-[11px] text-slate-400">
                Variables en .env.local: WHATSAPP_VERIFY_TOKEN,
                WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID
              </p>
            </div>
          </section>

          <section className="space-y-3 rounded-3xl border border-white/10 bg-slate-900/70 p-5">
            <h2 className="text-base font-bold text-white">
              Últimas respuestas enviadas ({logs.length})
            </h2>
            {logs.length === 0 ? (
              <p className="text-xs text-slate-400">
                Todavía no hay mensajes registrados. Probá el chat en vivo para
                ver el historial.
              </p>
            ) : (
              <div className="max-h-72 space-y-2 overflow-y-auto">
                {logs.map((log) => (
                  <div
                    key={log.id}
                    className="rounded-xl border border-white/10 bg-slate-950/60 p-3 text-xs"
                  >
                    <div className="flex justify-between text-[10px] text-slate-400">
                      <span>
                        Canal: {log.channel} • Motor: {log.source}
                      </span>
                      <span>
                        {new Date(log.createdAt).toLocaleTimeString("es-AR")}
                      </span>
                    </div>
                    <p className="mt-1 font-semibold text-white">
                      Consulta: {log.userMessage}
                    </p>
                    <p className="mt-0.5 text-slate-300">
                      Nahue: {log.replyPreview}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
