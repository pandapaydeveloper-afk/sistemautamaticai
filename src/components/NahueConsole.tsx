"use client";

import Link from "next/link";
import {
  type ChangeEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { AndinoLogo3D } from "@/components/AndinoLogo3D";
import type {
  ActivityLogEntry,
  CatalogItem,
  KnowledgeFaqItem,
  NahueSettings,
} from "@/modules/ai/store";

interface HistorySummaryItem {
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

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  source?: "gemini" | "openai" | "knowledge_base";
  needsHuman?: boolean;
}

interface AdminChatMessage {
  role: "admin" | "bot";
  content: string;
  inputType?: "text" | "audio";
  transcript?: string;
  status?:
    | "unauthorized"
    | "awaiting_confirmation"
    | "confirmed"
    | "cancelled"
    | "info"
    | "not_understood";
  historyCode?: string | null;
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

const ADMIN_EXAMPLES = [
  "Agregá Sombrero Gaucho Lana de Oveja a $85.000",
  "Agregá Sombrero Fedora Pelo de Conejo a $120.000",
  "Subí Sombrero Gaucho Lana de Oveja a $92.000",
  "Sin stock Sombrero Fedora Pelo de Conejo",
  "Horario nuevo: lunes a sábado de 10 a 20 hs",
  "/estado",
  "/historial",
  "Revertí el último cambio",
];

export function NahueConsole({
  initialSettings,
  initialCatalog,
  initialFaqs,
  initialHistory,
  initialPausedPhones,
  initialLogs,
  configuredAdminPhones,
  geminiConfigured,
  openaiConfigured,
  whatsappConfigured,
  storageMode,
}: {
  initialSettings: NahueSettings;
  initialCatalog: CatalogItem[];
  initialFaqs: KnowledgeFaqItem[];
  initialHistory: HistorySummaryItem[];
  initialPausedPhones: string[];
  initialLogs: ActivityLogEntry[];
  configuredAdminPhones: string[];
  geminiConfigured: boolean;
  openaiConfigured: boolean;
  whatsappConfigured: boolean;
  storageMode: "upstash_redis" | "local_file";
}) {
  const [tab, setTab] = useState<"admin" | "chat" | "knowledge" | "whatsapp">(
    "admin",
  );
  const [settings, setSettings] = useState<NahueSettings>(initialSettings);
  const [catalog, setCatalog] = useState<CatalogItem[]>(initialCatalog);
  const [faqs, setFaqs] = useState<KnowledgeFaqItem[]>(initialFaqs);
  const [history, setHistory] = useState<HistorySummaryItem[]>(initialHistory);
  const [pausedPhones, setPausedPhones] =
    useState<string[]>(initialPausedPhones);
  const [logs, setLogs] = useState<ActivityLogEntry[]>(initialLogs);
  const [adminPhonesInput, setAdminPhonesInput] = useState<string>(
    initialSettings.adminPhones.join(", "),
  );

  // Estado Modo Administrador (Nahuel)
  const defaultAdminPhone =
    configuredAdminPhones[0] ?? initialSettings.adminPhones[0] ?? "+5493885202494";
  const [adminPhone, setAdminPhone] = useState(defaultAdminPhone);
  const [adminAuthState, setAdminAuthState] = useState<
    "idle" | "authorized" | "unauthorized"
  >("idle");
  const [adminAuthNotice, setAdminAuthNotice] = useState<string>(
    "Paso 1: validá el número de WhatsApp de Nahuel para activar el Modo Administrador.",
  );
  const [validatingPhone, setValidatingPhone] = useState(false);
  const [adminMessages, setAdminMessages] = useState<AdminChatMessage[]>([
    {
      role: "bot",
      content:
        "¡Hola! Primero validá el número de **Nahuel** arriba para activar el Modo Administrador. Después podés enviarme comandos o lenguaje natural por **texto o audio**: te voy a resumir el cambio y pedir confirmación antes de guardar en la base de datos.",
    },
  ]);
  const [adminInput, setAdminInput] = useState("");
  const [adminSending, setAdminSending] = useState(false);
  const [pendingSummary, setPendingSummary] = useState<string | null>(null);
  const [lastConfirmedCode, setLastConfirmedCode] = useState<string | null>(
    null,
  );
  const [isRecording, setIsRecording] = useState(false);
  const [audioNotice, setAudioNotice] = useState<string | null>(null);
  const [simulateAudioMode, setSimulateAudioMode] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioFileInputRef = useRef<HTMLInputElement | null>(null);
  const adminScrollRef = useRef<HTMLDivElement | null>(null);

  // Estado del chat de clientes con TTL configurable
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

  // Formularios de Catálogo, Base de Conocimiento y Pausas
  const [newProdName, setNewProdName] = useState("");
  const [newProdPrice, setNewProdPrice] = useState("");
  const [newProdCategory, setNewProdCategory] = useState("Sombreros");
  const [newProdDescription, setNewProdDescription] = useState("");
  const [newQuestion, setNewQuestion] = useState("");
  const [newKeywords, setNewKeywords] = useState("");
  const [newAnswer, setNewAnswer] = useState("");
  const [newPausePhone, setNewPausePhone] = useState("");
  const [savingMsg, setSavingMsg] = useState<string | null>(null);
  const [revertingId, setRevertingId] = useState<string | null>(null);
  const [testingOpenAi, setTestingOpenAi] = useState(false);
  const [togglingBot, setTogglingBot] = useState(false);
  const [openAiCheckBanner, setOpenAiCheckBanner] = useState<{
    ok: boolean;
    detail: string;
  } | null>(null);

  const ttlMs = Math.max(1, settings.autoPurgeMinutes) * 60 * 1000;
  const anyLlmConfigured = geminiConfigured || openaiConfigured;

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

  useEffect(() => {
    if (adminScrollRef.current) {
      adminScrollRef.current.scrollTop = adminScrollRef.current.scrollHeight;
    }
  }, [adminMessages, adminSending]);

  async function refreshServerState() {
    const res = await fetch("/api/knowledge");
    if (res.ok) {
      const data = (await res.json()) as {
        settings: NahueSettings;
        catalog: CatalogItem[];
        faqs: KnowledgeFaqItem[];
        pausedPhones: string[];
        history: HistorySummaryItem[];
        logs: ActivityLogEntry[];
      };
      setSettings(data.settings);
      setAdminPhonesInput(data.settings.adminPhones.join(", "));
      setCatalog(data.catalog);
      setFaqs(data.faqs);
      setPausedPhones(data.pausedPhones);
      setHistory(data.history);
      setLogs(data.logs);
    }
  }

  async function handleValidateAdminPhone(phoneOverride?: string) {
    const phoneToCheck = (phoneOverride ?? adminPhone).trim();
    if (!phoneToCheck) return;
    setValidatingPhone(true);
    setAudioNotice(null);
    try {
      const res = await fetch(
        `/api/admin-chat?phone=${encodeURIComponent(phoneToCheck)}`,
      );
      const data = (await res.json()) as {
        authorized?: boolean;
        message?: string;
        pendingAction?: { summary: string } | null;
      };
      if (res.ok && data.authorized) {
        setAdminAuthState("authorized");
        setAdminAuthNotice(
          data.message ??
            `Número validado. Modo Administrador activo para ${settings.adminName}.`,
        );
        setPendingSummary(data.pendingAction?.summary ?? null);
      } else {
        setAdminAuthState("unauthorized");
        setAdminAuthNotice(
          data.message ??
            "Este número no está autorizado para el Modo Administrador de Nahuel.",
        );
        setPendingSummary(null);
      }
    } finally {
      setValidatingPhone(false);
    }
  }

  async function sendAdminPayload(params: {
    text?: string;
    asSimulatedAudio?: boolean;
    audioBlob?: Blob;
    audioFileName?: string;
  }) {
    const phone = adminPhone.trim();
    if (!phone || adminSending) return;
    setAudioNotice(null);
    setLastConfirmedCode(null);

    const isAudio = Boolean(params.audioBlob || params.asSimulatedAudio);
    const displayUserText = params.audioBlob
      ? "🎙️ [Audio enviado para transcribir...]"
      : params.asSimulatedAudio
        ? `🎙️ [Audio] "${params.text}"`
        : (params.text ?? "");

    setAdminMessages((prev) => [
      ...prev,
      {
        role: "admin",
        content: displayUserText,
        inputType: isAudio ? "audio" : "text",
      },
    ]);
    setAdminSending(true);

    try {
      let res: Response;
      if (params.audioBlob) {
        const form = new FormData();
        form.append("phone", phone);
        form.append(
          "audio",
          params.audioBlob,
          params.audioFileName ?? "nota-de-voz.webm",
        );
        res = await fetch("/api/admin-chat", {
          method: "POST",
          body: form,
        });
      } else {
        res = await fetch("/api/admin-chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            params.asSimulatedAudio
              ? { phone, simulatedTranscript: params.text }
              : { phone, text: params.text },
          ),
        });
      }

      const data = (await res.json()) as {
        authorized?: boolean;
        reply?: string;
        error?: string;
        status?: AdminChatMessage["status"];
        transcript?: string;
        pendingSummary?: string;
        historyCode?: string | null;
      };

      if (data.error && !data.reply) {
        setAudioNotice(data.error);
        setAdminMessages((prev) => [
          ...prev,
          { role: "bot", content: `⚠️ ${data.error}` },
        ]);
        return;
      }

      if (data.authorized === false || data.status === "unauthorized") {
        setAdminAuthState("unauthorized");
        setAdminAuthNotice(
          data.reply ?? "Número no autorizado para el Modo Administrador.",
        );
        setPendingSummary(null);
      } else if (data.authorized === true) {
        setAdminAuthState("authorized");
        setAdminAuthNotice(
          `Número validado (${phone}). Modo Administrador activo para ${settings.adminName}.`,
        );
      }

      if (data.status === "awaiting_confirmation") {
        setPendingSummary(data.pendingSummary ?? null);
      } else if (data.status === "confirmed" || data.status === "cancelled") {
        setPendingSummary(null);
        if (data.status === "confirmed") {
          setLastConfirmedCode(data.historyCode ?? "OK");
          await refreshServerState();
        }
      }

      setAdminMessages((prev) => [
        ...prev,
        {
          role: "bot",
          content: data.reply ?? "Respuesta procesada.",
          transcript: data.transcript,
          status: data.status,
          historyCode: data.historyCode,
        },
      ]);
    } finally {
      setAdminSending(false);
    }
  }

  async function handleAdminTextSubmit(textOverride?: string) {
    const clean = (textOverride ?? adminInput).trim();
    if (!clean) return;
    if (!textOverride) setAdminInput("");
    await sendAdminPayload({
      text: clean,
      asSimulatedAudio: simulateAudioMode,
    });
  }

  async function handleToggleRecording() {
    setAudioNotice(null);
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      return;
    }

    if (
      typeof window === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setAudioNotice(
        "Tu navegador no habilita micrófono aquí. Podés subir un archivo de audio o activar 'Modo Audio Simulado'.",
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) audioChunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        if (blob.size > 0) {
          void sendAdminPayload({
            audioBlob: blob,
            audioFileName: "audio-nahuel.webm",
          });
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setAudioNotice(
        "No se pudo acceder al micrófono. Verificá los permisos o usá subir archivo / audio simulado.",
      );
    }
  }

  function handleAudioFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    void sendAdminPayload({ audioBlob: file, audioFileName: file.name });
  }

  async function handleRevertHistory(changeIdOrCode: string) {
    setRevertingId(changeIdOrCode);
    setSavingMsg(null);
    try {
      const res = await fetch("/api/knowledge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "revert_change",
          changeId: changeIdOrCode,
        }),
      });
      if (res.status === 401) {
        setSavingMsg(
          "Iniciá sesión en el Panel de Nahuel (/panel) para revertir cambios.",
        );
        return;
      }
      const data = (await res.json()) as { ok?: boolean; message?: string };
      if (data.message) {
        setSavingMsg(data.message);
        setAdminMessages((prev) => [
          ...prev,
          { role: "bot", content: `↩️ ${data.message}`, status: "confirmed" },
        ]);
      }
      await refreshServerState();
    } finally {
      setRevertingId(null);
    }
  }

  async function handleSendCustomer(text: string) {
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
          messageId: `web-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
          messages: nextHistory.map((m) => ({
            role: m.role,
            content: m.content,
          })),
        }),
      });
      const data = (await res.json()) as {
        reply?: string;
        source?: "gemini" | "openai" | "knowledge_base";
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
    const parsedPhones = adminPhonesInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const payload: NahueSettings = {
      ...settings,
      adminPhones: parsedPhones.length > 0 ? parsedPhones : settings.adminPhones,
    };
    const res = await fetch("/api/knowledge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "update_settings", settings: payload }),
    });
    if (res.status === 401) {
      setSavingMsg(
        "Iniciá sesión en el Panel de Nahuel (/panel) para guardar cambios.",
      );
      return;
    }
    if (res.ok) {
      setSavingMsg(
        "Configuración guardada y registrada en el historial de cambios.",
      );
      await refreshServerState();
    }
  }

  async function handleUpsertCatalog(e: React.FormEvent) {
    e.preventDefault();
    setSavingMsg(null);
    const price = Number(newProdPrice);
    if (!newProdName.trim() || !Number.isFinite(price) || price <= 0) return;

    const res = await fetch("/api/knowledge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "upsert_catalog",
        catalogItem: {
          name: newProdName.trim(),
          price,
          category: newProdCategory.trim() || "General",
          description: newProdDescription.trim(),
          available: true,
        },
      }),
    });
    if (res.status === 401) {
      setSavingMsg(
        "Iniciá sesión en el Panel de Nahuel (/panel) para modificar el catálogo.",
      );
      return;
    }
    if (res.ok) {
      setNewProdName("");
      setNewProdPrice("");
      setNewProdDescription("");
      setSavingMsg("Producto guardado en el catálogo oficial.");
      await refreshServerState();
    }
  }

  async function handleToggleCatalog(id: string) {
    await fetch("/api/knowledge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "toggle_catalog", catalogId: id }),
    });
    await refreshServerState();
  }

  async function handleDeleteCatalog(id: string) {
    await fetch("/api/knowledge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete_catalog", catalogId: id }),
    });
    await refreshServerState();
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
    if (res.status === 401) {
      setSavingMsg(
        "Iniciá sesión en el Panel de Nahuel (/panel) para agregar FAQs.",
      );
      return;
    }
    if (res.ok) {
      setNewQuestion("");
      setNewKeywords("");
      setNewAnswer("");
      setSavingMsg("Respuesta rápida agregada a la base de conocimiento.");
      await refreshServerState();
    }
  }

  async function handleToggleFaq(id: string) {
    await fetch("/api/knowledge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "toggle_faq", faqId: id }),
    });
    await refreshServerState();
  }

  async function handleDeleteFaq(id: string) {
    await fetch("/api/knowledge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete_faq", faqId: id }),
    });
    await refreshServerState();
  }

  async function handleToggleBot() {
    if (togglingBot) return;
    const nextEnabled = !settings.botEnabled;
    setTogglingBot(true);
    setSavingMsg(null);
    try {
      const res = await fetch("/api/knowledge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "set_bot_enabled",
          botEnabled: nextEnabled,
        }),
      });
      if (res.status === 401) {
        setSavingMsg(
          "Iniciá sesión en el Panel de Nahuel (/panel) para prender o apagar el bot.",
        );
        return;
      }
      if (res.ok) {
        setSettings((prev) => ({ ...prev, botEnabled: nextEnabled }));
        setSavingMsg(
          nextEnabled
            ? "Bot PRENDIDO: las respuestas automáticas están activas."
            : "Bot APAGADO: las respuestas automáticas quedaron pausadas.",
        );
        await refreshServerState();
      }
    } finally {
      setTogglingBot(false);
    }
  }

  async function handleTestOpenAi() {
    setTestingOpenAi(true);
    setOpenAiCheckBanner(null);
    try {
      const res = await fetch("/api/health?checkOpenAi=1");
      if (res.ok) {
        const data = (await res.json()) as {
          openAiCheck?: { ok: boolean; detail: string };
        };
        if (data.openAiCheck) {
          setOpenAiCheckBanner(data.openAiCheck);
        }
      }
    } finally {
      setTestingOpenAi(false);
    }
  }

  async function handleTogglePauseCustomer(phone: string, paused: boolean) {
    const clean = phone.trim();
    if (!clean) return;
    await fetch("/api/knowledge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "toggle_pause_phone",
        phone: clean,
        paused,
      }),
    });
    setNewPausePhone("");
    await refreshServerState();
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[#F08A60]/25 bg-[#133442]/90 px-6 py-4 backdrop-blur-xl">
        <div className="space-y-1">
          <div className="flex items-center gap-3.5">
            <AndinoLogo3D size="sm" />
            <h1 className="text-xl font-extrabold text-[#FAF4EE]">
              Andino — Asistente con IA Nahue
            </h1>
          </div>
          <p className="text-xs text-[#A9C0C9]">
            Sombreros artesanales • Modo Administrador + WhatsApp Business 24/7
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={togglingBot}
            onClick={() => void handleToggleBot()}
            className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-extrabold transition disabled:opacity-50 ${
              settings.botEnabled
                ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30"
                : "border-rose-400/50 bg-rose-500/20 text-rose-100 hover:bg-rose-500/30"
            }`}
          >
            {togglingBot
              ? "Cambiando..."
              : settings.botEnabled
                ? "● Bot PRENDIDO (Apagar)"
                : "○ Bot APAGADO (Prender)"}
          </button>

          <Link
            href="/tienda"
            className="rounded-full border border-white/20 bg-white/10 px-3.5 py-1 text-xs font-extrabold text-[#FAF4EE] transition hover:border-[#F08A60]/60 hover:bg-white/15"
          >
            Tienda →
          </Link>

          <Link
            href="/panel"
            className="rounded-full border border-[#F08A60]/50 bg-[#F08A60] px-3.5 py-1 text-xs font-extrabold text-[#0B1F28] transition hover:bg-[#F5A07C]"
          >
            Panel de Nahuel
          </Link>

          <span
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${
              anyLlmConfigured
                ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                : "border-amber-400/40 bg-amber-500/15 text-amber-200"
            }`}
          >
            {anyLlmConfigured
              ? `IA: ${settings.aiProvider.toUpperCase()} (${[geminiConfigured && "Gemini", openaiConfigured && "OpenAI"].filter(Boolean).join(" + ")})`
              : "Modo Local (sin API key IA)"}
          </span>

          <span
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${
              storageMode === "upstash_redis"
                ? "border-cyan-400/40 bg-cyan-500/15 text-cyan-200"
                : "border-slate-500/40 bg-slate-800 text-slate-300"
            }`}
          >
            {storageMode === "upstash_redis" ? "BD: Nube Redis" : "BD: Local"}
          </span>

          <button
            type="button"
            disabled={testingOpenAi}
            onClick={() => void handleTestOpenAi()}
            className="cursor-pointer rounded-full border border-indigo-400/40 bg-indigo-500/15 px-3 py-1 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25 disabled:opacity-50"
          >
            {testingOpenAi ? "Probando OpenAI..." : "Probar OpenAI"}
          </button>

          <div className="inline-flex flex-wrap rounded-xl border border-white/10 bg-slate-950/70 p-1">
            {(
              [
                { id: "admin", label: "Modo Admin (Nahuel)" },
                { id: "chat", label: "Chat Cliente" },
                { id: "knowledge", label: "Catálogo y Base" },
                { id: "whatsapp", label: "Historial & WhatsApp" },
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

      {openAiCheckBanner && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs ${
            openAiCheckBanner.ok
              ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-100"
              : "border-amber-400/40 bg-amber-500/15 text-amber-100"
          }`}
        >
          <span>
            {openAiCheckBanner.ok ? "✅ " : "⚠️ "}
            {openAiCheckBanner.detail}
          </span>
          <button
            type="button"
            onClick={() => setOpenAiCheckBanner(null)}
            className="cursor-pointer font-bold hover:underline"
          >
            Cerrar
          </button>
        </div>
      )}

      {savingMsg && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-4 py-2.5 text-xs text-emerald-200">
          <span>{savingMsg}</span>
          <button
            type="button"
            onClick={() => setSavingMsg(null)}
            className="cursor-pointer font-bold text-emerald-100 hover:underline"
          >
            Cerrar
          </button>
        </div>
      )}

      {tab === "admin" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <section className="space-y-4 rounded-3xl border border-white/10 bg-slate-900/70 p-5 lg:col-span-8">
            {/* Paso 1: Validación del número de Nahuel */}
            <div className="space-y-3 rounded-2xl border border-white/10 bg-slate-950/75 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-white">
                    1. Validación de número de {settings.adminName}
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Autorizados: {settings.adminPhones.join(", ")}
                  </p>
                </div>
                <span
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                    adminAuthState === "authorized"
                      ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                      : adminAuthState === "unauthorized"
                        ? "border-rose-400/40 bg-rose-500/15 text-rose-200"
                        : "border-slate-500/40 bg-slate-800 text-slate-300"
                  }`}
                >
                  {adminAuthState === "authorized"
                    ? "Modo Admin ACTIVO"
                    : adminAuthState === "unauthorized"
                      ? "Número NO autorizado"
                      : "Pendiente de validar"}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={adminPhone}
                  onChange={(e) => {
                    setAdminPhone(e.target.value);
                    setAdminAuthState("idle");
                  }}
                  placeholder="+5493885202494"
                  className="min-w-[200px] flex-1 rounded-xl border border-white/15 bg-slate-900 px-3 py-2 font-mono text-xs text-white focus:border-cyan-400 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={validatingPhone || !adminPhone.trim()}
                  onClick={() => void handleValidateAdminPhone()}
                  className="cursor-pointer rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                >
                  {validatingPhone ? "Validando..." : "Validar número"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAdminPhone(defaultAdminPhone);
                    void handleValidateAdminPhone(defaultAdminPhone);
                  }}
                  className="cursor-pointer rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/20"
                >
                  Usar número de {settings.adminName}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const fake = "+5491199998888";
                    setAdminPhone(fake);
                    void handleValidateAdminPhone(fake);
                  }}
                  className="cursor-pointer rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/20"
                >
                  Probar no autorizado
                </button>
              </div>
              <p className="text-[11px] text-slate-300">{adminAuthNotice}</p>
            </div>

            {/* Paso 2: Comandos rápidos o lenguaje natural */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-slate-300 uppercase">
                  2. Comandos o lenguaje natural (texto o audio)
                </h3>
                <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-cyan-300">
                  <input
                    type="checkbox"
                    checked={simulateAudioMode}
                    onChange={(e) => setSimulateAudioMode(e.target.checked)}
                    className="accent-cyan-400"
                  />
                  Enviar texto como audio transcripto (demo sin API key)
                </label>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {ADMIN_EXAMPLES.map((example) => (
                  <button
                    key={example}
                    type="button"
                    disabled={adminSending}
                    onClick={() => void handleAdminTextSubmit(example)}
                    className="cursor-pointer rounded-full border border-cyan-400/30 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-500/20 disabled:opacity-50"
                  >
                    {example}
                  </button>
                ))}
              </div>
            </div>

            {/* Conversación del Modo Administrador */}
            <div
              ref={adminScrollRef}
              className="h-72 space-y-3 overflow-y-auto rounded-2xl border border-white/10 bg-slate-950/80 p-4"
            >
              {adminMessages.map((m, idx) => (
                <div
                  key={`${m.role}-${idx}`}
                  className={`flex ${
                    m.role === "admin" ? "justify-end" : "justify-start"
                  }`}
                >
                  <div
                    className={`max-w-[88%] whitespace-pre-line rounded-2xl px-4 py-2.5 text-xs leading-relaxed ${
                      m.role === "admin"
                        ? "bg-gradient-to-r from-indigo-500 to-cyan-600 font-medium text-white"
                        : m.status === "unauthorized"
                          ? "border border-rose-400/40 bg-rose-950/50 text-rose-100"
                          : m.status === "awaiting_confirmation"
                            ? "border border-amber-400/40 bg-amber-950/35 text-amber-50"
                            : m.status === "confirmed"
                              ? "border border-emerald-400/40 bg-emerald-950/35 text-emerald-50"
                              : "border border-white/10 bg-slate-800/80 text-slate-100"
                    }`}
                  >
                    {m.role === "bot" && (
                      <div className="mb-1 flex items-center gap-2 text-[10px] font-bold text-cyan-300 uppercase">
                        <span>{settings.assistantName} • Modo Admin</span>
                        {m.historyCode && (
                          <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[9px] text-emerald-200">
                            {m.historyCode}
                          </span>
                        )}
                      </div>
                    )}
                    {m.role === "bot" ? formatRichText(m.content) : m.content}
                  </div>
                </div>
              ))}
              {adminSending && (
                <div className="text-xs text-slate-400">
                  Procesando comando de {settings.adminName}...
                </div>
              )}
            </div>

            {/* Paso 3: Banner de Confirmación antes de aplicar */}
            {pendingSummary && (
              <div className="space-y-3 rounded-2xl border border-amber-400/40 bg-amber-500/10 p-4">
                <div className="space-y-1">
                  <p className="text-xs font-extrabold text-amber-200 uppercase">
                    3. Confirmación requerida antes de guardar en la base de
                    datos
                  </p>
                  <p className="whitespace-pre-line text-xs text-white">
                    {formatRichText(pendingSummary)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={adminSending}
                    onClick={() => void sendAdminPayload({ text: "SÍ" })}
                    className="cursor-pointer rounded-xl bg-emerald-500 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                  >
                    Confirmar y guardar (SÍ)
                  </button>
                  <button
                    type="button"
                    disabled={adminSending}
                    onClick={() => void sendAdminPayload({ text: "NO" })}
                    className="cursor-pointer rounded-xl border border-rose-400/40 bg-rose-500/20 px-4 py-2 text-xs font-bold text-rose-100 hover:bg-rose-500/30 disabled:opacity-50"
                  >
                    Cancelar (NO)
                  </button>
                </div>
              </div>
            )}

            {lastConfirmedCode && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-400/35 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-100">
                <span>
                  Cambio guardado ({lastConfirmedCode}). La próxima consulta de
                  clientes ya responde con el dato actualizado.
                </span>
                <button
                  type="button"
                  onClick={() => setTab("chat")}
                  className="cursor-pointer rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
                >
                  Probar en Chat Cliente
                </button>
              </div>
            )}

            {audioNotice && (
              <p className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                {audioNotice}
              </p>
            )}

            {/* Input texto + controles de audio */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleAdminTextSubmit();
              }}
              className="flex flex-wrap gap-2"
            >
              <input
                type="text"
                value={adminInput}
                onChange={(e) => setAdminInput(e.target.value)}
                placeholder={
                  simulateAudioMode
                    ? "Escribí lo que diría Nahuel en un audio (ej: Agregá Sombrero Gaucho a 85 mil)..."
                    : "Escribí un comando o lenguaje natural (ej: Agregá Sombrero Gaucho a $85.000)..."
                }
                className="min-w-[220px] flex-1 rounded-xl border border-white/15 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
              <button
                type="button"
                disabled={adminSending}
                onClick={() => void handleToggleRecording()}
                className={`cursor-pointer rounded-xl border px-3.5 py-2.5 text-xs font-bold transition ${
                  isRecording
                    ? "border-rose-400 bg-rose-600 text-white"
                    : "border-white/15 bg-white/5 text-slate-200 hover:bg-white/10"
                }`}
              >
                {isRecording ? "Detener audio" : "Grabar audio"}
              </button>
              <input
                ref={audioFileInputRef}
                type="file"
                accept="audio/*"
                onChange={handleAudioFileChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={adminSending}
                onClick={() => audioFileInputRef.current?.click()}
                className="cursor-pointer rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-xs font-bold text-slate-200 hover:bg-white/10"
              >
                Subir audio
              </button>
              <button
                type="submit"
                disabled={adminSending || !adminInput.trim()}
                className="cursor-pointer rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 px-5 py-2.5 text-xs font-bold text-white disabled:opacity-50"
              >
                {simulateAudioMode ? "Enviar audio" : "Enviar"}
              </button>
            </form>
          </section>

          {/* Columna derecha: Datos en vivo + Historial reversible */}
          <aside className="space-y-4 lg:col-span-4">
            <div className="space-y-3 rounded-3xl border border-white/10 bg-slate-900/70 p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">
                  Base de datos vigente
                </h3>
                <span className="text-[11px] text-cyan-300">
                  {catalog.length} ítems
                </span>
              </div>
              <p className="text-xs text-slate-300">
                Horario:{" "}
                <strong className="text-white">{settings.businessHours}</strong>
              </p>
              <div className="space-y-1.5">
                {catalog.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between rounded-xl border border-white/10 bg-slate-950/60 px-3 py-2 text-xs"
                  >
                    <span className="font-semibold text-white">{item.name}</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-cyan-300">
                        ${item.price.toLocaleString("es-AR")}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          item.available
                            ? "bg-emerald-500/20 text-emerald-200"
                            : "bg-rose-500/20 text-rose-200"
                        }`}
                      >
                        {item.available ? "OK" : "Sin stock"}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-3 rounded-3xl border border-white/10 bg-slate-900/70 p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">
                  4. Historial reversible ({history.length})
                </h3>
                {history.some((h) => !h.revertedAt) && (
                  <button
                    type="button"
                    disabled={revertingId !== null}
                    onClick={() => {
                      const latest = history.find((h) => !h.revertedAt);
                      if (latest) void handleRevertHistory(latest.code);
                    }}
                    className="cursor-pointer text-[11px] font-bold text-amber-300 hover:underline"
                  >
                    Revertir último
                  </button>
                )}
              </div>

              {history.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Cuando confirmes un cambio, aparecerá acá con su código{" "}
                  <code className="text-cyan-300">REV-001</code> para poder
                  revertirlo cuando haga falta.
                </p>
              ) : (
                <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                  {history.slice(0, 8).map((entry) => (
                    <div
                      key={entry.id}
                      className="space-y-1.5 rounded-xl border border-white/10 bg-slate-950/70 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-cyan-300">
                          {entry.code}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {entry.channel} • {entry.inputType}
                        </span>
                      </div>
                      <p className="whitespace-pre-line text-[11px] text-slate-200">
                        {formatRichText(entry.summary)}
                      </p>
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[10px] text-slate-500">
                          {new Date(entry.createdAt).toLocaleTimeString("es-AR")}
                        </span>
                        {entry.revertedAt ? (
                          <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-400">
                            Revertido
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={revertingId !== null}
                            onClick={() => void handleRevertHistory(entry.code)}
                            className="cursor-pointer rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
                          >
                            {revertingId === entry.code
                              ? "Revirtiendo..."
                              : "Revertir"}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      {tab === "chat" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <section className="space-y-4 rounded-3xl border border-white/10 bg-slate-900/70 p-5 lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-white">
                  Simulador de atención al cliente — {settings.assistantName}
                </h2>
                <p className="text-xs text-slate-400">
                  Cada consulta lee la base actualizada al instante • Depuración
                  tras {settings.autoPurgeMinutes} min.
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
              {[
                "¿De qué material son los sombreros?",
                "¿Qué modelos y precios tienen hoy?",
                "¿Hacen envíos a todo el país?",
              ].map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={sending}
                  onClick={() => void handleSendCustomer(q)}
                  className="cursor-pointer rounded-full border border-cyan-400/30 bg-cyan-500/10 px-3 py-1 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-500/20"
                >
                  {q}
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
                void handleSendCustomer(input);
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={`Consultá como cliente a ${settings.assistantName}...`}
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
            <h3 className="text-sm font-bold text-white">
              Datos que lee el bot ahora
            </h3>
            <div className="space-y-2 text-xs text-slate-300">
              <p>
                Negocio:{" "}
                <strong className="text-white">{settings.businessName}</strong>
              </p>
              <p>
                Horario:{" "}
                <strong className="text-white">{settings.businessHours}</strong>
              </p>
              <p>
                Motor IA:{" "}
                <strong className="text-cyan-300">
                  {settings.aiProvider.toUpperCase()}
                </strong>{" "}
                ({settings.tone})
              </p>
              <p>
                Escalación:{" "}
                <strong className="text-white">
                  {settings.escalationContact}
                </strong>
              </p>
            </div>
            <div className="space-y-1.5 border-t border-white/10 pt-3">
              <p className="text-[11px] font-bold text-slate-400 uppercase">
                Catálogo actual
              </p>
              {catalog.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between text-xs"
                >
                  <span className="text-slate-200">{item.name}</span>
                  <span className="font-mono text-cyan-300">
                    ${item.price.toLocaleString("es-AR")}{" "}
                    {!item.available && "(sin stock)"}
                  </span>
                </div>
              ))}
            </div>
          </aside>
        </div>
      )}

      {tab === "knowledge" && (
        <div className="space-y-6">
          {/* Catálogo editable */}
          <section className="space-y-4 rounded-3xl border border-white/10 bg-slate-900/70 p-5">
            <h2 className="text-base font-bold text-white">
              Catálogo oficial de productos y precios ({catalog.length})
            </h2>
            <form
              onSubmit={handleUpsertCatalog}
              className="grid gap-3 md:grid-cols-12"
            >
              <input
                type="text"
                required
                value={newProdName}
                onChange={(e) => setNewProdName(e.target.value)}
                placeholder="Producto (ej: Sombrero Gaucho Lana de Oveja)"
                className="rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2 text-xs text-white md:col-span-3"
              />
              <input
                type="number"
                required
                min={1}
                value={newProdPrice}
                onChange={(e) => setNewProdPrice(e.target.value)}
                placeholder="Precio ARS (ej: 85000)"
                className="rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2 text-xs text-white md:col-span-2"
              />
              <input
                type="text"
                value={newProdCategory}
                onChange={(e) => setNewProdCategory(e.target.value)}
                placeholder="Categoría"
                className="rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2 text-xs text-white md:col-span-2"
              />
              <input
                type="text"
                value={newProdDescription}
                onChange={(e) => setNewProdDescription(e.target.value)}
                placeholder="Descripción breve (opcional)"
                className="rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2 text-xs text-white md:col-span-3"
              />
              <button
                type="submit"
                className="cursor-pointer rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 px-3 py-2 text-xs font-bold text-white md:col-span-2"
              >
                Guardar ítem
              </button>
            </form>

            <div className="space-y-2">
              {catalog.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-slate-950/60 px-4 py-3 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-white">
                      {item.name}{" "}
                      <span className="font-mono text-cyan-300">
                        ${item.price.toLocaleString("es-AR")} {item.currency}
                      </span>
                    </p>
                    <p className="text-slate-400">
                      [{item.category}] {item.description}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleToggleCatalog(item.id)}
                      className={`cursor-pointer rounded-lg px-2.5 py-1 font-semibold ${
                        item.available
                          ? "bg-emerald-500/20 text-emerald-200"
                          : "bg-rose-500/20 text-rose-200"
                      }`}
                    >
                      {item.available ? "Disponible" : "Sin stock"}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteCatalog(item.id)}
                      className="cursor-pointer rounded-lg bg-slate-800 px-2.5 py-1 font-semibold text-slate-300 hover:bg-rose-500/20 hover:text-rose-200"
                    >
                      Eliminar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <form
              onSubmit={handleSaveSettings}
              className="space-y-3 rounded-3xl border border-white/10 bg-slate-900/70 p-5"
            >
              <h2 className="text-base font-bold text-white">
                Identidad, Permisos Admin y Motor IA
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
                <input
                  type="text"
                  value={settings.adminName}
                  onChange={(e) =>
                    setSettings({ ...settings, adminName: e.target.value })
                  }
                  placeholder="Nombre administrador (ej: Nahuel)"
                  className="rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2 text-xs text-white"
                />
                <select
                  value={settings.aiProvider}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      aiProvider: e.target.value as NahueSettings["aiProvider"],
                    })
                  }
                  className="rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2 text-xs text-white"
                >
                  <option value="gemini">Motor IA: Gemini</option>
                  <option value="openai">Motor IA: OpenAI</option>
                </select>
              </div>

              <input
                type="text"
                value={adminPhonesInput}
                onChange={(e) => setAdminPhonesInput(e.target.value)}
                placeholder="Números autorizados de Nahuel (separados por coma)"
                className="w-full rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2 font-mono text-xs text-white"
              />

              <input
                type="text"
                value={settings.businessHours}
                onChange={(e) =>
                  setSettings({ ...settings, businessHours: e.target.value })
                }
                placeholder="Horario del negocio"
                className="w-full rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2 text-xs text-white"
              />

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

              <div className="space-y-2 pt-2">
                <h3 className="text-xs font-bold text-slate-300 uppercase">
                  FAQs cargadas ({faqs.length})
                </h3>
                <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
                  {faqs.map((f) => (
                    <div
                      key={f.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-slate-950/60 px-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-white">{f.question}</p>
                        <p className="text-slate-300">{f.answer}</p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleToggleFaq(f.id)}
                          className={`cursor-pointer rounded-lg px-2 py-1 text-[11px] font-semibold ${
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
                          className="cursor-pointer rounded-lg bg-rose-500/20 px-2 py-1 text-[11px] font-semibold text-rose-200"
                        >
                          Eliminar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {tab === "whatsapp" && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="space-y-3 rounded-3xl border border-white/10 bg-slate-900/70 p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-white">
                  Webhook WhatsApp Cloud API
                </h2>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    whatsappConfigured
                      ? "bg-emerald-500/20 text-emerald-200"
                      : "bg-amber-500/20 text-amber-200"
                  }`}
                >
                  {whatsappConfigured ? "Configurado" : "Modo simulación local"}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-300">
                Cuando entra un mensaje de texto o nota de voz por WhatsApp, el
                webhook valida primero si pertenece a un número autorizado de{" "}
                <strong className="text-white">{settings.adminName}</strong>{" "}
                para activar el Modo Administrador con confirmación previa; si
                es un cliente, responde con la base actualizada.
              </p>
              <div className="space-y-2 rounded-2xl border border-white/10 bg-slate-950/80 p-3.5 font-mono text-xs text-cyan-300">
                <p>GET / POST /api/webhooks/whatsapp</p>
                <p>GET / POST /api/admin-chat</p>
                <p className="text-[11px] text-slate-400">
                  Variables: NAHUE_ADMIN_PHONES, GEMINI_API_KEY, OPENAI_API_KEY,
                  WHATSAPP_VERIFY_TOKEN, WHATSAPP_ACCESS_TOKEN,
                  WHATSAPP_PHONE_NUMBER_ID
                </p>
              </div>

              <div className="space-y-2 border-t border-white/10 pt-3">
                <h3 className="text-xs font-bold text-slate-300 uppercase">
                  Chats de clientes pausados ({pausedPhones.length})
                </h3>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newPausePhone}
                    onChange={(e) => setNewPausePhone(e.target.value)}
                    placeholder="Teléfono a pausar (ej: +5491155554444)"
                    className="flex-1 rounded-xl border border-white/15 bg-slate-950/70 px-3 py-2 font-mono text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void handleTogglePauseCustomer(newPausePhone, true)
                    }
                    className="cursor-pointer rounded-xl bg-amber-500/20 px-3 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/30"
                  >
                    Pausar bot
                  </button>
                </div>
                {pausedPhones.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {pausedPhones.map((phone) => (
                      <span
                        key={phone}
                        className="inline-flex items-center gap-2 rounded-full border border-amber-400/30 bg-amber-500/10 px-3 py-1 font-mono text-xs text-amber-100"
                      >
                        {phone}
                        <button
                          type="button"
                          onClick={() =>
                            void handleTogglePauseCustomer(phone, false)
                          }
                          className="cursor-pointer font-sans text-[11px] font-bold text-emerald-300 hover:underline"
                        >
                          Reactivar
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </section>

            <section className="space-y-3 rounded-3xl border border-white/10 bg-slate-900/70 p-5">
              <h2 className="text-base font-bold text-white">
                Historial de cambios y reversión ({history.length})
              </h2>
              {history.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Todavía no hay cambios registrados. Usá el Modo Admin o editá
                  el catálogo para ver la auditoría aquí.
                </p>
              ) : (
                <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                  {history.map((entry) => (
                    <div
                      key={entry.id}
                      className="rounded-xl border border-white/10 bg-slate-950/60 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                        <span>
                          <strong className="font-mono text-cyan-300">
                            {entry.code}
                          </strong>{" "}
                          • {entry.actorName} ({entry.actorPhone}) •{" "}
                          {entry.channel}/{entry.inputType}
                        </span>
                        <span>
                          {new Date(entry.createdAt).toLocaleString("es-AR")}
                        </span>
                      </div>
                      <p className="mt-1 whitespace-pre-line text-slate-100">
                        {formatRichText(entry.summary)}
                      </p>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <span className="truncate text-[10px] text-slate-500">
                          Comando: {entry.rawCommand}
                        </span>
                        {entry.revertedAt ? (
                          <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] text-slate-400">
                            Revertido por {entry.revertedBy ?? "Admin"}
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={revertingId !== null}
                            onClick={() => void handleRevertHistory(entry.code)}
                            className="cursor-pointer rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 py-1 text-[10px] font-bold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
                          >
                            Revertir cambio
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          <section className="space-y-3 rounded-3xl border border-white/10 bg-slate-900/70 p-5">
            <h2 className="text-base font-bold text-white">
              Registro de actividad reciente ({logs.length})
            </h2>
            {logs.length === 0 ? (
              <p className="text-xs text-slate-400">
                Todavía no hay mensajes registrados.
              </p>
            ) : (
              <div className="max-h-72 space-y-2 overflow-y-auto">
                {logs.map((log) => (
                  <div
                    key={log.id}
                    className="rounded-xl border border-white/10 bg-slate-950/60 p-3 text-xs"
                  >
                    <div className="flex flex-wrap justify-between gap-2 text-[10px] text-slate-400">
                      <span>
                        Rol: {log.role ?? "customer"} • Canal: {log.channel}
                        {log.inputType ? ` (${log.inputType})` : ""} • Motor:{" "}
                        {log.source}
                      </span>
                      <span>
                        {new Date(log.createdAt).toLocaleTimeString("es-AR")}
                      </span>
                    </div>
                    <p className="mt-1 font-semibold text-white">
                      Entrada: {log.userMessage}
                    </p>
                    <p className="mt-0.5 text-slate-300">
                      Respuesta: {log.replyPreview}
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
