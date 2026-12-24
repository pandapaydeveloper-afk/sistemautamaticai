"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useMemo, useRef, useState } from "react";
import { AndinoIntroSplash } from "@/components/AndinoIntroSplash";
import { AndinoLogo3D } from "@/components/AndinoLogo3D";
import { ClubAndinoShowcase } from "@/components/ClubAndinoShowcase";
import type {
  CatalogItem,
  ClubMember,
  MembershipTier,
  NahueSettings,
  StoreOrder,
} from "@/modules/ai/store";
import {
  calculateStoreQuote,
  getWholesaleUnitPrice,
  type StorePurchaseMode,
} from "@/modules/commerce/pricing";

interface CartEntry {
  catalogId: string;
  quantity: number;
  variant: string;
}

export function AndinoStorefront({
  initialSettings,
  initialCatalog,
  initialTiers,
  initialMembers,
  mercadoPagoConfigured,
}: {
  initialSettings: NahueSettings;
  initialCatalog: CatalogItem[];
  initialTiers: MembershipTier[];
  initialMembers: ClubMember[];
  mercadoPagoConfigured: boolean;
}) {
  const [step, setStep] = useState<"products" | "checkout" | "club">("products");
  const [introStage, setIntroStage] = useState<"spinning" | "docking" | "done">(
    "spinning",
  );
  const logoSlotRef = useRef<HTMLButtonElement | null>(null);
  const handleIntroStageChange = useCallback(
    (next: "spinning" | "docking" | "done") => setIntroStage(next),
    [],
  );
  const [purchaseMode, setPurchaseMode] =
    useState<StorePurchaseMode>("minorista");
  const [catalog, setCatalog] = useState<CatalogItem[]>(initialCatalog);
  const [selectedCategory, setSelectedCategory] = useState<string>("Todas");
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [variantByProduct, setVariantByProduct] = useState<
    Record<string, string>
  >({});
  const [addedToast, setAddedToast] = useState<string | null>(null);

  // Datos de envío y pago (Paso 2: Carrito y Checkout)
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [shippingAddress, setShippingAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [promoCode, setPromoCode] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<
    "mercadopago" | "transferencia"
  >("mercadopago");

  const [submitting, setSubmitting] = useState(false);
  const [approvingSim, setApprovingSim] = useState(false);
  const [copiedAlias, setCopiedAlias] = useState(false);
  const [orderResult, setOrderResult] = useState<StoreOrder | null>(null);
  const [storeAlert, setStoreAlert] = useState<{
    tone: "ok" | "warn";
    text: string;
  } | null>(null);

  const categories = useMemo(() => {
    const unique = Array.from(
      new Set(catalog.map((c) => c.category.trim()).filter(Boolean)),
    );
    return ["Todas", ...unique];
  }, [catalog]);

  const visibleCatalog = useMemo(() => {
    if (selectedCategory === "Todas") return catalog;
    return catalog.filter((c) => c.category === selectedCategory);
  }, [catalog, selectedCategory]);

  const quote = useMemo(
    () =>
      calculateStoreQuote({
        items: cart,
        catalog,
        settings: initialSettings,
        membershipTiers: initialTiers,
        clubMembers: initialMembers,
        promoCode,
        customerPhone,
        paymentMethod,
        purchaseMode,
      }),
    [
      cart,
      catalog,
      initialSettings,
      initialTiers,
      initialMembers,
      promoCode,
      customerPhone,
      paymentMethod,
      purchaseMode,
    ],
  );

  async function refreshStore() {
    const res = await fetch("/api/store");
    if (!res.ok) return;
    const data = (await res.json()) as { catalog?: CatalogItem[] };
    if (data.catalog) setCatalog(data.catalog);
  }

  function addToCart(item: CatalogItem, quantityToAdd = 1) {
    const variant = variantByProduct[item.id] ?? "Talle 57 cm";
    setCart((prev) => {
      const existing = prev.find(
        (c) => c.catalogId === item.id && c.variant === variant,
      );
      if (existing) {
        return prev.map((c) =>
          c.catalogId === item.id && c.variant === variant
            ? { ...c, quantity: c.quantity + quantityToAdd }
            : c,
        );
      }
      return [...prev, { catalogId: item.id, quantity: quantityToAdd, variant }];
    });
    setOrderResult(null);
    setStoreAlert(null);
    setAddedToast(
      `${quantityToAdd}x ${item.name} (${variant}) agregado al carrito.`,
    );
  }

  function updateCartQty(catalogId: string, variant: string, delta: number) {
    setCart((prev) =>
      prev
        .map((c) =>
          c.catalogId === catalogId && c.variant === variant
            ? { ...c, quantity: c.quantity + delta }
            : c,
        )
        .filter((c) => c.quantity > 0),
    );
  }

  async function handleCheckout(e: React.FormEvent) {
    e.preventDefault();
    if (cart.length === 0 || submitting || quote.errors.length > 0) return;
    setSubmitting(true);
    setStoreAlert(null);

    try {
      const res = await fetch("/api/store/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName,
          customerPhone,
          customerEmail,
          shippingAddress,
          notes,
          items: cart,
          promoCode: promoCode.trim() || null,
          paymentMethod,
          purchaseMode,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        order?: StoreOrder;
        redirectUrl?: string | null;
      };

      if (!res.ok || !data.order) {
        setStoreAlert({
          tone: "warn",
          text: data.error || "No se pudo procesar el pedido.",
        });
        return;
      }

      setOrderResult(data.order);
      setCart([]);

      if (data.redirectUrl) {
        window.location.href = data.redirectUrl;
        return;
      }

      setStoreAlert({
        tone: "ok",
        text: `Pedido ${data.order.orderNumber} generado correctamente.`,
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleApproveSimulatedPayment() {
    if (!orderResult || approvingSim) return;
    setApprovingSim(true);
    try {
      const res = await fetch("/api/store/checkout", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderIdOrNumber: orderResult.id,
          action: "simulate_approve",
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        order?: StoreOrder;
        error?: string;
      };
      if (res.ok && data.order) {
        setOrderResult(data.order);
        setStoreAlert({
          tone: "ok",
          text: `Pago aprobado en ${data.order.orderNumber}: el stock del catálogo se descontó en vivo.`,
        });
        void refreshStore();
      } else {
        setStoreAlert({
          tone: "warn",
          text: data.error || "No se pudo aprobar el pago simulado.",
        });
      }
    } finally {
      setApprovingSim(false);
    }
  }

  const totalItemsInCart = cart.reduce((acc, c) => acc + c.quantity, 0);

  return (
    <div className="mx-auto max-w-6xl space-y-7 px-4 pt-6 pb-24 sm:py-9 sm:pb-28">
      <AndinoIntroSplash
        targetRef={logoSlotRef}
        onStageChange={handleIntroStageChange}
      />

      {/* Cabecera abierta sin recuadro, con tipografía fina y editorial */}
      <header className="flex flex-wrap items-center justify-between gap-5 border-b border-white/10 pb-5">
        <div className="flex items-center gap-4">
          <button
            ref={logoSlotRef}
            type="button"
            onClick={() => setStep("products")}
            className={`cursor-pointer text-left transition-opacity duration-150 ${
              introStage === "done" ? "opacity-100" : "opacity-0"
            }`}
          >
            <AndinoLogo3D size="sm" priority />
          </button>
          <div className="space-y-1">
            <div className="flex flex-wrap items-baseline gap-2.5">
              <h1 className="text-2xl font-light tracking-[0.06em] text-[#FAF4EE] sm:text-3xl">
                {initialSettings.businessName}
              </h1>
              <span className="text-[10px] font-medium tracking-[0.24em] text-[#F5A07C]/90 uppercase sm:text-[11px]">
                Tienda Oficial
              </span>
            </div>
            <p className="max-w-xl text-xs font-light tracking-wide text-[#B8CDD6]">
              {purchaseMode === "mayorista"
                ? initialSettings.wholesaleHeadline
                : initialSettings.storeHeadline}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {initialSettings.clubEnabled && (
            <button
              type="button"
              onClick={() => setStep(step === "club" ? "products" : "club")}
              className={`btn-gold-premium inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#FFF5C8] px-4 py-2 text-xs font-black tracking-[0.08em] uppercase transition duration-200 hover:scale-[1.04] active:scale-[0.98] ${
                step === "club"
                  ? "ring-2 ring-white ring-offset-2 ring-offset-[#07151C]"
                  : ""
              }`}
            >
              <span className="relative z-10 inline-flex items-center gap-1.5">
                <span className="text-[13px] leading-none">♛</span>
                <span>Suscripciones VIP</span>
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setStep("checkout")}
            className={`cursor-pointer rounded-full border px-4 py-1.5 text-xs font-semibold tracking-wide transition duration-200 ${
              step === "checkout"
                ? "border-[#F08A60] bg-[#F08A60] text-[#0B1F28]"
                : totalItemsInCart > 0
                  ? "border-[#F08A60] bg-[#F08A60] text-[#0B1F28] shadow-[0_6px_18px_rgba(240,138,96,0.35)]"
                  : "border-white/15 bg-[#133442]/85 text-[#FAF4EE] hover:bg-[#173d4d]"
            }`}
          >
            Carrito ({totalItemsInCart})
            {totalItemsInCart > 0
              ? ` • $${quote.subtotalArs.toLocaleString("es-AR")}`
              : ""}
          </button>
          <Link
            href="/panel"
            className="rounded-full border border-white/15 bg-[#133442]/85 px-3.5 py-1.5 text-xs font-medium tracking-wide text-[#C7D6DC] transition hover:border-white/30 hover:text-white"
          >
            Panel →
          </Link>
        </div>
      </header>

      {!initialSettings.storeEnabled ? (
        <div className="rounded-3xl border border-amber-400/35 bg-amber-500/10 p-8 text-center">
          <p className="text-base font-bold text-[#FAF4EE]">
            La tienda online está pausada temporalmente desde el panel.
          </p>
          <p className="mt-1 text-xs text-[#C7D6DC]">
            Podés activar nuevamente la vidriera desde /panel → Tienda &amp; Club
            Andino, o escribir por WhatsApp a{" "}
            <strong className="text-[#F5A07C]">
              {initialSettings.escalationContact}
            </strong>
            .
          </p>
        </div>
      ) : (
        <div key={step} className="store-step-enter">
          {/* PASO 1: PANTALLA PRINCIPAL CON APARTADO PRECIO UNITARIO vs POR MAYOR */}
          {step === "products" && (
            <section className="space-y-5">
              {/* Selector de modalidad de compra: Precio Unitario vs Al Por Mayor */}
              {initialSettings.wholesaleEnabled && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setPurchaseMode("minorista")}
                    className={`cursor-pointer rounded-3xl border p-4 text-left transition ${
                      purchaseMode === "minorista"
                        ? "border-[#F08A60] bg-[#173D4D] shadow-[0_12px_30px_rgba(240,138,96,0.2)]"
                        : "border-white/10 bg-[#133442]/70 opacity-80 hover:opacity-100"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-black text-[#FAF4EE]">
                        Precio Unitario (Minorista)
                      </span>
                      <span className="rounded-full bg-[#F08A60]/20 px-2.5 py-0.5 text-[10px] font-extrabold text-[#F5A07C]">
                        Desde 1 unidad
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#C7D6DC]">
                      Comprá por unidad para vos o regalo. Aplica descuentos del
                      Club Andino y {initialSettings.transferDiscountPercent}% OFF
                      por transferencia.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPurchaseMode("mayorista")}
                    className={`cursor-pointer rounded-3xl border p-4 text-left transition ${
                      purchaseMode === "mayorista"
                        ? "border-cyan-400 bg-[#133D4C] shadow-[0_12px_30px_rgba(34,211,238,0.2)]"
                        : "border-white/10 bg-[#133442]/70 opacity-80 hover:opacity-100"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-black text-[#FAF4EE]">
                        Venta al Por Mayor
                      </span>
                      <span className="rounded-full bg-cyan-500/20 px-2.5 py-0.5 text-[10px] font-extrabold text-cyan-200">
                        Mínimo {initialSettings.wholesaleMinUnits} u. • Hasta{" "}
                        {initialSettings.wholesaleDiscountPercent}% OFF
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#C7D6DC]">
                      {initialSettings.wholesaleHeadline}
                    </p>
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-1.5">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
                        selectedCategory === cat
                          ? "border-[#F08A60] bg-[#F08A60] text-[#0B1F28]"
                          : "border-white/15 bg-[#133442]/80 text-[#C7D6DC] hover:border-[#F08A60]/45"
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
                <span className="text-xs text-[#A9C0C9]">
                  {purchaseMode === "mayorista"
                    ? `Lista Mayorista activa (mínimo ${initialSettings.wholesaleMinUnits} sombreros surtidos)`
                    : initialSettings.transferDiscountPercent > 0
                      ? `Mercado Pago en cuotas • ${initialSettings.transferDiscountPercent}% OFF transferencia`
                      : "Mercado Pago y transferencias"}
                </span>
              </div>

              {addedToast && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-400/35 bg-emerald-500/15 px-4 py-2.5 text-xs text-emerald-100">
                  <span>
                    ✓ {addedToast}
                    {purchaseMode === "mayorista" &&
                    quote.missingWholesaleUnits > 0
                      ? ` (Te faltan ${quote.missingWholesaleUnits} u. para habilitar el pedido mayorista)`
                      : ""}
                  </span>
                  <button
                    type="button"
                    onClick={() => setStep("checkout")}
                    className="cursor-pointer rounded-xl bg-emerald-400 px-3 py-1 text-xs font-extrabold text-[#06181F] hover:bg-emerald-300"
                  >
                    Ir al carrito y envío →
                  </button>
                </div>
              )}

              {visibleCatalog.length === 0 ? (
                <div className="space-y-3 rounded-3xl border border-dashed border-white/15 bg-[#133442]/55 p-10 text-center">
                  <p className="text-sm font-bold text-[#FAF4EE]">
                    Todavía no hay modelos cargados en la vidriera.
                  </p>
                  <p className="text-xs text-[#A9C0C9]">
                    Cargá sombreros desde{" "}
                    <Link href="/panel" className="text-[#F5A07C] underline">
                      /panel → Catálogo
                    </Link>{" "}
                    y aparecen acá al instante.
                  </p>
                </div>
              ) : (
                <div
                  key={purchaseMode}
                  className="store-mode-swap grid gap-5 sm:grid-cols-2 lg:grid-cols-3"
                >
                  {visibleCatalog.map((item) => {
                    const stock =
                      typeof item.stockQuantity === "number"
                        ? item.stockQuantity
                        : item.available
                          ? 1
                          : 0;
                    const outOfStock = !item.available || stock <= 0;
                    const chosenVariant =
                      variantByProduct[item.id] ?? "Talle 57 cm";
                    const wholesalePrice = getWholesaleUnitPrice(
                      item,
                      initialSettings,
                    );
                    const displayedPrice =
                      purchaseMode === "mayorista"
                        ? wholesalePrice
                        : item.price;

                    return (
                      <article
                        key={item.id}
                        className="group flex flex-col overflow-hidden rounded-3xl border border-white/12 bg-[#133442]/88 shadow-[0_14px_40px_rgba(0,0,0,0.28)] transition hover:-translate-y-0.5 hover:border-[#F08A60]/55"
                      >
                        <div className="relative aspect-[4/3] w-full overflow-hidden bg-gradient-to-br from-[#173d4d] to-[#08171E]">
                          {item.imageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={item.imageUrl}
                              alt={item.name}
                              loading="lazy"
                              decoding="async"
                              className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                            />
                          ) : (
                            <div className="flex h-full w-full flex-col items-center justify-center gap-1 p-4 text-center text-[#8FB0BC]">
                              <span className="text-3xl">🎩</span>
                              <span className="text-xs font-semibold">
                                {item.category}
                              </span>
                            </div>
                          )}
                          <span className="absolute top-3 left-3 rounded-full border border-white/15 bg-[#0B1F28]/85 px-2.5 py-0.5 text-[10px] font-bold text-[#FAF4EE]">
                            {item.category}
                          </span>
                          <span
                            className={`absolute top-3 right-3 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${
                              outOfStock
                                ? "border-rose-400/45 bg-rose-500/25 text-rose-100"
                                : "border-emerald-400/45 bg-emerald-500/25 text-emerald-100"
                            }`}
                          >
                            {outOfStock ? "Sin stock" : `Stock: ${stock} u.`}
                          </span>
                        </div>

                        <div className="flex flex-1 flex-col justify-between gap-4 p-5">
                          <div className="space-y-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <h2 className="text-base font-extrabold text-[#FAF4EE]">
                                {item.name}
                              </h2>
                              <div className="shrink-0 text-right">
                                {purchaseMode === "mayorista" && (
                                  <p className="font-mono text-[11px] text-[#94ADB7] line-through">
                                    ${item.price.toLocaleString("es-AR")}
                                  </p>
                                )}
                                <span
                                  className={`font-mono text-lg font-black ${
                                    purchaseMode === "mayorista"
                                      ? "text-cyan-300"
                                      : "text-[#F08A60]"
                                  }`}
                                >
                                  ${displayedPrice.toLocaleString("es-AR")}
                                </span>
                                {purchaseMode === "mayorista" && (
                                  <p className="text-[10px] font-bold text-cyan-200">
                                    c/u por mayor
                                  </p>
                                )}
                              </div>
                            </div>
                            {item.specs && (
                              <p className="text-[11px] font-semibold text-[#F5A07C]">
                                {item.specs}
                              </p>
                            )}
                            {item.description && (
                              <p className="text-xs leading-relaxed text-[#C7D6DC]">
                                {item.description}
                              </p>
                            )}
                          </div>

                          <div className="space-y-2.5 border-t border-white/10 pt-3">
                            <div className="flex items-center gap-2">
                              <label className="text-[11px] text-[#94ADB7]">
                                Talle:
                              </label>
                              <select
                                value={chosenVariant}
                                onChange={(e) =>
                                  setVariantByProduct((prev) => ({
                                    ...prev,
                                    [item.id]: e.target.value,
                                  }))
                                }
                                className="flex-1 rounded-xl border border-white/15 bg-[#0B1F28] px-2.5 py-1.5 text-xs text-[#FAF4EE]"
                              >
                                <option value="Talle 55 cm">55 cm (S)</option>
                                <option value="Talle 57 cm">57 cm (M)</option>
                                <option value="Talle 59 cm">59 cm (L)</option>
                                <option value="Talle 61 cm">61 cm (XL)</option>
                              </select>
                            </div>

                            {purchaseMode === "mayorista" ? (
                              <div className="grid grid-cols-3 gap-1.5">
                                <button
                                  type="button"
                                  disabled={outOfStock}
                                  onClick={() => addToCart(item, 1)}
                                  className="cursor-pointer rounded-xl bg-cyan-400 px-2 py-2.5 text-xs font-extrabold text-[#06181F] transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-[#8CA4AE]"
                                >
                                  +1 u.
                                </button>
                                <button
                                  type="button"
                                  disabled={outOfStock || stock < 3}
                                  onClick={() => addToCart(item, 3)}
                                  className="cursor-pointer rounded-xl border border-cyan-400/50 bg-cyan-500/15 px-2 py-2.5 text-xs font-extrabold text-cyan-200 transition hover:bg-cyan-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                  +3 u.
                                </button>
                                <button
                                  type="button"
                                  disabled={outOfStock || stock < 5}
                                  onClick={() => addToCart(item, 5)}
                                  className="cursor-pointer rounded-xl border border-cyan-400/50 bg-cyan-500/15 px-2 py-2.5 text-xs font-extrabold text-cyan-200 transition hover:bg-cyan-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                  +5 u.
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={outOfStock}
                                onClick={() => addToCart(item, 1)}
                                className="w-full cursor-pointer rounded-xl bg-[#F08A60] px-4 py-2.5 text-xs font-extrabold text-[#0B1F28] transition hover:bg-[#F5A07C] disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-[#8CA4AE]"
                              >
                                {outOfStock
                                  ? "Sin stock disponible"
                                  : "+ Agregar al carrito"}
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}

              {/* Video mejorado en Full HD 1080p de clientes reales que ya compraron en Andino */}
              <section className="mt-8 grid items-center gap-6 rounded-3xl border border-[#F08A60]/30 bg-gradient-to-br from-[#133442]/95 via-[#0F2A36]/95 to-[#0B1F28]/98 p-6 shadow-[0_24px_60px_rgba(0,0,0,0.45)] lg:grid-cols-12 sm:p-8">
                <div className="flex justify-center lg:col-span-5">
                  <div className="relative w-full max-w-[300px] overflow-hidden rounded-[28px] border border-[#F08A60]/45 bg-[#07151C] shadow-[0_20px_50px_rgba(0,0,0,0.65)]">
                    <div className="flex items-center justify-between border-b border-white/10 bg-[#0B1F28]/90 px-3.5 py-2 text-[10px]">
                      <span className="font-bold tracking-wider text-[#F5A07C] uppercase">
                        ✦ Clientes reales
                      </span>
                      <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 font-mono font-bold text-emerald-200">
                        HD 1080p
                      </span>
                    </div>
                    <video
                      src="/videos/andino-clientes-hd.mp4"
                      poster="/videos/andino-clientes-poster.jpg"
                      controls
                      playsInline
                      preload="none"
                      className="aspect-[9/16] w-full bg-[#07151C] object-cover"
                    >
                      Tu navegador no soporta reproducción de video HTML5.
                    </video>
                  </div>
                </div>

                <div className="space-y-4 lg:col-span-7">
                  <div className="space-y-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 text-[10px] font-extrabold tracking-widest text-emerald-200 uppercase">
                      +60 clientes y entregas comprobadas • {initialSettings.instagramHandle || "@andino.jujuy"}
                    </span>
                    <h2 className="text-xl font-light tracking-wide text-[#FAF4EE] sm:text-2xl">
                      De nuestro taller a escuelas, ballets y sombrererías de todo el país
                    </h2>
                    <p className="text-xs leading-relaxed text-[#D7E2E6] sm:text-sm">
                      Mirá las entregas reales, los mensajes de quienes ya recibieron sus sombreros y campanas de fieltro, y cómo cerramos el año con los estantes vacíos gracias a su confianza. Video remasterizado en <strong className="text-[#FAF4EE]">Full HD 1080×1920</strong> para que aprecies cada detalle.
                    </p>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-2xl border border-white/10 bg-[#0B1F28]/75 p-3.5 text-xs">
                      <p className="font-bold text-[#F5A07C]">
                        &ldquo;Llegaron!!!! Están bellísimos 😍&rdquo;
                      </p>
                      <p className="mt-1 text-[11px] leading-relaxed text-[#C7D6DC]">
                        &ldquo;Espectacular trabajo, seguramente volveremos a comprarles&rdquo; — Pedido recibido en mesa completa.
                      </p>
                    </div>
                    <div className="rounded-2xl border border-white/10 bg-[#0B1F28]/75 p-3.5 text-xs">
                      <p className="font-bold text-cyan-200">
                        Ballets y pedidos de hasta 44 sombreros
                      </p>
                      <p className="mt-1 text-[11px] leading-relaxed text-[#C7D6DC]">
                        Escuela de Folklore de Añelo, Ballet Bombo Legüero de Dolores y talleres de sombrerería.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <a
                      href="https://www.instagram.com/andino.jujuy/reel/DgkPPZlJpM9/"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 rounded-xl border border-pink-400/40 bg-pink-500/15 px-4 py-2 text-xs font-bold text-[#FAF4EE] transition hover:bg-pink-500/25"
                    >
                      <span>Ver Reel original en Instagram ↗</span>
                    </a>
                    {initialSettings.wholesaleEnabled && (
                      <button
                        type="button"
                        onClick={() => {
                          setPurchaseMode("mayorista");
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                        className="cursor-pointer rounded-xl bg-gradient-to-r from-[#F08A60] to-[#F5A07C] px-4 py-2 text-xs font-extrabold text-[#0B1F28] transition hover:brightness-105"
                      >
                        Cotizar pedido mayorista →
                      </button>
                    )}
                  </div>
                </div>
              </section>

              {/* Sección Quiénes somos — Identidad real de @andino.jujuy debajo de los productos */}
              <section className="mt-8 space-y-5 rounded-3xl border border-white/12 bg-[#133442]/92 p-6 sm:p-8">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-5">
                  <div className="max-w-2xl space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F08A60]/40 bg-[#F08A60]/15 px-3 py-1 text-[10px] font-extrabold tracking-widest text-[#F5A07C] uppercase">
                        Quiénes somos • Regionales del Norte 🇦🇷
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/40 bg-sky-500/15 px-2.5 py-1 text-[10px] font-bold text-sky-200">
                        ✓ Cuenta verificada {initialSettings.instagramHandle || "@andino.jujuy"}
                      </span>
                    </div>
                    <h2 className="text-xl font-light tracking-wide text-[#FAF4EE] sm:text-2xl">
                      {initialSettings.businessName} Jujuy — Tradición y calidad en cada pieza
                    </h2>
                    <p className="text-xs leading-relaxed text-[#D7E2E6] sm:text-sm">
                      {initialSettings.aboutUsText}
                    </p>
                  </div>

                  {initialSettings.instagramUrl && (
                    <a
                      href={initialSettings.instagramUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex shrink-0 items-center gap-2 rounded-2xl border border-pink-400/40 bg-gradient-to-r from-pink-500/20 via-[#F08A60]/20 to-amber-400/20 px-4 py-2.5 text-xs font-bold text-[#FAF4EE] transition hover:border-pink-300/70 hover:brightness-110"
                    >
                      <svg
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                        className="h-4 w-4 fill-none stroke-current"
                        strokeWidth="2"
                      >
                        <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
                        <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                        <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
                      </svg>
                      <span>Ver {initialSettings.instagramHandle || "@andino.jujuy"} ↗</span>
                    </a>
                  )}
                </div>

                <div className="grid gap-3.5 md:grid-cols-3">
                  <div className="rounded-2xl border border-white/10 bg-[#0B1F28]/70 p-4">
                    <p className="text-[11px] font-extrabold tracking-wider text-[#F5A07C] uppercase">
                      Materias Primas Oficiales
                    </p>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#C7D6DC]">
                      Fieltros y sombreros terminados en <strong className="text-[#FAF4EE]">100% lana de oveja (200 g)</strong> y <strong className="text-[#FAF4EE]">pelo de conejo (180 g)</strong>, elegidos por durabilidad, estructura y terminación artesanal.
                    </p>
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-[#0B1F28]/70 p-4">
                    <p className="text-[11px] font-extrabold tracking-wider text-cyan-200 uppercase">
                      Oficio del Sombrerero
                    </p>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#C7D6DC]">
                      Proceso tradicional paso a paso (<strong className="text-[#FAF4EE]">01 Vapor · 02 Horma · 03 Film · 04 Presión</strong>) desde Jujuy y Purmamarca, cuidando cada ala y copa.
                    </p>
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-[#0B1F28]/70 p-4">
                    <p className="text-[11px] font-extrabold tracking-wider text-emerald-200 uppercase">
                      Desde Argentina al Mundo
                    </p>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#C7D6DC]">
                      Más de <strong className="text-[#FAF4EE]">60 clientes mayoristas</strong> y emprendedores nos eligen. Sin mínimos imposibles, con envíos a todo el país y consultas por exportación.
                    </p>
                  </div>
                </div>
              </section>
            </section>
          )}

          {/* PASO 2: DETALLES DEL CARRITO, ENVÍO Y PAGO CON MERCADO PAGO / TRANSFERENCIA */}
          {step === "checkout" && (
            <section className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setStep("products")}
                  className="cursor-pointer rounded-xl border border-white/15 bg-[#133442] px-4 py-2 text-xs font-bold text-[#FAF4EE] transition hover:border-[#F08A60]/50"
                >
                  ← Seguir viendo sombreros
                </button>
                <div className="flex flex-wrap items-center gap-2">
                  {initialSettings.wholesaleEnabled && (
                    <span
                      className={`rounded-full border px-3 py-1 text-[11px] font-bold ${
                        purchaseMode === "mayorista"
                          ? "border-cyan-400/45 bg-cyan-500/20 text-cyan-100"
                          : "border-[#F08A60]/45 bg-[#F08A60]/15 text-[#F5A07C]"
                      }`}
                    >
                      {purchaseMode === "mayorista"
                        ? "Pedido Mayorista"
                        : "Pedido Precio Unitario"}
                    </span>
                  )}
                  <span className="rounded-full border border-cyan-400/35 bg-cyan-500/15 px-3 py-1 text-[11px] font-bold text-cyan-200">
                    {mercadoPagoConfigured
                      ? "Checkout Mercado Pago Live"
                      : "Simulador Mercado Pago Local"}
                  </span>
                </div>
              </div>

              {storeAlert && (
                <p
                  className={`rounded-2xl border px-4 py-3 text-xs font-semibold ${
                    storeAlert.tone === "ok"
                      ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-100"
                      : "border-rose-400/35 bg-rose-500/15 text-rose-100"
                  }`}
                >
                  {storeAlert.text}
                </p>
              )}

              {orderResult ? (
                <div className="mx-auto max-w-xl space-y-4 rounded-3xl border border-emerald-400/35 bg-[#133442]/92 p-6 text-xs shadow-[0_20px_50px_rgba(0,0,0,0.4)]">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-[11px] text-[#A9C0C9]">
                        Pedido confirmado en sistema (
                        {orderResult.purchaseMode === "mayorista"
                          ? "Por Mayor"
                          : "Minorista"}
                        )
                      </p>
                      <span className="font-mono text-lg font-black text-[#F5A07C]">
                        {orderResult.orderNumber}
                      </span>
                    </div>
                    <span
                      className={`rounded-full px-3 py-1 text-[11px] font-extrabold uppercase ${
                        orderResult.status === "pagado"
                          ? "bg-emerald-500/25 text-emerald-200"
                          : "bg-amber-500/25 text-amber-200"
                      }`}
                    >
                      {orderResult.status}
                    </span>
                  </div>

                  <div className="space-y-1.5 rounded-2xl border border-white/10 bg-[#0B1F28]/80 p-4">
                    <p className="text-[#FAF4EE]">
                      Cliente: <strong>{orderResult.customerName}</strong> (
                      {orderResult.customerPhone})
                    </p>
                    {orderResult.shippingAddress && (
                      <p className="text-[#C7D6DC]">
                        Envío a: {orderResult.shippingAddress}
                      </p>
                    )}
                    <p className="text-[#FAF4EE]">
                      Total:{" "}
                      <strong className="font-mono text-base text-[#F08A60]">
                        ${orderResult.totalArs.toLocaleString("es-AR")}
                      </strong>{" "}
                      ({orderResult.paymentMethod === "mercadopago"
                        ? "Mercado Pago"
                        : "Transferencia"}
                      )
                    </p>
                    {orderResult.appliedCode && (
                      <p className="text-emerald-300">
                        Beneficio aplicado ({orderResult.appliedCode}): -$
                        {orderResult.memberDiscountArs.toLocaleString("es-AR")}
                      </p>
                    )}
                  </div>

                  {orderResult.paymentMethod === "transferencia" && (
                    <div className="space-y-2 rounded-2xl border border-emerald-400/35 bg-emerald-500/10 p-4">
                      <p className="font-bold text-emerald-200">
                        Datos para transferir (${orderResult.totalArs.toLocaleString("es-AR")}):
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-mono text-sm font-black text-[#FAF4EE]">
                            Alias/CBU: {initialSettings.transferAlias}
                          </p>
                          <p className="text-[11px] text-[#C7D6DC]">
                            Titular: {initialSettings.transferHolder}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(
                              initialSettings.transferAlias,
                            );
                            setCopiedAlias(true);
                            window.setTimeout(() => setCopiedAlias(false), 2000);
                          }}
                          className="cursor-pointer rounded-xl border border-emerald-400/45 bg-emerald-500/20 px-3 py-1.5 text-[11px] font-bold text-emerald-100"
                        >
                          {copiedAlias ? "Copiado ✓" : "Copiar Alias"}
                        </button>
                      </div>
                      <a
                        href={`https://wa.me/${initialSettings.escalationContact.replace(/\D/g, "")}?text=${encodeURIComponent(
                          `Hola! Realicé el pedido ${orderResult.orderNumber} por $${orderResult.totalArs.toLocaleString("es-AR")} vía transferencia. Te adjunto el comprobante.`,
                        )}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-block rounded-xl bg-emerald-500/25 px-3 py-1.5 text-[11px] font-bold text-emerald-100 hover:bg-emerald-500/35"
                      >
                        Enviar comprobante por WhatsApp →
                      </a>
                    </div>
                  )}

                  {orderResult.status !== "pagado" &&
                    orderResult.paymentProvider !== "mercadopago_live" && (
                      <button
                        type="button"
                        disabled={approvingSim}
                        onClick={() => void handleApproveSimulatedPayment()}
                        className="w-full cursor-pointer rounded-xl bg-emerald-500 px-4 py-3 text-xs font-extrabold text-[#06181F] transition hover:bg-emerald-400 disabled:opacity-50"
                      >
                        {approvingSim
                          ? "Confirmando..."
                          : orderResult.paymentMethod === "mercadopago"
                            ? "Simular pago aprobado en Mercado Pago ✓"
                            : "Simular transferencia acreditada ✓"}
                      </button>
                    )}

                  <button
                    type="button"
                    onClick={() => {
                      setOrderResult(null);
                      setStoreAlert(null);
                      setStep("products");
                    }}
                    className="w-full cursor-pointer rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-[#FAF4EE]"
                  >
                    Volver a los sombreros
                  </button>
                </div>
              ) : cart.length === 0 ? (
                <div className="mx-auto max-w-lg space-y-4 rounded-3xl border border-dashed border-white/15 bg-[#133442]/65 p-8 text-center">
                  <p className="text-base font-bold text-[#FAF4EE]">
                    Tu carrito está vacío
                  </p>
                  <p className="text-xs text-[#A9C0C9]">
                    Elegí primero el sombrero y talle que querés llevar y luego
                    cargamos los datos de envío y pago.
                  </p>
                  <button
                    type="button"
                    onClick={() => setStep("products")}
                    className="cursor-pointer rounded-xl bg-[#F08A60] px-5 py-2.5 text-xs font-extrabold text-[#0B1F28]"
                  >
                    Ver catálogo de sombreros
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={handleCheckout}
                  className="grid gap-6 lg:grid-cols-12"
                >
                  {/* Columna izquierda: Resumen de productos + Datos de envío */}
                  <div className="space-y-5 lg:col-span-7">
                    <div className="space-y-3 rounded-3xl border border-white/10 bg-[#133442]/88 p-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="text-base font-black text-[#FAF4EE]">
                          1. Productos en tu carrito ({totalItemsInCart} u.)
                        </h2>
                        {initialSettings.wholesaleEnabled && (
                          <button
                            type="button"
                            onClick={() =>
                              setPurchaseMode(
                                purchaseMode === "mayorista"
                                  ? "minorista"
                                  : "mayorista",
                              )
                            }
                            className="cursor-pointer text-[11px] font-bold text-cyan-300 hover:underline"
                          >
                            Cambiar a{" "}
                            {purchaseMode === "mayorista"
                              ? "Precio Unitario"
                              : "Por Mayor"}
                          </button>
                        )}
                      </div>

                      {quote.errors.length > 0 && (
                        <div className="rounded-2xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-2.5 text-xs text-amber-100">
                          {quote.errors[0]}
                        </div>
                      )}

                      <div className="space-y-2.5">
                        {quote.validItems.map((line) => (
                          <div
                            key={`${line.catalogId}-${line.variant ?? ""}`}
                            className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0B1F28]/75 px-4 py-3 text-xs"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-bold text-[#FAF4EE]">
                                {line.name}
                              </p>
                              <p className="text-[11px] text-[#94ADB7]">
                                {line.variant} • $
                                {line.unitPrice.toLocaleString("es-AR")} c/u
                                {purchaseMode === "mayorista"
                                  ? " (tarifa mayorista)"
                                  : ""}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  updateCartQty(
                                    line.catalogId,
                                    line.variant ?? "Talle 57 cm",
                                    -1,
                                  )
                                }
                                className="h-7 w-7 cursor-pointer rounded-lg bg-white/10 font-bold text-white"
                              >
                                −
                              </button>
                              <span className="w-6 text-center font-mono font-bold text-[#FAF4EE]">
                                {line.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  updateCartQty(
                                    line.catalogId,
                                    line.variant ?? "Talle 57 cm",
                                    1,
                                  )
                                }
                                className="h-7 w-7 cursor-pointer rounded-lg bg-white/10 font-bold text-white"
                              >
                                +
                              </button>
                              <span className="ml-2 font-mono font-bold text-[#F5A07C]">
                                ${line.lineTotal.toLocaleString("es-AR")}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-3 rounded-3xl border border-white/10 bg-[#133442]/88 p-5">
                      <h2 className="text-base font-black text-[#FAF4EE]">
                        2. Datos de contacto y envío
                      </h2>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <input
                          type="text"
                          required
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          placeholder="Tu nombre y apellido"
                          className="rounded-xl border border-white/15 bg-[#0B1F28]/85 px-3 py-2.5 text-xs text-[#FAF4EE]"
                        />
                        <input
                          type="text"
                          required
                          value={customerPhone}
                          onChange={(e) => setCustomerPhone(e.target.value)}
                          placeholder="Tu WhatsApp (ej: +549388...)"
                          className="rounded-xl border border-white/15 bg-[#0B1F28]/85 px-3 py-2.5 font-mono text-xs text-[#FAF4EE]"
                        />
                      </div>
                      <input
                        type="email"
                        value={customerEmail}
                        onChange={(e) => setCustomerEmail(e.target.value)}
                        placeholder="Email (opcional, para comprobante Mercado Pago)"
                        className="w-full rounded-xl border border-white/15 bg-[#0B1F28]/85 px-3 py-2.5 text-xs text-[#FAF4EE]"
                      />
                      <input
                        type="text"
                        required
                        value={shippingAddress}
                        onChange={(e) => setShippingAddress(e.target.value)}
                        placeholder="Dirección completa, localidad y provincia para el envío"
                        className="w-full rounded-xl border border-white/15 bg-[#0B1F28]/85 px-3 py-2.5 text-xs text-[#FAF4EE]"
                      />
                      <textarea
                        rows={2}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder={
                          purchaseMode === "mayorista"
                            ? "Nombre de comercio / CUIT o surtido de talles (opcional)"
                            : "Indicaciones para la entrega o aclaración de talle (opcional)"
                        }
                        className="w-full rounded-xl border border-white/15 bg-[#0B1F28]/85 px-3 py-2.5 text-xs text-[#FAF4EE]"
                      />
                    </div>
                  </div>

                  {/* Columna derecha: Beneficios + Mercado Pago / Transferencia + Total */}
                  <div className="space-y-4 rounded-3xl border border-[#F08A60]/35 bg-[#133442]/92 p-5 lg:col-span-5">
                    <h2 className="text-base font-black text-[#FAF4EE]">
                      3. Pago con Mercado Pago o Transferencia
                    </h2>

                    {purchaseMode === "minorista" &&
                      initialSettings.clubEnabled && (
                        <div className="space-y-1.5">
                          <label className="block text-[11px] font-semibold text-[#D9BEFF]">
                            Código Club Andino / Afiliado (opcional)
                          </label>
                          <input
                            type="text"
                            value={promoCode}
                            onChange={(e) =>
                              setPromoCode(e.target.value.toUpperCase())
                            }
                            placeholder="Ej: ANDINO-VIP"
                            className="w-full rounded-xl border border-[#B784FF]/40 bg-[#0B1F28]/85 px-3 py-2 font-mono text-xs text-[#E4D1FF]"
                          />
                          {quote.appliedTier && (
                            <p className="text-[11px] font-semibold text-emerald-300">
                              ✓ {quote.appliedTier.name}:{" "}
                              {quote.memberDiscountPercent}% OFF{" "}
                              {quote.appliedTier.freeShipping
                                ? "+ envío bonificado"
                                : ""}
                            </p>
                          )}
                        </div>
                      )}

                    <div className="grid grid-cols-2 gap-2.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setPaymentMethod("mercadopago")}
                        className={`cursor-pointer rounded-2xl border px-3 py-3 text-left transition ${
                          paymentMethod === "mercadopago"
                            ? "border-cyan-400 bg-cyan-500/20 text-cyan-100"
                            : "border-white/15 bg-[#0B1F28]/70 text-[#C7D6DC]"
                        }`}
                      >
                        <p className="font-extrabold">Mercado Pago</p>
                        <p className="mt-0.5 text-[10px] opacity-80">
                          Tarjetas, cuotas y saldo
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaymentMethod("transferencia")}
                        className={`cursor-pointer rounded-2xl border px-3 py-3 text-left transition ${
                          paymentMethod === "transferencia"
                            ? "border-emerald-400 bg-emerald-500/20 text-emerald-100"
                            : "border-white/15 bg-[#0B1F28]/70 text-[#C7D6DC]"
                        }`}
                      >
                        <p className="font-extrabold">
                          Transferencia{" "}
                          {initialSettings.transferDiscountPercent > 0
                            ? `(-${initialSettings.transferDiscountPercent}%)`
                            : ""}
                        </p>
                        <p className="mt-0.5 text-[10px] opacity-80">
                          Descuento directo
                        </p>
                      </button>
                    </div>

                    {paymentMethod === "transferencia" && (
                      <div className="space-y-1 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-3 text-[11px] text-emerald-100">
                        <p className="font-bold">
                          Transferencia bancaria directa (
                          {initialSettings.transferDiscountPercent}% OFF):
                        </p>
                        <p className="font-mono text-[#FAF4EE]">
                          Alias/CBU: {initialSettings.transferAlias}
                        </p>
                        <p className="text-[#C7D6DC]">
                          Titular: {initialSettings.transferHolder}
                        </p>
                      </div>
                    )}

                    <div className="space-y-1.5 rounded-2xl border border-white/10 bg-[#0B1F28]/85 p-4 text-xs">
                      {quote.wholesaleSavingsArs > 0 && (
                        <div className="flex justify-between text-cyan-300">
                          <span>Ahorro lista Por Mayor</span>
                          <span>
                            -${quote.wholesaleSavingsArs.toLocaleString("es-AR")}
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between text-[#A9C0C9]">
                        <span>Subtotal sombreros</span>
                        <span>${quote.subtotalArs.toLocaleString("es-AR")}</span>
                      </div>
                      {quote.memberDiscountArs > 0 && (
                        <div className="flex justify-between text-emerald-300">
                          <span>
                            Club Andino (-{quote.memberDiscountPercent}%)
                          </span>
                          <span>
                            -${quote.memberDiscountArs.toLocaleString("es-AR")}
                          </span>
                        </div>
                      )}
                      {quote.transferDiscountArs > 0 && (
                        <div className="flex justify-between text-emerald-300">
                          <span>
                            Transferencia (-{quote.transferDiscountPercent}%)
                          </span>
                          <span>
                            -${quote.transferDiscountArs.toLocaleString("es-AR")}
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between text-[#A9C0C9]">
                        <span>
                          Envío{" "}
                          {quote.freeShippingReason
                            ? `(${quote.freeShippingReason})`
                            : ""}
                        </span>
                        <span>
                          {quote.shippingArs === 0
                            ? "Bonificado"
                            : `$${quote.shippingArs.toLocaleString("es-AR")}`}
                        </span>
                      </div>
                      <div className="flex justify-between border-t border-white/10 pt-2 text-base font-black text-[#FAF4EE]">
                        <span>Total a pagar</span>
                        <span className="font-mono text-[#F5A07C]">
                          ${quote.totalArs.toLocaleString("es-AR")}
                        </span>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={submitting || quote.errors.length > 0}
                      className="w-full cursor-pointer rounded-xl bg-gradient-to-r from-[#F08A60] to-[#F5A07C] px-4 py-3.5 text-xs font-extrabold text-[#0B1F28] shadow-lg transition hover:brightness-105 disabled:opacity-50"
                    >
                      {submitting
                        ? "Preparando checkout..."
                        : paymentMethod === "mercadopago"
                          ? "Pagar con Mercado Pago →"
                          : "Confirmar pedido por transferencia →"}
                    </button>
                  </div>
                </form>
              )}
            </section>
          )}

          {/* PASO OPCIONAL: CLUB ANDINO (TARJETAS VIRTUALES CLASSIC PLATEADA & GOLD DORADA) */}
          {step === "club" && initialSettings.clubEnabled && (
            <ClubAndinoShowcase
              settings={initialSettings}
              tiers={initialTiers}
              initialMembers={initialMembers}
              featuredDropItem={catalog.find((c) => c.available) ?? catalog[0] ?? null}
              onApplyCodeToStore={(code) => {
                setPromoCode(code);
                setPurchaseMode("minorista");
                setStep("products");
                setAddedToast(`Código ${code} aplicado automáticamente al carrito.`);
              }}
              onReserveDropItem={(item) => {
                addToCart(item, 1);
                setPurchaseMode("minorista");
                setStep("checkout");
              }}
              onBackToProducts={() => setStep("products")}
            />
          )}
        </div>
      )}

      {/* Pie de marca: Panda Developer + WhatsApp para solicitar proyectos */}
      <footer className="mt-10 flex flex-col items-center justify-between gap-4 rounded-3xl border border-white/10 bg-[#0B1F28]/95 px-6 py-5 sm:flex-row">
        <div className="flex flex-col items-center gap-3 text-center sm:flex-row sm:text-left">
          <Image
            src="/panda-developer-logo.png"
            alt="Logo Panda Developer"
            width={280}
            height={62}
            className="h-12 w-auto shrink-0 object-contain drop-shadow-[0_4px_16px_rgba(0,0,0,0.5)] sm:h-14"
          />
          <div className="space-y-0.5 sm:border-l sm:border-white/15 sm:pl-4">
            <p className="text-xs font-extrabold text-[#FAF4EE]">
              Plataforma desarrollada por{" "}
              <span className="text-[#C496FF]">Panda Developer</span>
            </p>
            <p className="text-[11px] font-light text-[#A9C0C9]">
              ¿Querés una tienda online, membresías o asistente IA para tu
              negocio?
            </p>
          </div>
        </div>

        <a
          href={`https://wa.me/5493471510568?text=${encodeURIComponent(
            "¡Hola Panda Developer! Vi la tienda de Andino y quiero consultar por un proyecto para mi negocio.",
          )}`}
          target="_blank"
          rel="noreferrer"
          aria-label="Contacto por WhatsApp con Panda Developer"
          className="inline-flex shrink-0 items-center gap-2 rounded-full border border-emerald-400/45 bg-emerald-500/15 px-4 py-2 text-xs font-bold text-emerald-100 transition hover:bg-emerald-500/25"
        >
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
            className="h-4 w-4 fill-current text-emerald-300"
          >
            <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm5.78 14.12c-.24.68-1.4 1.3-1.95 1.38-.52.08-1.18.11-1.9-.12-.44-.14-1-.33-1.72-.64-3.02-1.3-4.99-4.35-5.14-4.55-.15-.2-1.23-1.64-1.23-3.13 0-1.49.78-2.22 1.06-2.52.28-.3.6-.38.8-.38h.58c.18 0 .44-.07.69.53.26.62.87 2.13.95 2.29.08.16.13.35.03.55-.1.2-.15.33-.3.5-.15.17-.32.39-.45.52-.15.15-.31.31-.13.62.18.3.8 1.32 1.72 2.14 1.18 1.05 2.18 1.38 2.48 1.53.3.15.48.13.66-.08.18-.2.75-.88.95-1.18.2-.3.4-.25.68-.15.28.1 1.76.83 2.06.98.3.15.5.22.58.35.08.13.08.73-.16 1.41z" />
          </svg>
          <span>Contacto</span>
        </a>
      </footer>

      {/* Barra fija inferior cuando ya agregaste productos en Paso 1 */}
      {step === "products" && totalItemsInCart > 0 && (
        <div className="fixed inset-x-0 bottom-4 z-40 mx-auto max-w-2xl px-4">
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#F08A60]/60 bg-[#0B1F28]/96 px-4 py-3 shadow-[0_16px_44px_rgba(0,0,0,0.6)]">
            <div className="text-xs">
              <p className="font-extrabold text-[#FAF4EE]">
                {totalItemsInCart}{" "}
                {totalItemsInCart === 1 ? "sombrero" : "sombreros"} en el
                carrito ({purchaseMode === "mayorista" ? "Por Mayor" : "Unitario"})
              </p>
              <p className="font-mono text-[#F5A07C]">
                Subtotal: ${quote.subtotalArs.toLocaleString("es-AR")}
                {purchaseMode === "mayorista" && quote.missingWholesaleUnits > 0
                  ? ` • Faltan ${quote.missingWholesaleUnits} u. para mínimo`
                  : ""}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStep("checkout")}
              className="cursor-pointer rounded-xl bg-gradient-to-r from-[#F08A60] to-[#F5A07C] px-4 py-2.5 text-xs font-extrabold text-[#0B1F28] shadow transition hover:brightness-105"
            >
              Continuar al envío y pago →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
