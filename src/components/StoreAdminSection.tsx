"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type {
  CatalogItem,
  MercadoPagoConnectionSummary,
  NahueSettings,
  StoreOrder,
  StoreOrderStatus,
} from "@/modules/ai/store";
import { getWholesaleUnitPrice } from "@/modules/commerce/pricing";

const STATUS_BADGE: Record<StoreOrderStatus, string> = {
  pendiente: "border-amber-400/45 bg-amber-500/20 text-amber-100",
  pagado: "border-emerald-400/45 bg-emerald-500/20 text-emerald-100",
  preparando: "border-cyan-400/45 bg-cyan-500/20 text-cyan-100",
  enviado: "border-indigo-400/45 bg-indigo-500/20 text-indigo-100",
  cancelado: "border-rose-400/45 bg-rose-500/20 text-rose-100",
};

/**
 * Administración completa de la Tienda Online (Minorista, Venta al Por Mayor,
 * Mercado Pago, Transferencia bancaria, envíos y gestión de pedidos).
 */
export function StoreAdminSection({
  settings,
  catalog,
  orders,
  mercadoPagoConfigured,
  mpConnection,
  onMpConnectionChange,
  onSettingsChange,
  onRefresh,
  onBanner,
}: {
  settings: NahueSettings;
  catalog: CatalogItem[];
  orders: StoreOrder[];
  mercadoPagoConfigured: boolean;
  mpConnection?: MercadoPagoConnectionSummary;
  onMpConnectionChange?: (next: MercadoPagoConnectionSummary) => void;
  onSettingsChange: (next: NahueSettings) => void;
  onRefresh: () => Promise<void>;
  onBanner: (b: { tone: "ok" | "warn"; text: string }) => void;
}) {
  const [savingSettings, setSavingSettings] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [copiedRedirect, setCopiedRedirect] = useState(false);
  const [copiedAuthUrl, setCopiedAuthUrl] = useState(false);
  const [mpAppConfigured, setMpAppConfigured] = useState(false);
  const [mpAppClientIdMasked, setMpAppClientIdMasked] = useState<string | null>(
    null,
  );
  const [mpRedirectUri, setMpRedirectUri] = useState("");
  const [mpClientIdInput, setMpClientIdInput] = useState("");
  const [mpClientSecretInput, setMpClientSecretInput] = useState("");
  const [mpAuthUrl, setMpAuthUrl] = useState<string | null>(null);
  const [mpLoading, setMpLoading] = useState(false);
  const [showMpAppForm, setShowMpAppForm] = useState(false);
  const [orderQuery, setOrderQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"todos" | StoreOrderStatus>(
    "todos",
  );
  const [modeFilter, setModeFilter] = useState<
    "todos" | "minorista" | "mayorista"
  >("todos");
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);

  useEffect(() => {
    void fetch("/api/mercadopago/oauth")
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            connection?: MercadoPagoConnectionSummary;
            appConfigured?: boolean;
            appClientIdMasked?: string | null;
            redirectUri?: string;
          } | null,
        ) => {
          if (!data) return;
          setMpAppConfigured(Boolean(data.appConfigured));
          setMpAppClientIdMasked(data.appClientIdMasked ?? null);
          if (data.redirectUri) setMpRedirectUri(data.redirectUri);
          if (data.connection && onMpConnectionChange) {
            onMpConnectionChange(data.connection);
          }
        },
      )
      .catch(() => {});
  }, [onMpConnectionChange]);

  async function handleSaveMpAppCreds(e: React.FormEvent) {
    e.preventDefault();
    if (!mpClientIdInput.trim() || !mpClientSecretInput.trim()) return;
    setMpLoading(true);
    try {
      const res = await fetch("/api/mercadopago/oauth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_app",
          clientId: mpClientIdInput.trim(),
          clientSecret: mpClientSecretInput.trim(),
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        appConfigured?: boolean;
        appClientIdMasked?: string | null;
        redirectUri?: string;
      };
      if (!res.ok) {
        onBanner({
          tone: "warn",
          text: data.error || "No se pudieron guardar las credenciales OAuth.",
        });
        return;
      }
      setMpAppConfigured(true);
      setMpAppClientIdMasked(data.appClientIdMasked ?? null);
      if (data.redirectUri) setMpRedirectUri(data.redirectUri);
      setMpClientSecretInput("");
      setShowMpAppForm(false);
      onBanner({
        tone: "ok",
        text: "App de Mercado Pago guardada. Ya podés generar el link de autorización para Nahuel.",
      });
    } finally {
      setMpLoading(false);
    }
  }

  async function handleGenerateMpLink(sendWhatsApp = false) {
    setMpLoading(true);
    try {
      const res = await fetch("/api/mercadopago/oauth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: sendWhatsApp ? "send_whatsapp_link" : "generate_link",
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        authUrl?: string;
        redirectUri?: string;
        deliveryOk?: boolean;
        deliveryDetail?: string | null;
        targetPhone?: string;
      };
      if (!res.ok || !data.authUrl) {
        onBanner({
          tone: "warn",
          text:
            data.error ||
            "Cargá Client ID y Client Secret de tu App Mercado Pago primero.",
        });
        setShowMpAppForm(true);
        return;
      }
      setMpAuthUrl(data.authUrl);
      if (data.redirectUri) setMpRedirectUri(data.redirectUri);
      if (sendWhatsApp) {
        onBanner({
          tone: data.deliveryOk ? "ok" : "warn",
          text: data.deliveryOk
            ? `Link de autorización Mercado Pago enviado por WhatsApp a ${data.targetPhone}.`
            : `Generamos el link, pero no se pudo enviar automático (${data.deliveryDetail || "copialo abajo y pasáselo por WhatsApp"}).`,
        });
      } else {
        onBanner({
          tone: "ok",
          text: "Link de autorización generado. Mandáselo a Nahuel para que autorice con 1 clic.",
        });
      }
    } finally {
      setMpLoading(false);
    }
  }

  async function handleDisconnectMpOAuth() {
    setMpLoading(true);
    try {
      const res = await fetch("/api/mercadopago/oauth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "disconnect" }),
      });
      const data = (await res.json()) as {
        connection?: MercadoPagoConnectionSummary;
      };
      if (res.ok && data.connection && onMpConnectionChange) {
        onMpConnectionChange(data.connection);
      }
      setMpAuthUrl(null);
      onBanner({
        tone: "ok",
        text: "Cuenta OAuth de Mercado Pago desvinculada.",
      });
      await onRefresh();
    } finally {
      setMpLoading(false);
    }
  }

  const paidOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.status === "pagado" ||
          o.status === "preparando" ||
          o.status === "enviado",
      ),
    [orders],
  );

  const pendingOrders = useMemo(
    () => orders.filter((o) => o.status === "pendiente"),
    [orders],
  );

  const wholesaleOrders = useMemo(
    () => orders.filter((o) => o.purchaseMode === "mayorista"),
    [orders],
  );

  const totalRevenueArs = useMemo(
    () => paidOrders.reduce((sum, o) => sum + o.totalArs, 0),
    [paidOrders],
  );

  const filteredOrders = useMemo(() => {
    const q = orderQuery.trim().toLowerCase();
    return orders.filter((ord) => {
      if (statusFilter !== "todos" && ord.status !== statusFilter) return false;
      const ordMode =
        ord.purchaseMode === "mayorista" ? "mayorista" : "minorista";
      if (modeFilter !== "todos" && ordMode !== modeFilter) return false;
      if (!q) return true;
      return (
        ord.orderNumber.toLowerCase().includes(q) ||
        ord.customerName.toLowerCase().includes(q) ||
        ord.customerPhone.toLowerCase().includes(q) ||
        ord.shippingAddress.toLowerCase().includes(q) ||
        ord.items.some((i) => i.name.toLowerCase().includes(q))
      );
    });
  }, [orders, orderQuery, statusFilter, modeFilter]);

  async function saveStoreSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await fetch("/api/knowledge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_settings",
          settings: {
            storeEnabled: settings.storeEnabled,
            storeHeadline: settings.storeHeadline,
            wholesaleEnabled: settings.wholesaleEnabled,
            wholesaleMinUnits: settings.wholesaleMinUnits,
            wholesaleDiscountPercent: settings.wholesaleDiscountPercent,
            wholesaleHeadline: settings.wholesaleHeadline,
            transferDiscountPercent: settings.transferDiscountPercent,
            transferAlias: settings.transferAlias,
            transferHolder: settings.transferHolder,
            shippingFlatFee: settings.shippingFlatFee,
            freeShippingThreshold: settings.freeShippingThreshold,
            aboutUsEnabled: settings.aboutUsEnabled,
            aboutUsBadge: settings.aboutUsBadge,
            aboutUsTitle: settings.aboutUsTitle,
            aboutUsText: settings.aboutUsText,
            aboutUsShowInstagram: settings.aboutUsShowInstagram,
            aboutUsShowCards: settings.aboutUsShowCards,
            aboutUsCards: settings.aboutUsCards,
            instagramHandle: settings.instagramHandle,
            instagramUrl: settings.instagramUrl,
          },
        }),
      });
      if (res.ok) {
        onBanner({
          tone: "ok",
          text: "Configuración de Tienda Online, Por Mayor, Envíos y Transferencia guardada.",
        });
        await onRefresh();
      }
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleOrderStatus(orderId: string, orderStatus: StoreOrderStatus) {
    setUpdatingOrderId(orderId);
    try {
      const res = await fetch("/api/knowledge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_order_status",
          orderId,
          orderStatus,
        }),
      });
      if (res.ok) {
        onBanner({
          tone: "ok",
          text:
            orderStatus === "pagado"
              ? "Pedido marcado como PAGADO (stock descontado y comisión acreditada)."
              : `Estado del pedido actualizado a "${orderStatus}".`,
        });
        await onRefresh();
      }
    } finally {
      setUpdatingOrderId(null);
    }
  }

  const webhookPath =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/webhooks/mercadopago`
      : "/api/webhooks/mercadopago";

  return (
    <div className="space-y-6">
      {/* Cabecera del módulo Tienda */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[#F08A60]/30 bg-[#133442]/92 p-5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-black text-[#FAF4EE]">
              Administración de Tienda Online (Minorista &amp; Por Mayor)
            </h2>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                mercadoPagoConfigured
                  ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                  : "border-cyan-400/40 bg-cyan-500/15 text-cyan-200"
              }`}
            >
              {mercadoPagoConfigured
                ? "Mercado Pago Live Activo"
                : "Simulador MP Local (sin MERCADOPAGO_ACCESS_TOKEN)"}
            </span>
          </div>
          <p className="text-xs text-[#A9C0C9]">
            Controlá pedidos, pagos por Mercado Pago o transferencia, reglas
            mayoristas y precios sincronizados con WhatsApp.
          </p>
        </div>

        <Link
          href="/tienda"
          target="_blank"
          className="rounded-xl bg-[#F08A60] px-4 py-2 text-xs font-extrabold text-[#0B1F28] transition hover:bg-[#F5A07C]"
        >
          Abrir Vidriera /tienda ↗
        </Link>
      </div>

      {/* KPIs principales de la Tienda */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-white/10 bg-[#133442]/85 p-4">
          <p className="text-[11px] text-[#94ADB7]">Facturación confirmada</p>
          <p className="mt-1 font-mono text-2xl font-black text-emerald-300">
            ${totalRevenueArs.toLocaleString("es-AR")}
          </p>
          <p className="text-[11px] text-[#A9C0C9]">
            {paidOrders.length} pedidos acreditados
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#133442]/85 p-4">
          <p className="text-[11px] text-[#94ADB7]">Pendientes de cobro</p>
          <p className="mt-1 text-2xl font-black text-amber-300">
            {pendingOrders.length}
          </p>
          <p className="text-[11px] text-[#A9C0C9]">
            De {orders.length} pedidos totales
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#133442]/85 p-4">
          <p className="text-[11px] text-[#94ADB7]">Pedidos Minorista / Mayor</p>
          <p className="mt-1 text-2xl font-black text-[#FAF4EE]">
            {orders.length - wholesaleOrders.length} / {wholesaleOrders.length}
          </p>
          <p className="text-[11px] text-cyan-200">
            Mínimo mayorista: {settings.wholesaleMinUnits} u. (
            {settings.wholesaleDiscountPercent}% OFF)
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#133442]/85 p-4">
          <p className="text-[11px] text-[#94ADB7]">Transferencia &amp; Envío</p>
          <p className="mt-1 font-mono text-lg font-black text-[#F5A07C]">
            -{settings.transferDiscountPercent}% • $
            {settings.shippingFlatFee.toLocaleString("es-AR")}
          </p>
          <p className="truncate font-mono text-[11px] text-[#C7D6DC]">
            Alias: {settings.transferAlias}
          </p>
        </div>
      </div>

      {/* Gestor completo de Pedidos */}
      <section className="space-y-4 rounded-3xl border border-white/10 bg-[#133442]/88 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#FAF4EE]">
              Gestor de Pedidos ({filteredOrders.length})
            </h3>
            <p className="text-[11px] text-[#A9C0C9]">
              Al marcar como &quot;Pagado&quot; se descuenta automáticamente el
              stock del catálogo y se acredita la comisión si usó código.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={orderQuery}
              onChange={(e) => setOrderQuery(e.target.value)}
              placeholder="Buscar #pedido, cliente, WhatsApp o producto..."
              className="min-w-52 rounded-xl border border-white/15 bg-[#0B1F28] px-3 py-1.5 text-xs text-[#FAF4EE]"
            />
            <select
              value={modeFilter}
              onChange={(e) =>
                setModeFilter(
                  e.target.value as "todos" | "minorista" | "mayorista",
                )
              }
              className="rounded-xl border border-white/15 bg-[#0B1F28] px-2.5 py-1.5 text-xs text-[#FAF4EE]"
            >
              <option value="todos">Todas las modalidades</option>
              <option value="minorista">Solo Minorista</option>
              <option value="mayorista">Solo Por Mayor</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as "todos" | StoreOrderStatus)
              }
              className="rounded-xl border border-white/15 bg-[#0B1F28] px-2.5 py-1.5 text-xs text-[#FAF4EE]"
            >
              <option value="todos">Todos los estados</option>
              <option value="pendiente">Pendiente</option>
              <option value="pagado">Pagado</option>
              <option value="preparando">Preparando</option>
              <option value="enviado">Enviado</option>
              <option value="cancelado">Cancelado</option>
            </select>
          </div>
        </div>

        {filteredOrders.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-white/15 bg-[#0B1F28]/60 p-6 text-center text-xs text-[#94ADB7]">
            No hay pedidos que coincidan con ese filtro todavía.
          </p>
        ) : (
          <div className="space-y-3">
            {filteredOrders.map((ord) => {
              const waDigits = ord.customerPhone.replace(/\D/g, "");
              const waText = `Hola ${ord.customerName}! Te escribimos de ${settings.businessName} por tu pedido ${ord.orderNumber} ($${ord.totalArs.toLocaleString("es-AR")}). Estado actual: ${ord.status.toUpperCase()}.`;
              return (
                <div
                  key={ord.id}
                  className="space-y-2.5 rounded-2xl border border-white/12 bg-[#0B1F28]/80 p-4 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-black text-[#F5A07C]">
                        {ord.orderNumber}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${STATUS_BADGE[ord.status]}`}
                      >
                        {ord.status}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                          ord.purchaseMode === "mayorista"
                            ? "bg-cyan-500/20 text-cyan-200"
                            : "bg-white/10 text-[#C7D6DC]"
                        }`}
                      >
                        {ord.purchaseMode === "mayorista"
                          ? "Por Mayor"
                          : "Minorista"}
                      </span>
                      {ord.appliedCode && (
                        <span className="rounded-full bg-[#B784FF]/20 px-2.5 py-0.5 font-mono text-[10px] text-[#E4D1FF]">
                          {ord.appliedCode}
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-[#94ADB7]">
                      {new Date(ord.createdAt).toLocaleString("es-AR")}
                    </span>
                  </div>

                  <div className="grid gap-3 md:grid-cols-12">
                    <div className="space-y-1 md:col-span-7">
                      <p className="font-bold text-[#FAF4EE]">
                        {ord.customerName}{" "}
                        <span className="font-mono font-normal text-[#A9C0C9]">
                          ({ord.customerPhone})
                        </span>
                      </p>
                      <p className="text-[#C7D6DC]">
                        {ord.items
                          .map(
                            (i) =>
                              `${i.quantity}x ${i.name}${i.variant ? ` (${i.variant})` : ""}`,
                          )
                          .join(" • ")}
                      </p>
                      {ord.shippingAddress && (
                        <p className="text-[11px] text-[#A9C0C9]">
                          Envío: {ord.shippingAddress}
                        </p>
                      )}
                      {ord.notes && (
                        <p className="text-[11px] text-[#F5A07C]">
                          Nota: {ord.notes}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col items-start justify-between gap-2 md:col-span-5 md:items-end">
                      <div className="md:text-right">
                        <p className="font-mono text-base font-black text-[#FAF4EE]">
                          ${ord.totalArs.toLocaleString("es-AR")}
                        </p>
                        <p className="text-[11px] text-[#A9C0C9]">
                          {ord.paymentMethod === "mercadopago"
                            ? "Mercado Pago"
                            : "Transferencia bancaria"}{" "}
                          • {ord.stockDeducted ? "Stock descontado ✓" : "Stock pendiente"}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {ord.status === "pendiente" && (
                          <button
                            type="button"
                            disabled={updatingOrderId === ord.id}
                            onClick={() =>
                              void handleOrderStatus(ord.id, "pagado")
                            }
                            className="cursor-pointer rounded-lg bg-emerald-500 px-2.5 py-1.5 text-[11px] font-extrabold text-[#06181F] hover:bg-emerald-400 disabled:opacity-50"
                          >
                            Marcar Pagado ✓
                          </button>
                        )}
                        {waDigits.length >= 8 && (
                          <a
                            href={`https://wa.me/${waDigits}?text=${encodeURIComponent(waText)}`}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25"
                          >
                            WhatsApp ↗
                          </a>
                        )}
                        <select
                          disabled={updatingOrderId === ord.id}
                          value={ord.status}
                          onChange={(e) =>
                            void handleOrderStatus(
                              ord.id,
                              e.target.value as StoreOrderStatus,
                            )
                          }
                          className="rounded-lg border border-white/15 bg-[#133442] px-2.5 py-1.5 text-[11px] font-bold text-[#FAF4EE]"
                        >
                          <option value="pendiente">Pendiente</option>
                          <option value="pagado">Pagado</option>
                          <option value="preparando">Preparando</option>
                          <option value="enviado">Enviado</option>
                          <option value="cancelado">Cancelado</option>
                        </select>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Configuración editable de Tienda, Por Mayor, Envíos y Mercado Pago */}
      <div className="grid gap-6 lg:grid-cols-12">
        <form
          onSubmit={saveStoreSettings}
          className="space-y-4 rounded-3xl border border-white/10 bg-[#133442]/85 p-5 lg:col-span-7"
        >
          <h3 className="text-sm font-bold text-[#FAF4EE]">
            Reglas de Venta, Por Mayor, Transferencia y Envíos
          </h3>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-[#0B1F28]/70 px-3.5 py-2.5 text-xs text-[#FAF4EE]">
              <input
                type="checkbox"
                checked={settings.storeEnabled}
                onChange={(e) =>
                  onSettingsChange({
                    ...settings,
                    storeEnabled: e.target.checked,
                  })
                }
                className="h-4 w-4 accent-[#F08A60]"
              />
              <span>Vidriera pública `/tienda` activa</span>
            </label>
            <label className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-[#0B1F28]/70 px-3.5 py-2.5 text-xs text-[#FAF4EE]">
              <input
                type="checkbox"
                checked={settings.wholesaleEnabled}
                onChange={(e) =>
                  onSettingsChange({
                    ...settings,
                    wholesaleEnabled: e.target.checked,
                  })
                }
                className="h-4 w-4 accent-cyan-400"
              />
              <span>Sección Al Por Mayor activa</span>
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="space-y-1 text-xs text-[#C7D6DC]">
              <span>Mínimo unidades Por Mayor</span>
              <input
                type="number"
                min={1}
                max={100}
                value={settings.wholesaleMinUnits}
                onChange={(e) =>
                  onSettingsChange({
                    ...settings,
                    wholesaleMinUnits: Number(e.target.value) || 1,
                  })
                }
                className="w-full rounded-xl border border-white/15 bg-[#0B1F28] px-3 py-2 text-xs text-[#FAF4EE]"
              />
            </label>
            <label className="space-y-1 text-xs text-[#C7D6DC]">
              <span>Descuento Por Mayor (%)</span>
              <input
                type="number"
                min={0}
                max={70}
                value={settings.wholesaleDiscountPercent}
                onChange={(e) =>
                  onSettingsChange({
                    ...settings,
                    wholesaleDiscountPercent: Number(e.target.value) || 0,
                  })
                }
                className="w-full rounded-xl border border-white/15 bg-[#0B1F28] px-3 py-2 text-xs text-[#FAF4EE]"
              />
            </label>
            <label className="space-y-1 text-xs text-[#C7D6DC]">
              <span>% OFF Transferencia</span>
              <input
                type="number"
                min={0}
                max={50}
                value={settings.transferDiscountPercent}
                onChange={(e) =>
                  onSettingsChange({
                    ...settings,
                    transferDiscountPercent: Number(e.target.value) || 0,
                  })
                }
                className="w-full rounded-xl border border-white/15 bg-[#0B1F28] px-3 py-2 text-xs text-[#FAF4EE]"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs text-[#C7D6DC]">
              <span>Alias o CBU Transferencia</span>
              <input
                type="text"
                value={settings.transferAlias}
                onChange={(e) =>
                  onSettingsChange({
                    ...settings,
                    transferAlias: e.target.value,
                  })
                }
                className="w-full rounded-xl border border-white/15 bg-[#0B1F28] px-3 py-2 font-mono text-xs text-[#FAF4EE]"
              />
            </label>
            <label className="space-y-1 text-xs text-[#C7D6DC]">
              <span>Titular de la cuenta</span>
              <input
                type="text"
                value={settings.transferHolder}
                onChange={(e) =>
                  onSettingsChange({
                    ...settings,
                    transferHolder: e.target.value,
                  })
                }
                className="w-full rounded-xl border border-white/15 bg-[#0B1F28] px-3 py-2 text-xs text-[#FAF4EE]"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs text-[#C7D6DC]">
              <span>Envío estándar (ARS)</span>
              <input
                type="number"
                min={0}
                value={settings.shippingFlatFee}
                onChange={(e) =>
                  onSettingsChange({
                    ...settings,
                    shippingFlatFee: Number(e.target.value) || 0,
                  })
                }
                className="w-full rounded-xl border border-white/15 bg-[#0B1F28] px-3 py-2 text-xs text-[#FAF4EE]"
              />
            </label>
            <label className="space-y-1 text-xs text-[#C7D6DC]">
              <span>Envío gratis superando (ARS, 0=no)</span>
              <input
                type="number"
                min={0}
                value={settings.freeShippingThreshold}
                onChange={(e) =>
                  onSettingsChange({
                    ...settings,
                    freeShippingThreshold: Number(e.target.value) || 0,
                  })
                }
                className="w-full rounded-xl border border-white/15 bg-[#0B1F28] px-3 py-2 text-xs text-[#FAF4EE]"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs text-[#C7D6DC]">
              <span>Bajada Minorista</span>
              <input
                type="text"
                value={settings.storeHeadline}
                onChange={(e) =>
                  onSettingsChange({
                    ...settings,
                    storeHeadline: e.target.value,
                  })
                }
                className="w-full rounded-xl border border-white/15 bg-[#0B1F28] px-3 py-2 text-xs text-[#FAF4EE]"
              />
            </label>
            <label className="space-y-1 text-xs text-[#C7D6DC]">
              <span>Bajada Por Mayor</span>
              <input
                type="text"
                value={settings.wholesaleHeadline}
                onChange={(e) =>
                  onSettingsChange({
                    ...settings,
                    wholesaleHeadline: e.target.value,
                  })
                }
                className="w-full rounded-xl border border-white/15 bg-[#0B1F28] px-3 py-2 text-xs text-[#FAF4EE]"
              />
            </label>
          </div>

          <div className="space-y-3 rounded-2xl border border-[#F08A60]/30 bg-[#0B1F28]/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-extrabold text-[#F5A07C] uppercase">
                Sección &ldquo;Quiénes somos&rdquo; en /tienda (qué aparece)
              </p>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-[#FAF4EE]">
                <input
                  type="checkbox"
                  checked={settings.aboutUsEnabled}
                  onChange={(e) =>
                    onSettingsChange({
                      ...settings,
                      aboutUsEnabled: e.target.checked,
                    })
                  }
                />
                <span>Mostrar en tienda</span>
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs text-[#C7D6DC]">
                <span>Etiqueta superior (Badge)</span>
                <input
                  type="text"
                  value={settings.aboutUsBadge}
                  onChange={(e) =>
                    onSettingsChange({
                      ...settings,
                      aboutUsBadge: e.target.value,
                    })
                  }
                  className="w-full rounded-xl border border-white/15 bg-[#07151C] px-3 py-2 text-xs text-[#FAF4EE]"
                />
              </label>
              <label className="space-y-1 text-xs text-[#C7D6DC]">
                <span>Título principal</span>
                <input
                  type="text"
                  value={settings.aboutUsTitle}
                  onChange={(e) =>
                    onSettingsChange({
                      ...settings,
                      aboutUsTitle: e.target.value,
                    })
                  }
                  className="w-full rounded-xl border border-white/15 bg-[#07151C] px-3 py-2 text-xs text-[#FAF4EE]"
                />
              </label>
            </div>

            <label className="block space-y-1 text-xs text-[#C7D6DC]">
              <span>Texto principal de Quiénes somos</span>
              <textarea
                rows={3}
                value={settings.aboutUsText}
                onChange={(e) =>
                  onSettingsChange({
                    ...settings,
                    aboutUsText: e.target.value,
                  })
                }
                className="w-full rounded-xl border border-white/15 bg-[#07151C] px-3 py-2 text-xs text-[#FAF4EE]"
              />
            </label>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs text-[#C7D6DC]">
                <span>Usuario Instagram</span>
                <input
                  type="text"
                  value={settings.instagramHandle}
                  onChange={(e) =>
                    onSettingsChange({
                      ...settings,
                      instagramHandle: e.target.value,
                    })
                  }
                  className="w-full rounded-xl border border-white/15 bg-[#07151C] px-3 py-2 text-xs text-[#FAF4EE]"
                />
              </label>
              <label className="space-y-1 text-xs text-[#C7D6DC]">
                <span>Link de Instagram</span>
                <input
                  type="url"
                  value={settings.instagramUrl}
                  onChange={(e) =>
                    onSettingsChange({
                      ...settings,
                      instagramUrl: e.target.value,
                    })
                  }
                  className="w-full rounded-xl border border-white/15 bg-[#07151C] px-3 py-2 font-mono text-xs text-[#FAF4EE]"
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-4 pt-1">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-[#C7D6DC]">
                <input
                  type="checkbox"
                  checked={settings.aboutUsShowInstagram}
                  onChange={(e) =>
                    onSettingsChange({
                      ...settings,
                      aboutUsShowInstagram: e.target.checked,
                    })
                  }
                />
                <span>Mostrar botón de Instagram</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-[#C7D6DC]">
                <input
                  type="checkbox"
                  checked={settings.aboutUsShowCards}
                  onChange={(e) =>
                    onSettingsChange({
                      ...settings,
                      aboutUsShowCards: e.target.checked,
                    })
                  }
                />
                <span>Mostrar los 3 bloques informativos</span>
              </label>
            </div>

            {settings.aboutUsShowCards && (
              <div className="space-y-2.5 pt-1">
                {settings.aboutUsCards.map((card, idx) => (
                  <div
                    key={idx}
                    className="grid gap-2 rounded-xl border border-white/10 bg-[#07151C]/80 p-2.5 sm:grid-cols-12"
                  >
                    <input
                      type="text"
                      value={card.title}
                      onChange={(e) => {
                        const next = settings.aboutUsCards.map((c, i) =>
                          i === idx ? { ...c, title: e.target.value } : c,
                        );
                        onSettingsChange({ ...settings, aboutUsCards: next });
                      }}
                      placeholder={`Título bloque ${idx + 1}`}
                      className="rounded-lg border border-white/15 bg-[#0B1F28] px-2.5 py-1.5 text-xs font-bold text-[#FAF4EE] sm:col-span-4"
                    />
                    <input
                      type="text"
                      value={card.body}
                      onChange={(e) => {
                        const next = settings.aboutUsCards.map((c, i) =>
                          i === idx ? { ...c, body: e.target.value } : c,
                        );
                        onSettingsChange({ ...settings, aboutUsCards: next });
                      }}
                      placeholder={`Texto bloque ${idx + 1}`}
                      className="rounded-lg border border-white/15 bg-[#0B1F28] px-2.5 py-1.5 text-xs text-[#C7D6DC] sm:col-span-8"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={savingSettings}
            className="cursor-pointer rounded-xl bg-[#F08A60] px-4 py-2.5 text-xs font-extrabold text-[#0B1F28] transition hover:bg-[#F5A07C] disabled:opacity-50"
          >
            {savingSettings ? "Guardando..." : "Guardar reglas de la Tienda"}
          </button>
        </form>

        {/* Derecha: Webhook Mercado Pago + Tarifario Minorista vs Por Mayor */}
        <div className="space-y-5 lg:col-span-5">
          <section className="space-y-3 rounded-3xl border border-cyan-400/25 bg-[#133442]/85 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#FAF4EE]">
                Integración Mercado Pago (OAuth tipo Meta)
              </h3>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                  mercadoPagoConfigured
                    ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                    : "border-amber-400/40 bg-amber-500/15 text-amber-200"
                }`}
              >
                {mpConnection?.source === "oauth"
                  ? `OAuth conectado${mpConnection.connectedLabel ? `: ${mpConnection.connectedLabel}` : ""}`
                  : mercadoPagoConfigured
                    ? "Token directo activo"
                    : "Pendiente de autorización"}
              </span>
            </div>

            <p className="text-xs leading-relaxed text-[#C7D6DC]">
              {mpConnection?.source === "oauth"
                ? "La cuenta de Mercado Pago del dueño ya está autorizada con 1 clic: los cobros de la tienda entran directo a su cuenta."
                : mercadoPagoConfigured
                  ? "MERCADOPAGO_ACCESS_TOKEN está configurado: el checkout redirige al pago real y confirma stock automáticamente."
                  : "Enviá un link oficial a Nahuel para que autorice su Mercado Pago con 1 clic (sin pedirle clave ni tokens)."}
            </p>

            {/* Paso 1: Redirect URI + App Client ID/Secret */}
            <div className="space-y-2 rounded-2xl border border-white/10 bg-[#0B1F28]/75 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[#FAF4EE]">
                  1. Tu App de Desarrollador ({mpAppConfigured ? `Configurada (${mpAppClientIdMasked})` : "Falta Client ID / Secret"})
                </span>
                <button
                  type="button"
                  onClick={() => setShowMpAppForm((v) => !v)}
                  className="cursor-pointer text-[11px] font-bold text-cyan-300 hover:underline"
                >
                  {showMpAppForm
                    ? "Ocultar"
                    : mpAppConfigured
                      ? "Editar credenciales"
                      : "Cargar Client ID / Secret"}
                </button>
              </div>

              {mpRedirectUri && (
                <div className="space-y-1">
                  <span className="block text-[10px] text-[#94ADB7]">
                    Redirect URI para pegar una sola vez en tu App de Mercado Pago:
                  </span>
                  <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#07151C] px-2.5 py-1.5">
                    <code className="min-w-0 flex-1 truncate font-mono text-[10px] text-cyan-300">
                      {mpRedirectUri}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(mpRedirectUri);
                        setCopiedRedirect(true);
                        window.setTimeout(() => setCopiedRedirect(false), 2000);
                      }}
                      className="cursor-pointer rounded-md bg-cyan-500/20 px-2 py-0.5 text-[10px] font-bold text-cyan-200"
                    >
                      {copiedRedirect ? "Copiada ✓" : "Copiar"}
                    </button>
                  </div>
                </div>
              )}

              {(showMpAppForm || !mpAppConfigured) && (
                <form
                  onSubmit={(e) => void handleSaveMpAppCreds(e)}
                  className="grid gap-2 pt-1 sm:grid-cols-2"
                >
                  <input
                    type="text"
                    required
                    value={mpClientIdInput}
                    onChange={(e) => setMpClientIdInput(e.target.value)}
                    placeholder="Client ID (APP_ID de tu app MP)"
                    className="rounded-xl border border-white/15 bg-[#07151C] px-3 py-1.5 font-mono text-xs text-[#FAF4EE]"
                  />
                  <input
                    type="password"
                    required
                    value={mpClientSecretInput}
                    onChange={(e) => setMpClientSecretInput(e.target.value)}
                    placeholder="Client Secret"
                    className="rounded-xl border border-white/15 bg-[#07151C] px-3 py-1.5 font-mono text-xs text-[#FAF4EE]"
                  />
                  <button
                    type="submit"
                    disabled={mpLoading}
                    className="cursor-pointer rounded-xl bg-cyan-400 px-3 py-1.5 text-xs font-extrabold text-[#0B1F28] transition hover:brightness-105 disabled:opacity-50 sm:col-span-2"
                  >
                    {mpLoading ? "Guardando..." : "Guardar App de Mercado Pago"}
                  </button>
                </form>
              )}
            </div>

            {/* Paso 2: Generar y enviar link OAuth a Nahuel */}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={mpLoading}
                onClick={() => void handleGenerateMpLink(false)}
                className="cursor-pointer rounded-xl bg-[#F08A60] px-3.5 py-2 text-xs font-extrabold text-[#0B1F28] transition hover:bg-[#F5A07C] disabled:opacity-50"
              >
                {mpLoading ? "Generando..." : "Generar link para Nahuel"}
              </button>
              <button
                type="button"
                disabled={mpLoading}
                onClick={() => void handleGenerateMpLink(true)}
                className="cursor-pointer rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-bold text-emerald-100 transition hover:bg-emerald-500/25 disabled:opacity-50"
              >
                Enviar link por WhatsApp a {settings.adminName}
              </button>
              {mpConnection?.source === "oauth" && (
                <button
                  type="button"
                  disabled={mpLoading}
                  onClick={() => void handleDisconnectMpOAuth()}
                  className="cursor-pointer rounded-xl border border-rose-400/35 bg-rose-500/15 px-3 py-2 text-xs font-bold text-rose-200 transition hover:bg-rose-500/25 disabled:opacity-50"
                >
                  Desconectar OAuth
                </button>
              )}
            </div>

            {mpAuthUrl && (
              <div className="space-y-1.5 rounded-2xl border border-emerald-400/35 bg-emerald-500/10 p-3">
                <p className="text-[11px] font-bold text-emerald-100">
                  Link listo para enviarle a {settings.adminName}:
                </p>
                <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#0B1F28] px-2.5 py-1.5">
                  <code className="min-w-0 flex-1 truncate font-mono text-[10px] text-emerald-200">
                    {mpAuthUrl}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(mpAuthUrl);
                      setCopiedAuthUrl(true);
                      window.setTimeout(() => setCopiedAuthUrl(false), 2000);
                    }}
                    className="cursor-pointer rounded-lg bg-emerald-500/25 px-2.5 py-1 text-[11px] font-bold text-emerald-100"
                  >
                    {copiedAuthUrl ? "Copiado ✓" : "Copiar link"}
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-1 pt-1">
              <span className="block text-[10px] text-[#94ADB7]">
                Webhook automático de pagos:
              </span>
              <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#0B1F28] px-3 py-2">
                <code className="min-w-0 flex-1 truncate font-mono text-[11px] text-cyan-300">
                  {webhookPath}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(webhookPath);
                    setCopiedWebhook(true);
                    window.setTimeout(() => setCopiedWebhook(false), 2000);
                  }}
                  className="cursor-pointer rounded-lg bg-cyan-500/20 px-2.5 py-1 text-[11px] font-bold text-cyan-200"
                >
                  {copiedWebhook ? "Copiado ✓" : "Copiar"}
                </button>
              </div>
            </div>
          </section>

          <section className="space-y-3 rounded-3xl border border-white/10 bg-[#133442]/85 p-5">
            <h3 className="text-sm font-bold text-[#FAF4EE]">
              Tarifario en vivo: Unitario vs Por Mayor
            </h3>
            {catalog.length === 0 ? (
              <p className="text-xs text-[#94ADB7]">
                No hay productos en el catálogo.
              </p>
            ) : (
              <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                {catalog.map((item) => {
                  const wholesale = getWholesaleUnitPrice(item, settings);
                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0B1F28]/75 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-bold text-[#FAF4EE]">
                          {item.name}
                        </p>
                        <p className="text-[11px] text-[#94ADB7]">
                          Stock: {item.stockQuantity ?? (item.available ? 1 : 0)}{" "}
                          u. • {item.available ? "Disponible" : "Pausado"}
                        </p>
                      </div>
                      <div className="text-right font-mono">
                        <p className="font-bold text-[#F5A07C]">
                          ${item.price.toLocaleString("es-AR")} u.
                        </p>
                        <p className="text-[11px] font-bold text-cyan-300">
                          ${wholesale.toLocaleString("es-AR")} mayor
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
