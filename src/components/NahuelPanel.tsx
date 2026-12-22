"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AndinoLogo3D } from "@/components/AndinoLogo3D";
import {
  AuditHistorySection,
  type HistorySummaryItem,
} from "@/components/AuditHistorySection";
import { CrmRecoverySection } from "@/components/CrmRecoverySection";
import { ProductImageStudio } from "@/components/ProductImageStudio";
import type { ProductImageAssistResult } from "@/modules/ai/llm";
import type {
  ActivityLogEntry,
  CatalogItem,
  CustomerProfile,
  KnowledgeFaqItem,
  NahueSettings,
  OpenAiBillingState,
} from "@/modules/ai/store";

interface RoadmapGalleryImage {
  src: string;
  title: string;
  caption: string;
}

const STORE_ROADMAP_IMAGES: RoadmapGalleryImage[] = [
  {
    src: "/roadmap/tienda-1-catalogo.jpg",
    title: "Vidriera oficial de Andino 24/7",
    caption:
      "Catálogo visual con estética artesanal, talles, materiales (lana de oveja y pelo de conejo) y botón de compra directa.",
  },
  {
    src: "/roadmap/tienda-2-mercadopago.jpg",
    title: "Checkout integrado con Mercado Pago",
    caption:
      "Cobros automáticos con tarjetas, cuotas, transferencia con descuento y confirmación instantánea sin pasar CBU a mano.",
  },
  {
    src: "/roadmap/tienda-3-sync.jpg",
    title: "Sincronización en vivo con tu WhatsApp",
    caption:
      "Cuando Nahuel manda un audio al bot cambiando un precio o agregando un sombrero, la tienda web se actualiza sola al instante.",
  },
];

const MEMBERSHIP_ROADMAP_IMAGES: RoadmapGalleryImage[] = [
  {
    src: "/roadmap/membresia-1-club.jpg",
    title: "Club Andino — Planes de Membresía",
    caption:
      "Niveles exclusivos (Socio Clásico y Artesano VIP) con credencial digital, descuentos preferenciales y beneficios claros.",
  },
  {
    src: "/roadmap/membresia-2-panel.jpg",
    title: "Gestión total desde tu Panel Web",
    caption:
      "Control de socios activos, suscripciones recurrentes, comisiones de afiliados y activación de beneficios en un clic.",
  },
  {
    src: "/roadmap/membresia-3-drops.jpg",
    title: "Drops exclusivos y códigos de afiliados",
    caption:
      "Acceso anticipado 48 hs antes a ediciones limitadas, envíos bonificados y códigos personales para premiar recomendaciones.",
  },
];

export function NahuelPanel({
  initialSettings,
  initialBilling,
  initialCatalog,
  initialFaqs,
  initialCustomers,
  initialRecoverableIds,
  initialPausedPhones,
  initialHistory,
  initialLogs,
  openaiConfigured,
  geminiConfigured,
  storageMode,
  signedInUser,
}: {
  initialSettings: NahueSettings;
  initialBilling: OpenAiBillingState;
  initialCatalog: CatalogItem[];
  initialFaqs: KnowledgeFaqItem[];
  initialCustomers: CustomerProfile[];
  initialRecoverableIds: string[];
  initialPausedPhones: string[];
  initialHistory: HistorySummaryItem[];
  initialLogs: ActivityLogEntry[];
  openaiConfigured: boolean;
  geminiConfigured: boolean;
  storageMode: "upstash_redis" | "local_file";
  signedInUser: string;
}) {
  const [section, setSection] = useState<
    "control" | "crm" | "catalog" | "config" | "history" | "roadmap"
  >("control");
  const [settings, setSettings] = useState<NahueSettings>(initialSettings);
  const [billing, setBilling] = useState<OpenAiBillingState>(initialBilling);
  const [adminPhonesInput, setAdminPhonesInput] = useState(
    initialSettings.adminPhones.join(", "),
  );
  const [catalog, setCatalog] = useState<CatalogItem[]>(initialCatalog);
  const [faqs, setFaqs] = useState<KnowledgeFaqItem[]>(initialFaqs);
  const [customers, setCustomers] =
    useState<CustomerProfile[]>(initialCustomers);
  const [recoverableIds, setRecoverableIds] = useState<string[]>(
    initialRecoverableIds,
  );
  const [pausedPhones, setPausedPhones] =
    useState<string[]>(initialPausedPhones);
  const [history, setHistory] = useState<HistorySummaryItem[]>(initialHistory);
  const [logs, setLogs] = useState<ActivityLogEntry[]>(initialLogs);

  const [togglingBot, setTogglingBot] = useState(false);
  const [saving, setSaving] = useState(false);
  const [revertingCode, setRevertingCode] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    tone: "ok" | "warn";
    text: string;
  } | null>(null);
  const [testingOpenAi, setTestingOpenAi] = useState(false);
  const [openAiLiveStatus, setOpenAiLiveStatus] = useState<
    "unknown" | "connected" | "no_credits" | "error"
  >("unknown");
  const [loggingOut, setLoggingOut] = useState(false);

  // Ajuste rápido de saldo OpenAI
  const [showBudgetEditor, setShowBudgetEditor] = useState(false);
  const [budgetAmountInput, setBudgetAmountInput] = useState("");
  const [updatingBudget, setUpdatingBudget] = useState(false);

  // Vinculación WhatsApp por QR o código numérico (Evolution API)
  const [waQrLoading, setWaQrLoading] = useState(false);
  const [waState, setWaState] = useState<string>("unknown");
  const [waQrBase64, setWaQrBase64] = useState<string | null>(null);
  const [waPairingCode, setWaPairingCode] = useState<string | null>(null);
  const [waPairingPhone, setWaPairingPhone] = useState("");
  const [waConnectedPhone, setWaConnectedPhone] = useState<string | null>(null);
  const [waConnectedName, setWaConnectedName] = useState<string | null>(null);
  const [waQrError, setWaQrError] = useState<string | null>(null);
  const [waQrNotice, setWaQrNotice] = useState<string | null>(null);

  // Lightbox para ampliar imágenes del roadmap
  const [lightboxImage, setLightboxImage] =
    useState<RoadmapGalleryImage | null>(null);

  // Formularios rápidos y Catálogo visual interactivo
  const [newPausePhone, setNewPausePhone] = useState("");
  const [editingProdId, setEditingProdId] = useState<string | null>(null);
  const [prodName, setProdName] = useState("");
  const [prodPrice, setProdPrice] = useState("");
  const [prodCategory, setProdCategory] = useState("Sombreros");
  const [prodStock, setProdStock] = useState("5");
  const [prodSpecs, setProdSpecs] = useState("");
  const [prodDesc, setProdDesc] = useState("");
  const [prodImageUrl, setProdImageUrl] = useState("");
  const [savingProduct, setSavingProduct] = useState(false);
  const [faqQ, setFaqQ] = useState("");
  const [faqA, setFaqA] = useState("");
  const [faqKw, setFaqKw] = useState("");

  // Renueva la sesión persistente en cada apertura hasta que se pulse Cerrar sesión
  useEffect(() => {
    void fetch("/api/panel-auth").catch(() => {});
  }, []);

  // Verifica el estado inicial de WhatsApp al abrir el panel
  useEffect(() => {
    void fetch("/api/evolution-qr?mode=status")
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            state?: string;
            connectedPhone?: string | null;
            profileName?: string | null;
          } | null,
        ) => {
          if (!data?.state) return;
          setWaState(data.state);
          if (data.connectedPhone) setWaConnectedPhone(data.connectedPhone);
          if (data.profileName) setWaConnectedName(data.profileName);
        },
      )
      .catch(() => {});
  }, []);

  // Auto-detecta apenas se escanea el QR en el celular sin necesidad de tocar nada
  useEffect(() => {
    if ((!waQrBase64 && !waPairingCode) || waState === "open") return;
    const statusTimer = window.setInterval(async () => {
      try {
        const res = await fetch("/api/evolution-qr?mode=status");
        if (!res.ok) return;
        const data = (await res.json()) as {
          state?: string;
          connectedPhone?: string | null;
          profileName?: string | null;
        };
        if (data.state === "open") {
          setWaState("open");
          setWaQrBase64(null);
          setWaPairingCode(null);
          setWaQrNotice(null);
          setWaConnectedPhone(data.connectedPhone ?? null);
          setWaConnectedName(data.profileName ?? null);
          setBanner({
            tone: "ok",
            text: `¡WhatsApp vinculado${data.connectedPhone ? ` (${data.connectedPhone})` : ""} y respondiendo en vivo!`,
          });
        }
      } catch {
        // Silencioso en polling
      }
    }, 4000);

    // Renueva el QR automáticamente cada 25 s para que nunca expire antes de escanearlo
    const refreshTimer = waQrBase64
      ? window.setInterval(async () => {
          try {
            const res = await fetch("/api/evolution-qr");
            if (!res.ok) return;
            const data = (await res.json()) as {
              state?: string;
              qrBase64?: string | null;
              connectedPhone?: string | null;
              profileName?: string | null;
            };
            if (data.state === "open") {
              setWaState("open");
              setWaQrBase64(null);
              setWaPairingCode(null);
              setWaQrNotice(null);
              setWaConnectedPhone(data.connectedPhone ?? null);
              setWaConnectedName(data.profileName ?? null);
              setBanner({
                tone: "ok",
                text: `¡WhatsApp vinculado${data.connectedPhone ? ` (${data.connectedPhone})` : ""} y respondiendo en vivo!`,
              });
            } else if (data.qrBase64) {
              setWaQrBase64(data.qrBase64);
            }
          } catch {
            // Silencioso en auto-renovación
          }
        }, 25000)
      : null;

    return () => {
      window.clearInterval(statusTimer);
      if (refreshTimer !== null) window.clearInterval(refreshTimer);
    };
  }, [waQrBase64, waPairingCode, waState]);

  const remainingUsd = Math.max(0, billing.budgetUsd - billing.spentUsd);
  const budgetPct =
    billing.budgetUsd > 0
      ? Math.max(0, Math.min(100, (remainingUsd / billing.budgetUsd) * 100))
      : 0;

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/panel-auth", { method: "DELETE" });
      window.location.reload();
    } finally {
      setLoggingOut(false);
    }
  }

  async function refreshState() {
    const res = await fetch("/api/knowledge");
    if (!res.ok) return;
    const data = (await res.json()) as {
      settings: NahueSettings;
      billing?: OpenAiBillingState;
      catalog: CatalogItem[];
      faqs: KnowledgeFaqItem[];
      customers?: CustomerProfile[];
      recoverableIds?: string[];
      pausedPhones: string[];
      history: HistorySummaryItem[];
      logs?: ActivityLogEntry[];
    };
    setSettings(data.settings);
    if (data.billing) setBilling(data.billing);
    setAdminPhonesInput(data.settings.adminPhones.join(", "));
    setCatalog(data.catalog);
    setFaqs(data.faqs);
    if (data.customers) setCustomers(data.customers);
    if (data.recoverableIds) setRecoverableIds(data.recoverableIds);
    setPausedPhones(data.pausedPhones);
    setHistory(data.history);
    if (data.logs) setLogs(data.logs);
  }

  // Cambio optimista (respuesta visual inmediata en 0ms)
  async function handleToggleBot() {
    if (togglingBot) return;
    const previous = settings.botEnabled;
    const nextEnabled = !previous;
    setSettings((prev) => ({ ...prev, botEnabled: nextEnabled }));
    setTogglingBot(true);
    setBanner(null);
    try {
      const res = await fetch("/api/knowledge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "set_bot_enabled",
          botEnabled: nextEnabled,
        }),
      });
      if (res.ok) {
        setBanner({
          tone: nextEnabled ? "ok" : "warn",
          text: nextEnabled
            ? "Bot PRENDIDO: Andino ya responde automáticamente en WhatsApp."
            : "Bot APAGADO: las respuestas automáticas a clientes están pausadas.",
        });
        void refreshState();
      } else {
        setSettings((prev) => ({ ...prev, botEnabled: previous }));
        setBanner({
          tone: "warn",
          text: "No se pudo actualizar el estado. Intentá nuevamente.",
        });
      }
    } catch {
      setSettings((prev) => ({ ...prev, botEnabled: previous }));
      setBanner({ tone: "warn", text: "Error de red al cambiar el estado." });
    } finally {
      setTogglingBot(false);
    }
  }

  async function handleLoadWhatsappQr(
    attempt = 1,
    opts?: { reset?: boolean; usePairingPhone?: boolean; silent?: boolean },
  ) {
    if (!opts?.silent) {
      setWaQrLoading(true);
    }
    setWaQrError(null);
    if (attempt === 1 && !opts?.silent) {
      setWaQrNotice(
        opts?.reset
          ? "Reiniciando sesión de WhatsApp para generar un QR limpio desde cero..."
          : "Conectando con el servidor de WhatsApp (si estaba en reposo en Render Free, puede demorar 30–50 s la primera vez)...",
      );
    }
    try {
      const qs = new URLSearchParams();
      if (opts?.reset) qs.set("reset", "1");
      if (opts?.usePairingPhone && waPairingPhone.trim()) {
        qs.set("number", waPairingPhone.trim());
      }
      const query = qs.toString() ? `?${qs.toString()}` : "";
      const res = await fetch(`/api/evolution-qr${query}`);
      const data = (await res.json().catch(() => ({}))) as {
        configured?: boolean;
        state?: string;
        qrBase64?: string | null;
        pairingCode?: string | null;
        connectedPhone?: string | null;
        profileName?: string | null;
        notice?: string;
        error?: string;
      };
      if (!res.ok) {
        setWaQrNotice(null);
        setWaQrError(
          data.error ?? "No se pudo consultar el QR de WhatsApp. Reintentá en unos segundos.",
        );
        setWaQrLoading(false);
        return;
      }

      // Si Render Free se está despertando, reintenta automáticamente sin que el usuario toque nada
      if (data.state === "waking_up" && attempt < 6) {
        setWaState("waking_up");
        setWaQrNotice(
          `${data.notice ?? "Despertando servidor gratuito de WhatsApp..."} (intento ${attempt}/6)`,
        );
        window.setTimeout(() => {
          void handleLoadWhatsappQr(attempt + 1, {
            usePairingPhone: opts?.usePairingPhone,
          });
        }, 4500);
        return;
      }

      setWaState(data.state ?? "unknown");
      setWaQrBase64(data.qrBase64 ?? null);
      setWaPairingCode(data.pairingCode ?? null);
      setWaConnectedPhone(data.connectedPhone ?? null);
      setWaConnectedName(data.profileName ?? null);
      setWaQrNotice(data.notice ?? null);
      if (data.state === "open") {
        setBanner({
          tone: "ok",
          text: `¡WhatsApp vinculado${data.connectedPhone ? ` (${data.connectedPhone})` : ""} y listo para responder!`,
        });
      }
      setWaQrLoading(false);
    } catch {
      setWaQrNotice(null);
      setWaQrError("Error de red al consultar Evolution API.");
      setWaQrLoading(false);
    }
  }

  async function handleLogoutWhatsapp() {
    setWaQrLoading(true);
    setWaQrError(null);
    try {
      const res = await fetch("/api/evolution-qr", { method: "DELETE" });
      if (res.ok) {
        setWaState("close");
        setWaQrBase64(null);
        setWaPairingCode(null);
        setWaConnectedPhone(null);
        setWaConnectedName(null);
        setWaQrNotice("Cuenta desvinculada. Ya podés generar un nuevo QR para vincular otra cuenta.");
      } else {
        setWaQrError("No se pudo desvincular la cuenta actual.");
      }
    } catch {
      setWaQrError("Error de red al desvincular.");
    } finally {
      setWaQrLoading(false);
    }
  }

  async function handleTestOpenAi() {
    setTestingOpenAi(true);
    setBanner(null);
    try {
      const res = await fetch("/api/health?checkOpenAi=1");
      if (res.ok) {
        const data = (await res.json()) as {
          billing?: OpenAiBillingState;
          openAiCheck?: {
            ok: boolean;
            status: "connected" | "no_credits" | "no_key" | "invalid_key" | "error";
            detail: string;
          };
        };
        if (data.billing) setBilling(data.billing);
        if (data.openAiCheck) {
          setOpenAiLiveStatus(
            data.openAiCheck.ok
              ? "connected"
              : data.openAiCheck.status === "no_credits"
                ? "no_credits"
                : "error",
          );
          setBanner({
            tone: data.openAiCheck.ok ? "ok" : "warn",
            text: data.openAiCheck.detail,
          });
        }
      }
    } finally {
      setTestingOpenAi(false);
    }
  }

  async function handleUpdateBudget(
    mode: "add_topup" | "set_remaining",
    amount: number,
  ) {
    if (!Number.isFinite(amount) || amount < 0 || updatingBudget) return;
    setUpdatingBudget(true);
    setBanner(null);
    try {
      const res = await fetch("/api/knowledge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_openai_budget",
          budgetMode: mode,
          amountUsd: amount,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { billing?: OpenAiBillingState };
        if (data.billing) setBilling(data.billing);
        setBudgetAmountInput("");
        setShowBudgetEditor(false);
        setBanner({
          tone: "ok",
          text:
            mode === "add_topup"
              ? `Se sumaron USD ${amount.toFixed(2)} al saldo estimado de OpenAI.`
              : `Saldo restante sincronizado en USD ${amount.toFixed(2)}.`,
        });
      }
    } finally {
      setUpdatingBudget(false);
    }
  }

  async function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setBanner(null);
    try {
      const parsedPhones = adminPhonesInput
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await fetch("/api/knowledge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_settings",
          settings: {
            ...settings,
            adminPhones:
              parsedPhones.length > 0 ? parsedPhones : settings.adminPhones,
          },
        }),
      });
      if (res.ok) {
        setBanner({
          tone: "ok",
          text: "Configuración guardada en la nube y registrada en el historial.",
        });
        void refreshState();
      }
    } finally {
      setSaving(false);
    }
  }

  async function handlePausePhone(phone: string, paused: boolean) {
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
    setBanner({
      tone: "ok",
      text: paused
        ? `Bot pausado únicamente para ${clean}.`
        : `Bot reactivado para ${clean}.`,
    });
    void refreshState();
  }

  function resetProductForm() {
    setEditingProdId(null);
    setProdName("");
    setProdPrice("");
    setProdCategory("Sombreros");
    setProdStock("5");
    setProdSpecs("");
    setProdDesc("");
    setProdImageUrl("");
  }

  function handleEditCatalogItem(item: CatalogItem) {
    setEditingProdId(item.id);
    setProdName(item.name);
    setProdPrice(String(item.price));
    setProdCategory(item.category || "Sombreros");
    setProdStock(
      String(
        typeof item.stockQuantity === "number"
          ? item.stockQuantity
          : item.available
            ? 1
            : 0,
      ),
    );
    setProdSpecs(item.specs ?? "");
    setProdDesc(item.description ?? "");
    setProdImageUrl(item.imageUrl ?? "");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleApplyAiImageSuggestion(suggestion: ProductImageAssistResult) {
    if (!prodName.trim()) {
      setProdName(suggestion.suggestedName);
    }
    if (!prodSpecs.trim()) {
      setProdSpecs(suggestion.suggestedSpecs);
    }
    setBanner({
      tone: "ok",
      text: `IA aplicó estilo visual, marca de agua y texto sugerido (${suggestion.source === "openai" ? "OpenAI Vision" : "Estudio Andino"}).`,
    });
  }

  async function handleAddCatalog(e: React.FormEvent) {
    e.preventDefault();
    const price = Number(prodPrice);
    const parsedStock = Math.max(0, Math.round(Number(prodStock) || 0));
    if (!prodName.trim() || !Number.isFinite(price) || price <= 0 || savingProduct)
      return;
    setSavingProduct(true);
    try {
      const res = await fetch("/api/knowledge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "upsert_catalog",
          catalogItem: {
            id: editingProdId ?? undefined,
            name: prodName.trim(),
            price,
            category: prodCategory.trim() || "Sombreros",
            specs: prodSpecs.trim(),
            description: prodDesc.trim(),
            imageUrl: prodImageUrl || undefined,
            stockQuantity: parsedStock,
            available: parsedStock > 0,
          },
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (res.ok) {
        const wasEdit = Boolean(editingProdId);
        resetProductForm();
        setBanner({
          tone: "ok",
          text: wasEdit
            ? "Modelo actualizado en el catálogo visual y registrado en trazabilidad."
            : "Modelo guardado en el catálogo visual oficial.",
        });
        void refreshState();
      } else {
        setBanner({
          tone: "warn",
          text: data.error ?? "No se pudo guardar el producto.",
        });
      }
    } finally {
      setSavingProduct(false);
    }
  }

  async function handleAdjustStock(id: string, delta: number) {
    setCatalog((prev) =>
      prev.map((c) => {
        if (c.id !== id) return c;
        const base =
          typeof c.stockQuantity === "number"
            ? c.stockQuantity
            : c.available
              ? 1
              : 0;
        const nextQty = Math.max(0, base + delta);
        return { ...c, stockQuantity: nextQty, available: nextQty > 0 };
      }),
    );
    await fetch("/api/knowledge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "adjust_catalog_stock",
        catalogId: id,
        delta,
      }),
    });
    void refreshState();
  }

  async function handleToggleCatalog(id: string) {
    setCatalog((prev) =>
      prev.map((c) => (c.id === id ? { ...c, available: !c.available } : c)),
    );
    await fetch("/api/knowledge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "toggle_catalog", catalogId: id }),
    });
    void refreshState();
  }

  async function handleDeleteCatalog(id: string) {
    setCatalog((prev) => prev.filter((c) => c.id !== id));
    await fetch("/api/knowledge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete_catalog", catalogId: id }),
    });
    void refreshState();
  }

  async function handleAddFaq(e: React.FormEvent) {
    e.preventDefault();
    if (faqQ.trim().length < 3 || faqA.trim().length < 3) return;
    const res = await fetch("/api/knowledge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "add_faq",
        faq: {
          question: faqQ.trim(),
          answer: faqA.trim(),
          keywords: faqKw
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
        },
      }),
    });
    if (res.ok) {
      setFaqQ("");
      setFaqA("");
      setFaqKw("");
      setBanner({ tone: "ok", text: "Respuesta frecuente agregada." });
      void refreshState();
    }
  }

  async function handleToggleFaq(id: string) {
    setFaqs((prev) =>
      prev.map((f) => (f.id === id ? { ...f, active: !f.active } : f)),
    );
    await fetch("/api/knowledge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "toggle_faq", faqId: id }),
    });
    void refreshState();
  }

  async function handleDeleteFaq(id: string) {
    setFaqs((prev) => prev.filter((f) => f.id !== id));
    await fetch("/api/knowledge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete_faq", faqId: id }),
    });
    void refreshState();
  }

  async function handleRevert(code: string) {
    setRevertingCode(code);
    setBanner(null);
    try {
      const res = await fetch("/api/knowledge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "revert_change", changeId: code }),
      });
      const data = (await res.json()) as { message?: string };
      if (data.message) {
        setBanner({ tone: "ok", text: data.message });
      }
      await refreshState();
    } finally {
      setRevertingCode(null);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-5 sm:py-8">
      {/* Cabecera de marca Andino */}
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[#F08A60]/30 bg-[#133442]/95 px-5 py-4 shadow-[0_16px_48px_rgba(0,0,0,0.35)] backdrop-blur-xl sm:px-6">
        <div className="flex items-center gap-4">
          <AndinoLogo3D size="md" priority />
          <div className="space-y-1">
            <h1 className="text-xl font-black tracking-tight text-[#FAF4EE] sm:text-2xl">
              {settings.businessName} — Panel de Control
            </h1>
            <p className="text-xs text-[#A9C0C9] sm:text-sm">
              {settings.adminName} ({signedInUser}) • WhatsApp{" "}
              <span className="font-mono text-[#F5A07C]">
                {settings.escalationContact}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
              storageMode === "upstash_redis"
                ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                : "border-white/15 bg-white/5 text-[#C7D6DC]"
            }`}
          >
            {storageMode === "upstash_redis" ? "Nube 24/7" : "Local"}
          </span>
          <Link
            href="/"
            className="rounded-full border border-[#F08A60]/35 bg-[#F08A60]/10 px-3 py-1 text-[11px] font-bold text-[#F5A07C] transition hover:bg-[#F08A60]/20"
          >
            Simulador →
          </Link>
          <button
            type="button"
            disabled={loggingOut}
            onClick={() => void handleLogout()}
            className="cursor-pointer rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[11px] font-semibold text-[#D7E2E6] transition hover:border-rose-400/40 hover:bg-rose-500/15 hover:text-rose-200 disabled:opacity-50"
          >
            {loggingOut ? "Saliendo..." : "Cerrar sesión"}
          </button>
        </div>
      </header>

      {/* Fila Hero: Interruptor ON/OFF + Tarjeta de Saldo OpenAI */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Interruptor Maestro ON / OFF */}
        <section
          className={`flex flex-col justify-between gap-4 rounded-3xl border p-5 transition sm:p-6 lg:col-span-7 ${
            settings.botEnabled
              ? "border-emerald-400/35 bg-gradient-to-br from-[#133442] via-[#123A3E] to-[#0E2E30]"
              : "border-rose-400/35 bg-gradient-to-br from-[#133442] via-[#2B2432] to-[#2A1B24]"
          }`}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <span
                  className={`h-3 w-3 rounded-full ${
                    settings.botEnabled
                      ? "bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.9)]"
                      : "bg-rose-400 shadow-[0_0_12px_rgba(251,113,133,0.9)]"
                  }`}
                />
                <span className="text-[11px] font-bold tracking-wider text-[#B5C9D1] uppercase">
                  Asistente WhatsApp
                </span>
              </div>
              <h2 className="text-2xl font-black tracking-tight text-[#FAF4EE]">
                {settings.botEnabled ? "BOT PRENDIDO" : "BOT APAGADO"}
              </h2>
              <p className="text-xs leading-relaxed text-[#C7D6DC]">
                {settings.botEnabled
                  ? "Respondiendo automáticamente consultas de clientes. Podés apagarlo en 1 toque cuando quieras atender personalmente."
                  : "Respuestas automáticas detenidas para clientes. Seguís pudiendo cargar precios o prenderlo por WhatsApp desde tu número."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              disabled={togglingBot}
              onClick={() => void handleToggleBot()}
              className={`cursor-pointer rounded-2xl px-6 py-3 text-sm font-black shadow-lg transition active:scale-[0.98] disabled:opacity-60 ${
                settings.botEnabled
                  ? "bg-rose-500 text-white hover:bg-rose-400"
                  : "bg-emerald-400 text-[#0B1F28] hover:bg-emerald-300"
              }`}
            >
              {settings.botEnabled ? "Apagar Bot" : "Prender Bot"}
            </button>
            <span className="text-[11px] text-[#94ADB7]">
              Cambios aplicados en tiempo real
            </span>
          </div>
        </section>

        {/* Tarjeta de Saldo y Consumo OpenAI */}
        <section className="flex flex-col justify-between gap-3 rounded-3xl border border-[#F08A60]/30 bg-[#133442]/95 p-5 sm:p-6 lg:col-span-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold tracking-wider text-[#F5A07C] uppercase">
                Saldo OpenAI estimado
              </p>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="font-mono text-3xl font-black text-[#FAF4EE]">
                  USD {remainingUsd.toFixed(2)}
                </span>
                <span className="text-[11px] text-[#94ADB7]">
                  de ${billing.budgetUsd.toFixed(2)}
                </span>
              </div>
            </div>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                openAiLiveStatus === "connected"
                  ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                  : openAiLiveStatus === "no_credits"
                    ? "border-rose-400/40 bg-rose-500/15 text-rose-200"
                    : openaiConfigured
                      ? "border-[#F08A60]/40 bg-[#F08A60]/15 text-[#F5A07C]"
                      : "border-slate-500/40 bg-slate-800 text-slate-300"
              }`}
            >
              {openAiLiveStatus === "connected"
                ? "● Activo"
                : openAiLiveStatus === "no_credits"
                  ? "Sin saldo"
                  : openaiConfigured
                    ? "Conectado"
                    : "Sin clave"}
            </span>
          </div>

          {/* Barra de progreso de saldo */}
          <div className="space-y-1.5">
            <div className="h-2 w-full overflow-hidden rounded-full bg-[#0B1F28]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#D96F46] to-[#F08A60] transition-all duration-300"
                style={{ width: `${budgetPct}%` }}
              />
            </div>
            <div className="flex justify-between text-[11px] text-[#A9C0C9]">
              <span>
                Consumido:{" "}
                <strong className="font-mono text-[#FAF4EE]">
                  ${billing.spentUsd.toFixed(4)}
                </strong>
              </span>
              <span>
                {billing.aiRequests} chats • {billing.audioTranscriptions} audios
              </span>
            </div>
          </div>

          {showBudgetEditor ? (
            <div className="space-y-2 rounded-2xl border border-white/10 bg-[#0B1F28]/80 p-3">
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={updatingBudget}
                  onClick={() => void handleUpdateBudget("add_topup", 5)}
                  className="cursor-pointer rounded-lg bg-[#F08A60]/20 px-2.5 py-1 text-[11px] font-bold text-[#F5A07C] hover:bg-[#F08A60]/30"
                >
                  + USD 5
                </button>
                <button
                  type="button"
                  disabled={updatingBudget}
                  onClick={() => void handleUpdateBudget("add_topup", 10)}
                  className="cursor-pointer rounded-lg bg-[#F08A60]/20 px-2.5 py-1 text-[11px] font-bold text-[#F5A07C] hover:bg-[#F08A60]/30"
                >
                  + USD 10
                </button>
                <button
                  type="button"
                  onClick={() => setShowBudgetEditor(false)}
                  className="ml-auto cursor-pointer text-[11px] text-[#94ADB7] hover:text-white"
                >
                  Cerrar
                </button>
              </div>
              <div className="flex gap-1.5">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={budgetAmountInput}
                  onChange={(e) => setBudgetAmountInput(e.target.value)}
                  placeholder="Saldo exacto (ej: 4.85)"
                  className="min-w-0 flex-1 rounded-lg border border-white/15 bg-[#133442] px-2.5 py-1.5 text-xs text-white focus:border-[#F08A60] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={updatingBudget || !budgetAmountInput}
                  onClick={() =>
                    void handleUpdateBudget(
                      "set_remaining",
                      Number(budgetAmountInput),
                    )
                  }
                  className="cursor-pointer rounded-lg bg-[#F08A60] px-3 py-1.5 text-[11px] font-extrabold text-[#0B1F28] disabled:opacity-50"
                >
                  Fijar
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                disabled={testingOpenAi}
                onClick={() => void handleTestOpenAi()}
                className="cursor-pointer rounded-xl bg-[#F08A60] px-3 py-1.5 text-[11px] font-extrabold text-[#0B1F28] transition hover:bg-[#F5A07C] disabled:opacity-50"
              >
                {testingOpenAi ? "Verificando..." : "Verificar en vivo"}
              </button>
              <button
                type="button"
                onClick={() => setShowBudgetEditor(true)}
                className="cursor-pointer rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-semibold text-[#FAF4EE] transition hover:bg-white/10"
              >
                + Recarga / Ajustar
              </button>
              <a
                href="https://platform.openai.com/settings/organization/billing/overview"
                target="_blank"
                rel="noreferrer"
                className="ml-auto inline-flex items-center rounded-xl border border-[#F08A60]/30 px-2.5 py-1.5 text-[11px] font-semibold text-[#F5A07C] transition hover:bg-[#F08A60]/10"
              >
                OpenAI Billing ↗
              </a>
            </div>
          )}
        </section>
      </div>

      {banner && (
        <div
          className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs ${
            banner.tone === "ok"
              ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-100"
              : "border-[#F08A60]/45 bg-[#F08A60]/15 text-[#FAF4EE]"
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="cursor-pointer font-bold hover:underline"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Navegación fluida por pestañas */}
      <nav className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        {(
          [
            { id: "control", label: "Resumen y QR", badge: null },
            {
              id: "crm",
              label: `Clientes CRM (${customers.length})`,
              badge: recoverableIds.length > 0 ? recoverableIds.length : null,
            },
            {
              id: "catalog",
              label: `Catálogo visual (${catalog.length})`,
              badge: null,
            },
            { id: "config", label: "Configuración", badge: null },
            {
              id: "history",
              label: `Trazabilidad (${history.length + logs.length})`,
              badge: null,
            },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSection(item.id)}
            className={`relative flex cursor-pointer items-center justify-center gap-1.5 rounded-2xl border px-3 py-2.5 text-xs font-bold transition duration-200 active:scale-[0.98] ${
              section === item.id
                ? "border-[#F08A60] bg-[#F08A60] text-[#0B1F28] shadow-[0_6px_20px_rgba(240,138,96,0.28)]"
                : "border-white/10 bg-[#133442]/80 text-[#C7D6DC] hover:-translate-y-0.5 hover:border-[#F08A60]/45 hover:text-[#FAF4EE]"
            }`}
          >
            <span className="truncate">{item.label}</span>
            {item.badge !== null && (
              <span className="rounded-full bg-purple-500 px-1.5 py-0.5 text-[10px] font-black text-white">
                {item.badge}
              </span>
            )}
          </button>
        ))}

        {/* Pestaña destacada y animada de Posibles Mejoras */}
        <button
          type="button"
          onClick={() => setSection("roadmap")}
          className={`cta-mejoras-animated flex cursor-pointer items-center justify-center gap-2 rounded-2xl border px-3 py-2.5 text-xs font-black transition duration-200 hover:scale-[1.02] active:scale-[0.98] ${
            section === "roadmap"
              ? "border-[#FAF4EE] bg-gradient-to-r from-[#F08A60] via-[#F5A07C] to-[#B784FF] text-[#0B1F28]"
              : "border-[#F08A60]/80 bg-gradient-to-r from-[#F08A60] via-[#E87A56] to-[#9B5DE5] text-white"
          }`}
        >
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-90" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-white" />
          </span>
          <span>Posibles mejoras</span>
          <span className="cta-arrow-animated">→</span>
        </button>
      </nav>

      {/* Contenedor animado para transiciones fluidas entre secciones */}
      <div key={section} className="panel-tab-enter">
      {/* Sección 1: Resumen rápido, QR y pausa por cliente */}
      {section === "control" && (
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-4">
            <button
              type="button"
              onClick={() => setSection("crm")}
              className="panel-card-interactive cursor-pointer rounded-2xl border border-white/10 bg-[#133442]/85 p-4 text-left"
            >
              <p className="text-[11px] text-[#94ADB7]">Clientes CRM</p>
              <p className="mt-1 text-2xl font-black text-[#FAF4EE]">
                {customers.length}
              </p>
              <p className="text-[11px] text-purple-300">
                {recoverableIds.length > 0
                  ? `${recoverableIds.length} listos para recuperar`
                  : "Trazabilidad activa"}
              </p>
            </button>
            <button
              type="button"
              onClick={() => setSection("catalog")}
              className="panel-card-interactive cursor-pointer rounded-2xl border border-white/10 bg-[#133442]/85 p-4 text-left"
            >
              <p className="text-[11px] text-[#94ADB7]">Catálogo visual</p>
              <p className="mt-1 text-2xl font-black text-[#FAF4EE]">
                {catalog.length}
              </p>
              <p className="text-[11px] text-emerald-300">
                {catalog.filter((c) => c.available).length} disponibles
              </p>
            </button>
            <div className="panel-card-interactive rounded-2xl border border-white/10 bg-[#133442]/85 p-4">
              <p className="text-[11px] text-[#94ADB7]">Chats pausados</p>
              <p className="mt-1 text-2xl font-black text-[#FAF4EE]">
                {pausedPhones.length}
              </p>
              <p className="text-[11px] text-[#F5A07C]">atención manual</p>
            </div>
            <div className="panel-card-interactive rounded-2xl border border-white/10 bg-[#133442]/85 p-4">
              <p className="text-[11px] text-[#94ADB7]">Tokens usados</p>
              <p className="mt-1 font-mono text-2xl font-black text-[#F08A60]">
                {(
                  billing.promptTokens + billing.completionTokens
                ).toLocaleString("es-AR")}
              </p>
              <p className="text-[11px] text-[#94ADB7]">
                Motor: {settings.aiProvider.toUpperCase()}
                {!(openaiConfigured || geminiConfigured) && " (sin clave)"}
              </p>
            </div>
          </div>

          {/* Tarjeta de Conexión WhatsApp por QR (cualquier WhatsApp / WhatsApp Business) */}
          <section className="space-y-3 rounded-3xl border border-[#F08A60]/30 bg-[#133442]/90 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#FAF4EE]">
                  Conexión WhatsApp / WhatsApp Business por QR
                </h3>
                <p className="text-xs text-[#A9C0C9]">
                  Vinculá <strong className="text-[#FAF4EE]">cualquier cuenta</strong>{" "}
                  de WhatsApp o WhatsApp Business desde{" "}
                  <strong className="text-[#FAF4EE]">
                    Dispositivos vinculados
                  </strong>{" "}
                  (ideal para testear con tu cuenta antes de entregar).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {waState === "open" && (
                  <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 text-[11px] font-bold text-emerald-200">
                    ● Conectado
                    {waConnectedPhone ? `: ${waConnectedPhone}` : ""}
                    {waConnectedName ? ` (${waConnectedName})` : ""}
                  </span>
                )}
                {waState === "open" ? (
                  <button
                    type="button"
                    disabled={waQrLoading}
                    onClick={() => void handleLogoutWhatsapp()}
                    className="cursor-pointer rounded-xl border border-rose-400/40 bg-rose-500/15 px-3.5 py-2 text-xs font-bold text-rose-200 transition hover:bg-rose-500/25 disabled:opacity-50"
                  >
                    Desvincular cuenta
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={waQrLoading}
                    onClick={() => void handleLoadWhatsappQr(1, { reset: true })}
                    className="cursor-pointer rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-bold text-[#FAF4EE] transition hover:bg-white/10 disabled:opacity-50"
                  >
                    Reiniciar QR desde cero
                  </button>
                )}
                <button
                  type="button"
                  disabled={waQrLoading}
                  onClick={() => void handleLoadWhatsappQr()}
                  className="cursor-pointer rounded-xl bg-[#F08A60] px-4 py-2 text-xs font-extrabold text-[#0B1F28] transition hover:bg-[#F5A07C] disabled:opacity-50"
                >
                  {waQrLoading
                    ? "Generando QR..."
                    : waState === "open"
                      ? "Verificar estado"
                      : "Mostrar / Actualizar QR"}
                </button>
              </div>
            </div>

            {waState !== "open" && (
              <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-[#0B1F28]/60 p-3 text-xs">
                <span className="text-[#A9C0C9]">
                  Alternativa sin cámara (código de 8 dígitos):
                </span>
                <input
                  type="text"
                  value={waPairingPhone}
                  onChange={(e) => setWaPairingPhone(e.target.value)}
                  placeholder="Número Business a vincular (ej: 54911...)"
                  className="min-w-52 flex-1 rounded-xl border border-white/15 bg-[#133442] px-3 py-1.5 font-mono text-xs text-[#FAF4EE]"
                />
                <button
                  type="button"
                  disabled={waQrLoading || !waPairingPhone.trim()}
                  onClick={() =>
                    void handleLoadWhatsappQr(1, { usePairingPhone: true })
                  }
                  className="cursor-pointer rounded-xl border border-[#F08A60]/40 bg-[#F08A60]/15 px-3 py-1.5 text-xs font-bold text-[#F5A07C] transition hover:bg-[#F08A60]/25 disabled:opacity-45"
                >
                  Pedir código de 8 dígitos
                </button>
              </div>
            )}

            {waQrNotice && !waQrError && (
              <p className="rounded-xl border border-[#F08A60]/35 bg-[#F08A60]/10 px-3 py-2 text-xs text-[#FAF4EE]">
                {waQrNotice}
              </p>
            )}

            {waQrError && (
              <p className="rounded-xl border border-rose-400/35 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
                {waQrError}
              </p>
            )}

            {waPairingCode && waState !== "open" && (
              <div className="rounded-2xl border border-emerald-400/35 bg-emerald-500/10 p-4 text-center">
                <p className="text-xs text-emerald-200">
                  Ingresá este código en tu celular →{" "}
                  <strong>
                    Dispositivos vinculados → Vincular con el número de teléfono
                  </strong>
                  :
                </p>
                <p className="mt-2 font-mono text-2xl font-black tracking-[0.25em] text-[#FAF4EE]">
                  {waPairingCode}
                </p>
              </div>
            )}

            {waQrBase64 && waState !== "open" && (
              <div className="flex flex-col items-center gap-3 rounded-2xl border border-white/10 bg-[#0B1F28]/85 p-5 text-center sm:flex-row sm:text-left">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={waQrBase64}
                  alt="Código QR para vincular WhatsApp Business"
                  className="h-52 w-52 rounded-2xl border-4 border-white bg-white p-1"
                />
                <div className="space-y-2 text-xs text-[#C7D6DC]">
                  <p className="text-sm font-extrabold text-[#FAF4EE]">
                    Escaneá este QR con la cuenta WhatsApp / Business que quieras probar
                  </p>
                  <p>
                    1. Abrí <strong>WhatsApp</strong> o{" "}
                    <strong>WhatsApp Business</strong> en tu celular (cualquier
                    número, no hace falta que sea el de {settings.businessName}).
                  </p>
                  <p>
                    2. Tocá <strong>Menú (⋮ / Configuración) → Dispositivos vinculados → Vincular dispositivo</strong>.
                  </p>
                  <p>
                    3. Apuntá al QR: se renueva automáticamente cada 25 s para no
                    expirar y apenas escanees detecta la conexión. Si te da error
                    al escanear, tocá <strong>Reiniciar QR desde cero</strong>.
                  </p>
                </div>
              </div>
            )}
          </section>

          <section className="space-y-3 rounded-3xl border border-white/10 bg-[#133442]/85 p-5">
            <div>
              <h3 className="text-sm font-bold text-[#FAF4EE]">
                Pausar bot solo para un cliente puntual
              </h3>
              <p className="text-xs text-[#A9C0C9]">
                Si querés conversar personalmente con un cliente sin apagar el
                bot para el resto, ingresá su número acá.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={newPausePhone}
                onChange={(e) => setNewPausePhone(e.target.value)}
                placeholder="Ej: +5493881234567"
                className="min-w-[200px] flex-1 rounded-xl border border-white/15 bg-[#0B1F28]/85 px-3 py-2 font-mono text-xs text-[#FAF4EE] focus:border-[#F08A60] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void handlePausePhone(newPausePhone, true)}
                className="cursor-pointer rounded-xl bg-[#F08A60]/20 px-4 py-2 text-xs font-bold text-[#F5A07C] transition hover:bg-[#F08A60]/30"
              >
                Pausar cliente
              </button>
            </div>
            {pausedPhones.length === 0 ? (
              <p className="text-xs text-[#94ADB7]">
                No hay clientes pausados individualmente.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {pausedPhones.map((phone) => (
                  <span
                    key={phone}
                    className="inline-flex items-center gap-2 rounded-full border border-[#F08A60]/35 bg-[#F08A60]/10 px-3 py-1 font-mono text-xs text-[#FAF4EE]"
                  >
                    {phone}
                    <button
                      type="button"
                      onClick={() => void handlePausePhone(phone, false)}
                      className="cursor-pointer font-sans text-[11px] font-bold text-emerald-300 hover:underline"
                    >
                      Reactivar
                    </button>
                  </span>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Sección CRM y Recuperador automático de ventas */}
      {section === "crm" && (
        <CrmRecoverySection
          customers={customers}
          recoverableIds={recoverableIds}
          settings={settings}
          onRefresh={refreshState}
          onBanner={setBanner}
          onOpenRecoveryConfig={() => setSection("config")}
        />
      )}

      {/* Sección 2: Configuración de Andino y Recuperador */}
      {section === "config" && (
        <form
          onSubmit={handleSaveConfig}
          className="space-y-4 rounded-3xl border border-white/10 bg-[#133442]/85 p-5"
        >
          <h3 className="text-base font-bold text-[#FAF4EE]">
            Configuración del Asistente de {settings.businessName}
          </h3>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs text-[#C7D6DC]">
              <span>Nombre del negocio</span>
              <input
                type="text"
                value={settings.businessName}
                onChange={(e) =>
                  setSettings({ ...settings, businessName: e.target.value })
                }
                className="w-full rounded-xl border border-white/15 bg-[#0B1F28]/85 px-3 py-2 text-xs text-[#FAF4EE] focus:border-[#F08A60] focus:outline-none"
              />
            </label>
            <label className="space-y-1 text-xs text-[#C7D6DC]">
              <span>Nombre del asistente</span>
              <input
                type="text"
                value={settings.assistantName}
                onChange={(e) =>
                  setSettings({ ...settings, assistantName: e.target.value })
                }
                className="w-full rounded-xl border border-white/15 bg-[#0B1F28]/85 px-3 py-2 text-xs text-[#FAF4EE] focus:border-[#F08A60] focus:outline-none"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs text-[#C7D6DC]">
              <span>Horario de atención</span>
              <input
                type="text"
                value={settings.businessHours}
                onChange={(e) =>
                  setSettings({ ...settings, businessHours: e.target.value })
                }
                className="w-full rounded-xl border border-white/15 bg-[#0B1F28]/85 px-3 py-2 text-xs text-[#FAF4EE] focus:border-[#F08A60] focus:outline-none"
              />
            </label>
            <label className="space-y-1 text-xs text-[#C7D6DC]">
              <span>WhatsApp / contacto de derivación humana</span>
              <input
                type="text"
                value={settings.escalationContact}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    escalationContact: e.target.value,
                  })
                }
                className="w-full rounded-xl border border-white/15 bg-[#0B1F28]/85 px-3 py-2 text-xs text-[#FAF4EE] focus:border-[#F08A60] focus:outline-none"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="space-y-1 text-xs text-[#C7D6DC]">
              <span>Tono de respuesta</span>
              <select
                value={settings.tone}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    tone: e.target.value as NahueSettings["tone"],
                  })
                }
                className="w-full rounded-xl border border-white/15 bg-[#0B1F28]/85 px-3 py-2 text-xs text-[#FAF4EE] focus:border-[#F08A60] focus:outline-none"
              >
                <option value="cercano">Cercano y cálido</option>
                <option value="comercial">Comercial (orientado a venta)</option>
                <option value="formal">Formal</option>
              </select>
            </label>
            <label className="space-y-1 text-xs text-[#C7D6DC]">
              <span>Motor de IA</span>
              <select
                value={settings.aiProvider}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    aiProvider: e.target.value as NahueSettings["aiProvider"],
                  })
                }
                className="w-full rounded-xl border border-white/15 bg-[#0B1F28]/85 px-3 py-2 text-xs text-[#FAF4EE] focus:border-[#F08A60] focus:outline-none"
              >
                <option value="openai">OpenAI (ChatGPT + Whisper)</option>
                <option value="gemini">Google Gemini</option>
              </select>
            </label>
            <label className="space-y-1 text-xs text-[#C7D6DC]">
              <span>Reiniciar chat tras (min)</span>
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
                className="w-full rounded-xl border border-white/15 bg-[#0B1F28]/85 px-3 py-2 text-xs text-[#FAF4EE] focus:border-[#F08A60] focus:outline-none"
              />
            </label>
          </div>

          <label className="block space-y-1 text-xs text-[#C7D6DC]">
            <span>Números autorizados en Modo Administrador (separados por coma)</span>
            <input
              type="text"
              value={adminPhonesInput}
              onChange={(e) => setAdminPhonesInput(e.target.value)}
              className="w-full rounded-xl border border-white/15 bg-[#0B1F28]/85 px-3 py-2 font-mono text-xs text-[#FAF4EE] focus:border-[#F08A60] focus:outline-none"
            />
          </label>

          <label className="block space-y-1 text-xs text-[#C7D6DC]">
            <span>Mensaje de bienvenida</span>
            <textarea
              rows={2}
              value={settings.greeting}
              onChange={(e) =>
                setSettings({ ...settings, greeting: e.target.value })
              }
              className="w-full rounded-xl border border-white/15 bg-[#0B1F28]/85 px-3 py-2 text-xs text-[#FAF4EE] focus:border-[#F08A60] focus:outline-none"
            />
          </label>

          <label className="block space-y-1 text-xs text-[#C7D6DC]">
            <span>Reglas e instrucciones para el asistente</span>
            <textarea
              rows={3}
              value={settings.systemRules}
              onChange={(e) =>
                setSettings({ ...settings, systemRules: e.target.value })
              }
              className="w-full rounded-xl border border-white/15 bg-[#0B1F28]/85 px-3 py-2 text-xs text-[#FAF4EE] focus:border-[#F08A60] focus:outline-none"
            />
          </label>

          {/* Configuración del Recuperador automático de ventas */}
          <div className="space-y-3 rounded-2xl border border-[#F08A60]/30 bg-[#0B1F28]/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-extrabold text-[#FAF4EE]">
                  Recuperador automático de ventas
                </p>
                <p className="text-[11px] text-[#94ADB7]">
                  Detecta consultas o carritos no concretados y prepara el
                  mensaje de seguimiento personalizado.
                </p>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-[#FAF4EE]">
                <input
                  type="checkbox"
                  checked={settings.recoveryEnabled}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      recoveryEnabled: e.target.checked,
                    })
                  }
                  className="accent-[#F08A60]"
                />
                {settings.recoveryEnabled ? "Activado" : "Desactivado"}
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <label className="space-y-1 text-xs text-[#C7D6DC]">
                <span>Tiempo de espera (minutos)</span>
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={settings.recoveryDelayMinutes}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      recoveryDelayMinutes: Math.max(
                        1,
                        Number(e.target.value) || 30,
                      ),
                    })
                  }
                  className="w-full rounded-xl border border-white/15 bg-[#133442]/80 px-3 py-2 text-xs text-[#FAF4EE] focus:border-[#F08A60] focus:outline-none"
                />
              </label>
              <label className="space-y-1 text-xs text-[#C7D6DC] sm:col-span-2">
                <span>
                  Plantilla de seguimiento (variables:{" "}
                  <code className="text-[#F5A07C]">{"{{nombre}}"}</code> y{" "}
                  <code className="text-[#F5A07C]">{"{{interes}}"}</code>)
                </span>
                <textarea
                  rows={2}
                  value={settings.recoveryTemplate}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      recoveryTemplate: e.target.value,
                    })
                  }
                  className="w-full rounded-xl border border-white/15 bg-[#133442]/80 px-3 py-2 text-xs text-[#FAF4EE] focus:border-[#F08A60] focus:outline-none"
                />
              </label>
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="cursor-pointer rounded-xl bg-[#F08A60] px-5 py-2.5 text-xs font-extrabold text-[#0B1F28] transition hover:bg-[#F5A07C] disabled:opacity-50"
          >
            {saving ? "Guardando..." : "Guardar configuración"}
          </button>
        </form>
      )}

      {/* Sección 3: Catálogo Visual Interactivo, Estudio IA y FAQs */}
      {section === "catalog" && (
        <div className="space-y-5">
          <section className="space-y-4 rounded-3xl border border-white/10 bg-[#133442]/85 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[#FAF4EE]">
                  {editingProdId
                    ? "Editando producto del catálogo"
                    : `Catálogo visual interactivo (${catalog.length})`}
                </h3>
                <p className="text-xs text-[#A9C0C9]">
                  Subí fotos con marca de agua y estilo Andino, gestioná stock
                  en 1 clic y sincronizá en vivo con WhatsApp.
                </p>
              </div>
              {editingProdId && (
                <button
                  type="button"
                  onClick={resetProductForm}
                  className="cursor-pointer rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-[#C7D6DC] hover:bg-white/10"
                >
                  Cancelar edición
                </button>
              )}
            </div>

            <form onSubmit={handleAddCatalog} className="space-y-3">
              <div className="grid gap-2.5 sm:grid-cols-12">
                <input
                  type="text"
                  required
                  value={prodName}
                  onChange={(e) => setProdName(e.target.value)}
                  placeholder="Modelo (ej: Sombrero Gaucho Lana de Oveja)"
                  className="rounded-xl border border-white/15 bg-[#0B1F28]/85 px-3 py-2 text-xs text-[#FAF4EE] focus:border-[#F08A60] focus:outline-none sm:col-span-5"
                />
                <input
                  type="number"
                  required
                  min={1}
                  value={prodPrice}
                  onChange={(e) => setProdPrice(e.target.value)}
                  placeholder="Precio ARS (ej: 85000)"
                  className="rounded-xl border border-white/15 bg-[#0B1F28]/85 px-3 py-2 text-xs text-[#FAF4EE] focus:border-[#F08A60] focus:outline-none sm:col-span-3"
                />
                <input
                  type="text"
                  value={prodCategory}
                  onChange={(e) => setProdCategory(e.target.value)}
                  placeholder="Categoría (ej: Sombreros)"
                  className="rounded-xl border border-white/15 bg-[#0B1F28]/85 px-3 py-2 text-xs text-[#FAF4EE] focus:border-[#F08A60] focus:outline-none sm:col-span-2"
                />
                <input
                  type="number"
                  min={0}
                  value={prodStock}
                  onChange={(e) => setProdStock(e.target.value)}
                  placeholder="Stock (u.)"
                  title="Stock disponible en unidades"
                  className="rounded-xl border border-white/15 bg-[#0B1F28]/85 px-3 py-2 text-xs text-[#FAF4EE] focus:border-[#F08A60] focus:outline-none sm:col-span-2"
                />
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <input
                  type="text"
                  value={prodSpecs}
                  onChange={(e) => setProdSpecs(e.target.value)}
                  placeholder="Ficha técnica (material, ala, copa, talles 55-61 cm)"
                  className="rounded-xl border border-white/15 bg-[#0B1F28]/85 px-3 py-2 text-xs text-[#FAF4EE] focus:border-[#F08A60] focus:outline-none"
                />
                <input
                  type="text"
                  value={prodDesc}
                  onChange={(e) => setProdDesc(e.target.value)}
                  placeholder="Descripción comercial breve para el cliente"
                  className="rounded-xl border border-white/15 bg-[#0B1F28]/85 px-3 py-2 text-xs text-[#FAF4EE] focus:border-[#F08A60] focus:outline-none"
                />
              </div>

              <ProductImageStudio
                value={prodImageUrl}
                productName={prodName}
                productPrice={prodPrice}
                onChange={setProdImageUrl}
                onApplyAiSuggestion={handleApplyAiImageSuggestion}
                onBillingUpdate={setBilling}
              />

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  disabled={savingProduct}
                  className="cursor-pointer rounded-xl bg-[#F08A60] px-5 py-2.5 text-xs font-extrabold text-[#0B1F28] shadow transition hover:bg-[#F5A07C] disabled:opacity-50"
                >
                  {savingProduct
                    ? "Guardando..."
                    : editingProdId
                      ? "Guardar cambios del producto"
                      : "+ Publicar en catálogo visual"}
                </button>
                {editingProdId && (
                  <button
                    type="button"
                    onClick={resetProductForm}
                    className="cursor-pointer rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-[#C7D6DC] hover:bg-white/10"
                  >
                    Descartar
                  </button>
                )}
              </div>
            </form>

            {/* Grilla visual interactiva de productos */}
            {catalog.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-white/15 bg-[#0B1F28]/50 p-6 text-center text-xs text-[#94ADB7]">
                Todavía no hay modelos cargados. Podés subir tu primer sombrero
                con foto desde acá arriba o dictándoselo por texto o nota de voz
                desde el WhatsApp de Nahuel.
              </p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {catalog.map((item) => {
                  const qty =
                    typeof item.stockQuantity === "number"
                      ? item.stockQuantity
                      : item.available
                        ? 1
                        : 0;
                  return (
                    <article
                      key={item.id}
                      className="panel-card-interactive flex flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#0B1F28]/80"
                    >
                      <div className="relative aspect-[4/3] w-full overflow-hidden bg-gradient-to-br from-[#133442] to-[#08171E]">
                        {item.imageUrl ? (
                          <button
                            type="button"
                            onClick={() =>
                              setLightboxImage({
                                src: item.imageUrl!,
                                title: `${item.name} — $${item.price.toLocaleString("es-AR")} ${item.currency}`,
                                caption:
                                  [item.specs, item.description]
                                    .filter(Boolean)
                                    .join(" • ") || item.category,
                              })
                            }
                            className="group h-full w-full cursor-pointer"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={item.imageUrl}
                              alt={item.name}
                              className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                            />
                            <span className="absolute right-2 bottom-2 rounded-lg bg-[#0B1F28]/85 px-2 py-0.5 text-[10px] font-bold text-[#FAF4EE]">
                              Ampliar ⤢
                            </span>
                          </button>
                        ) : (
                          <div className="flex h-full w-full flex-col items-center justify-center gap-1 p-4 text-center text-[#7D9AA6]">
                            <span className="text-2xl opacity-70">🎩</span>
                            <span className="text-[11px]">
                              Sin foto — tocá Editar para agregarla con IA
                            </span>
                          </div>
                        )}
                        <span className="absolute top-2.5 left-2.5 rounded-full border border-white/15 bg-[#0B1F28]/85 px-2.5 py-0.5 text-[10px] font-bold text-[#FAF4EE]">
                          {item.category}
                        </span>
                        <span
                          className={`absolute top-2.5 right-2.5 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${
                            item.available
                              ? "border-emerald-400/45 bg-emerald-500/25 text-emerald-100"
                              : "border-rose-400/45 bg-rose-500/25 text-rose-100"
                          }`}
                        >
                          {item.available ? "Disponible" : "Sin stock"}
                        </span>
                      </div>

                      <div className="flex flex-1 flex-col justify-between gap-3 p-4 text-xs">
                        <div className="space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <h4 className="text-sm font-extrabold text-[#FAF4EE]">
                              {item.name}
                            </h4>
                            <span className="shrink-0 font-mono text-sm font-black text-[#F08A60]">
                              ${item.price.toLocaleString("es-AR")}
                            </span>
                          </div>
                          {item.specs && (
                            <p className="text-[11px] font-semibold text-[#F5A07C]">
                              {item.specs}
                            </p>
                          )}
                          {item.description && (
                            <p className="text-[11px] leading-snug text-[#A9C0C9]">
                              {item.description}
                            </p>
                          )}
                        </div>

                        {/* Gestión ágil de stock y acciones */}
                        <div className="space-y-2 border-t border-white/10 pt-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] text-[#94ADB7]">
                              Stock ágil:
                            </span>
                            <div className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-[#133442] p-0.5">
                              <button
                                type="button"
                                onClick={() =>
                                  void handleAdjustStock(item.id, -1)
                                }
                                className="h-7 w-7 cursor-pointer rounded-lg text-sm font-black text-[#FAF4EE] transition hover:bg-white/10"
                                aria-label="Restar 1 unidad"
                              >
                                −
                              </button>
                              <span className="min-w-[3.2rem] text-center font-mono text-xs font-extrabold text-[#FAF4EE]">
                                {qty} u.
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleAdjustStock(item.id, 1)
                                }
                                className="h-7 w-7 cursor-pointer rounded-lg text-sm font-black text-[#FAF4EE] transition hover:bg-white/10"
                                aria-label="Sumar 1 unidad"
                              >
                                +
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-3 gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleToggleCatalog(item.id)}
                              className={`cursor-pointer rounded-lg px-2 py-1.5 text-[11px] font-bold transition ${
                                item.available
                                  ? "bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30"
                                  : "bg-rose-500/20 text-rose-200 hover:bg-rose-500/30"
                              }`}
                            >
                              {item.available ? "Pausar" : "Activar"}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleEditCatalogItem(item)}
                              className="cursor-pointer rounded-lg bg-[#F08A60]/20 px-2 py-1.5 text-[11px] font-bold text-[#F5A07C] transition hover:bg-[#F08A60]/30"
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteCatalog(item.id)}
                              className="cursor-pointer rounded-lg bg-white/5 px-2 py-1.5 text-[11px] font-semibold text-[#C7D6DC] transition hover:bg-rose-500/20 hover:text-rose-200"
                            >
                              Borrar
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <section className="space-y-4 rounded-3xl border border-white/10 bg-[#133442]/85 p-5">
            <h3 className="text-base font-bold text-[#FAF4EE]">
              Preguntas Frecuentes ({faqs.length})
            </h3>
            <form onSubmit={handleAddFaq} className="space-y-2.5">
              <div className="grid gap-2.5 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  value={faqQ}
                  onChange={(e) => setFaqQ(e.target.value)}
                  placeholder="Pregunta frecuente (ej: ¿Cómo mido mi talle de sombrero?)"
                  className="rounded-xl border border-white/15 bg-[#0B1F28]/85 px-3 py-2 text-xs text-[#FAF4EE] focus:border-[#F08A60] focus:outline-none"
                />
                <input
                  type="text"
                  value={faqKw}
                  onChange={(e) => setFaqKw(e.target.value)}
                  placeholder="Palabras clave (ej: talle, medida, cabeza, cm)"
                  className="rounded-xl border border-white/15 bg-[#0B1F28]/85 px-3 py-2 text-xs text-[#FAF4EE] focus:border-[#F08A60] focus:outline-none"
                />
              </div>
              <textarea
                rows={2}
                required
                value={faqA}
                onChange={(e) => setFaqA(e.target.value)}
                placeholder="Respuesta oficial..."
                className="w-full rounded-xl border border-white/15 bg-[#0B1F28]/85 px-3 py-2 text-xs text-[#FAF4EE] focus:border-[#F08A60] focus:outline-none"
              />
              <button
                type="submit"
                className="cursor-pointer rounded-xl bg-[#F08A60] px-4 py-2 text-xs font-extrabold text-[#0B1F28] transition hover:bg-[#F5A07C]"
              >
                Agregar pregunta frecuente
              </button>
            </form>

            <div className="space-y-2">
              {faqs.map((f) => (
                <div
                  key={f.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#0B1F28]/70 px-4 py-3 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-[#FAF4EE]">{f.question}</p>
                    <p className="text-[#C7D6DC]">{f.answer}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleToggleFaq(f.id)}
                      className={`cursor-pointer rounded-lg px-2.5 py-1 font-semibold ${
                        f.active
                          ? "bg-emerald-500/20 text-emerald-200"
                          : "bg-white/10 text-[#94ADB7]"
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

      {/* Sección 4: Trazabilidad e historial auditable */}
      {section === "history" && (
        <AuditHistorySection
          history={history}
          logs={logs}
          revertingCode={revertingCode}
          onRevert={handleRevert}
        />
      )}

      {/* Sección 5: Posibles mejoras para el ecosistema de ventas */}
      {section === "roadmap" && (
        <section className="space-y-7 rounded-3xl border border-[#F08A60]/30 bg-[#133442]/92 p-5 sm:p-7">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-5">
            <div className="max-w-2xl space-y-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F08A60]/40 bg-[#F08A60]/15 px-3 py-1 text-[10px] font-extrabold tracking-wider text-[#F5A07C] uppercase">
                ✦ Roadmap de crecimiento • Ecosistema {settings.businessName}
              </span>
              <h3 className="text-xl font-black tracking-tight text-[#FAF4EE] sm:text-2xl">
                Posibles mejoras para el ecosistema de ventas
              </h3>
              <p className="text-xs leading-relaxed text-[#C7D6DC] sm:text-sm">
                El asistente de IA que ya tenés funcionando es la base. Sobre
                esta misma infraestructura en la nube podemos sumar módulos
                conectados en tiempo real para multiplicar ventas online,
                automatizar cobros y fidelizar clientes sin agregar trabajo
                manual.
              </p>
            </div>
            <span className="rounded-xl border border-white/15 bg-[#0B1F28]/80 px-3.5 py-2 text-[11px] font-semibold text-[#A9C0C9]">
              Tocá cualquier imagen para ampliarla 🔍
            </span>
          </div>

          {/* MEJORA 1: Tienda online sincronizada con Mercado Pago y el asistente de IA */}
          <article className="space-y-5 rounded-3xl border border-white/12 bg-[#0B1F28]/80 p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-cyan-400/40 bg-cyan-500/15 px-3 py-0.5 text-[10px] font-extrabold tracking-wide text-cyan-200 uppercase">
                    Expansión 01 • E-commerce + Cobros
                  </span>
                  <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-200">
                    0 doble carga
                  </span>
                </div>
                <h4 className="text-lg font-black text-[#FAF4EE] sm:text-xl">
                  Tienda online sincronizada con Mercado Pago y el asistente de
                  IA
                </h4>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-[#D7E2E6] sm:text-sm">
              Una tienda web propia con la identidad artesanal de{" "}
              <strong className="text-[#FAF4EE]">{settings.businessName}</strong>
              , cobros automatizados con{" "}
              <strong className="text-cyan-200">Mercado Pago</strong> y conexión
              en tiempo real a la misma base de datos del asistente de WhatsApp.
              Cada vez que Nahuel manda un texto o una nota de voz cargando un
              sombrero nuevo, editando especificaciones (lana de oveja, pelo de
              conejo, talles, colores) o ajustando un precio,{" "}
              <strong className="text-[#F5A07C]">
                tanto WhatsApp como la tienda web se actualizan al mismo tiempo
                sin cargar nada dos veces
              </strong>
              .
            </p>

            {/* Bloques de detalle práctico */}
            <div className="grid gap-3 md:grid-cols-3">
              <div className="rounded-2xl border border-white/10 bg-[#133442]/65 p-4">
                <p className="text-[11px] font-extrabold text-[#F5A07C] uppercase">
                  1. Vendés 24/7 sin intervenir
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#C7D6DC]">
                  El bot asesora al cliente en WhatsApp y le manda el link
                  directo al sombrero exacto para que compre y pague en segundos
                  a cualquier hora.
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#133442]/65 p-4">
                <p className="text-[11px] font-extrabold text-cyan-200 uppercase">
                  2. Cobros con Mercado Pago
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#C7D6DC]">
                  Acepta tarjetas de crédito en cuotas, débito, dinero en cuenta
                  y descuento automático por transferencia, notificando cada
                  venta confirmada al instante.
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#133442]/65 p-4">
                <p className="text-[11px] font-extrabold text-emerald-200 uppercase">
                  3. Un solo catálogo en vivo
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#C7D6DC]">
                  Si marcás &quot;Sin stock&quot; o subís un precio por audio
                  desde tu WhatsApp, la tienda web bloquea el stock y actualiza
                  el monto automáticamente.
                </p>
              </div>
            </div>

            {/* Galería de 3 imágenes de Mejora 1 */}
            <div className="space-y-2">
              <p className="text-[11px] font-bold tracking-wider text-[#94ADB7] uppercase">
                Vistas previas del módulo (3 pantallas)
              </p>
              <div className="grid gap-3.5 sm:grid-cols-3">
                {STORE_ROADMAP_IMAGES.map((img) => (
                  <button
                    key={img.src}
                    type="button"
                    onClick={() => setLightboxImage(img)}
                    className="group flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#133442]/70 text-left transition duration-200 hover:-translate-y-1 hover:border-[#F08A60]/70 hover:shadow-[0_12px_30px_rgba(240,138,96,0.2)]"
                  >
                    <div className="relative aspect-video w-full overflow-hidden bg-[#07151C]">
                      <Image
                        src={img.src}
                        alt={img.title}
                        width={640}
                        height={360}
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                      <span className="absolute right-2 bottom-2 rounded-lg bg-[#0B1F28]/85 px-2 py-0.5 text-[10px] font-bold text-[#FAF4EE] opacity-85 transition group-hover:opacity-100">
                        Ampliar ⤢
                      </span>
                    </div>
                    <div className="space-y-1 p-3">
                      <p className="text-xs font-extrabold text-[#FAF4EE]">
                        {img.title}
                      </p>
                      <p className="text-[11px] leading-snug text-[#A9C0C9]">
                        {img.caption}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </article>

          {/* MEJORA 2: Sistema de membresías / afiliados con beneficios */}
          <article className="space-y-5 rounded-3xl border border-white/12 bg-[#0B1F28]/80 p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-[#F08A60]/45 bg-[#F08A60]/15 px-3 py-0.5 text-[10px] font-extrabold tracking-wide text-[#F5A07C] uppercase">
                    Expansión 02 • Fidelización &amp; Club VIP
                  </span>
                  <span className="rounded-full border border-[#B784FF]/40 bg-[#B784FF]/15 px-2.5 py-0.5 text-[10px] font-bold text-[#D9BEFF]">
                    Ingresos recurrentes
                  </span>
                </div>
                <h4 className="text-lg font-black text-[#FAF4EE] sm:text-xl">
                  Sistema de membresías / afiliados con beneficios
                </h4>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-[#D7E2E6] sm:text-sm">
              Un módulo completo administrado desde este mismo panel para lanzar
              el <strong className="text-[#FAF4EE]">Club Andino</strong>{" "}
              (suscripciones mensuales/anuales o programa de embajadores y
              afiliados), con control de planes, estado activo de cada socio y
              beneficios automáticos reconocidos tanto en la tienda web como por
              el asistente de WhatsApp.
            </p>

            {/* Bloques de detalle práctico */}
            <div className="grid gap-3 md:grid-cols-3">
              <div className="rounded-2xl border border-white/10 bg-[#133442]/65 p-4">
                <p className="text-[11px] font-extrabold text-[#F5A07C] uppercase">
                  1. Planes y control de socios
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#C7D6DC]">
                  Creás niveles (ej. Socio Clásico / Artesano VIP), controlás
                  pagos y renovaciones recurrentes y activás o pausás beneficios
                  en 1 clic desde este panel.
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#133442]/65 p-4">
                <p className="text-[11px] font-extrabold text-[#D9BEFF] uppercase">
                  2. Beneficios exclusivos reales
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#C7D6DC]">
                  Acceso anticipado 48 hs antes a drops limitados, descuentos
                  preferenciales automáticos, mantenimiento artesanal y envíos
                  bonificados a todo el país.
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#133442]/65 p-4">
                <p className="text-[11px] font-extrabold text-emerald-200 uppercase">
                  3. Red de afiliados y referidos
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#C7D6DC]">
                  Cada cliente o embajador recibe su código único (ej.{" "}
                  <span className="font-mono text-[#FAF4EE]">ANDINO-VIP</span>)
                  para recomendar sombreros y acumular crédito o comisiones
                  automáticas.
                </p>
              </div>
            </div>

            {/* Galería de 3 imágenes de Mejora 2 */}
            <div className="space-y-2">
              <p className="text-[11px] font-bold tracking-wider text-[#94ADB7] uppercase">
                Vistas previas del módulo (3 pantallas)
              </p>
              <div className="grid gap-3.5 sm:grid-cols-3">
                {MEMBERSHIP_ROADMAP_IMAGES.map((img) => (
                  <button
                    key={img.src}
                    type="button"
                    onClick={() => setLightboxImage(img)}
                    className="group flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#133442]/70 text-left transition duration-200 hover:-translate-y-1 hover:border-[#B784FF]/70 hover:shadow-[0_12px_30px_rgba(183,132,255,0.22)]"
                  >
                    <div className="relative aspect-video w-full overflow-hidden bg-[#07151C]">
                      <Image
                        src={img.src}
                        alt={img.title}
                        width={640}
                        height={360}
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                      <span className="absolute right-2 bottom-2 rounded-lg bg-[#0B1F28]/85 px-2 py-0.5 text-[10px] font-bold text-[#FAF4EE] opacity-85 transition group-hover:opacity-100">
                        Ampliar ⤢
                      </span>
                    </div>
                    <div className="space-y-1 p-3">
                      <p className="text-xs font-extrabold text-[#FAF4EE]">
                        {img.title}
                      </p>
                      <p className="text-[11px] leading-snug text-[#A9C0C9]">
                        {img.caption}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </article>
        </section>
      )}
      </div>

      {/* Banner animado llamativo para invitar a explorar Posibles Mejoras */}
      {section !== "roadmap" && (
        <section className="flex flex-col items-start justify-between gap-4 rounded-3xl border border-[#F08A60]/40 bg-gradient-to-r from-[#133442] via-[#1B3A4B] to-[#232542] p-5 shadow-[0_14px_40px_rgba(0,0,0,0.3)] sm:flex-row sm:items-center">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold tracking-wider text-[#F5A07C] uppercase">
              <span className="h-2 w-2 animate-pulse rounded-full bg-[#F08A60]" />
              Próximo nivel para {settings.businessName}
            </span>
            <h3 className="text-base font-black text-[#FAF4EE]">
              ¿Querés vender en automático 24/7 con Mercado Pago y Club de
              Socios?
            </h3>
            <p className="text-xs text-[#C7D6DC]">
              Mirá las vistas previas y cómo se conecta con tu asistente actual
              sin doble carga.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSection("roadmap")}
            className="cta-mejoras-animated shrink-0 cursor-pointer rounded-2xl bg-gradient-to-r from-[#F08A60] via-[#F2966B] to-[#9B5DE5] px-6 py-3.5 text-xs font-black text-white transition duration-200 hover:scale-[1.03] active:scale-[0.98]"
          >
            <span className="relative z-10 flex items-center gap-2">
              <span>✨ Ver posibles mejoras</span>
              <span className="cta-arrow-animated text-sm">→</span>
            </span>
          </button>
        </section>
      )}

      {/* Pie de página: Atribución grande y limpia sin fondo de Panda Developer */}
      <footer className="flex flex-col items-center justify-between gap-4 rounded-3xl border border-white/10 bg-[#0B1F28]/90 px-6 py-5 sm:flex-row">
        <div className="flex flex-col items-center gap-3 text-center sm:flex-row sm:text-left">
          <Image
            src="/panda-developer-logo.png"
            alt="Logo Panda Developer"
            width={320}
            height={70}
            className="h-14 w-auto shrink-0 object-contain drop-shadow-[0_4px_16px_rgba(0,0,0,0.5)] sm:h-16"
          />
          <div className="space-y-0.5 sm:border-l sm:border-white/15 sm:pl-4">
            <p className="text-xs font-extrabold text-[#FAF4EE]">
              Software desarrollado por{" "}
              <span className="text-[#C496FF]">Panda Developer</span>
            </p>
            <p className="text-[11px] text-[#94ADB7]">
              Ecosistema de Asistente IA &amp; Automatización de Ventas para{" "}
              {settings.businessName}
            </p>
          </div>
        </div>
      </footer>

      {/* Modal Lightbox para ampliar imágenes del Roadmap */}
      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl space-y-3 rounded-3xl border border-[#F08A60]/40 bg-[#133442] p-4 shadow-2xl sm:p-5"
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-extrabold text-[#FAF4EE] sm:text-base">
                  {lightboxImage.title}
                </h4>
                <p className="text-xs text-[#C7D6DC]">{lightboxImage.caption}</p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="cursor-pointer rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-bold text-[#FAF4EE] hover:bg-white/20"
              >
                Cerrar ✕
              </button>
            </div>
            <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0B1F28]">
              {lightboxImage.src.startsWith("data:") ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={lightboxImage.src}
                  alt={lightboxImage.title}
                  className="mx-auto h-auto max-h-[75vh] w-full object-contain"
                />
              ) : (
                <Image
                  src={lightboxImage.src}
                  alt={lightboxImage.title}
                  width={1280}
                  height={720}
                  className="h-auto max-h-[75vh] w-full object-contain"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
