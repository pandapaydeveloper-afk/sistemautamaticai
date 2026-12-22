"use client";

import { useEffect, useRef, useState } from "react";
import type { ImageStudioPreset, ProductImageAssistResult } from "@/modules/ai/llm";
import type { OpenAiBillingState } from "@/modules/ai/store";

interface ProductImageStudioProps {
  value: string;
  productName: string;
  productPrice: string;
  onChange: (dataUrl: string) => void;
  onApplyAiSuggestion?: (suggestion: ProductImageAssistResult) => void;
  onBillingUpdate?: (billing: OpenAiBillingState) => void;
}

const PRESETS: Array<{ id: ImageStudioPreset; label: string; desc: string }> = [
  {
    id: "studio_andino",
    label: "Estudio Andino",
    desc: "Fondo petrol + marco terracota",
  },
  {
    id: "warm_artisan",
    label: "Cálido artesanal",
    desc: "Luz suave para lana y fieltro",
  },
  {
    id: "high_contrast",
    label: "Alto contraste",
    desc: "Resalta texturas y detalles",
  },
  {
    id: "original",
    label: "Original",
    desc: "Sin marco ni filtro",
  },
];

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function ProductImageStudio({
  value,
  productName,
  productPrice,
  onChange,
  onApplyAiSuggestion,
  onBillingUpdate,
}: ProductImageStudioProps) {
  const [rawSource, setRawSource] = useState<string>(value);
  const [preset, setPreset] = useState<ImageStudioPreset>("studio_andino");
  const [watermark, setWatermark] = useState<boolean>(true);
  const [showBadge, setShowBadge] = useState<boolean>(true);
  const [overlayText, setOverlayText] = useState<string>(
    "HECHO A MANO • ANDINO",
  );
  const [brightness, setBrightness] = useState<number>(104);
  const [contrast, setContrast] = useState<number>(106);
  const [warmth, setWarmth] = useState<number>(10);

  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<ProductImageAssistResult | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const logoImgRef = useRef<HTMLImageElement | null>(null);
  const lastExternalValueRef = useRef<string>(value);

  // Sincroniza si el padre limpia o carga otro producto para editar
  useEffect(() => {
    if (value !== lastExternalValueRef.current) {
      lastExternalValueRef.current = value;
      setRawSource(value);
      if (!value) {
        setAiResult(null);
        setAiError(null);
      }
    }
  }, [value]);

  // Precarga el logo oficial de Andino para la marca de agua
  useEffect(() => {
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    img.src = "/andino-logo.png";
    img.onload = () => {
      logoImgRef.current = img;
    };
  }, []);

  // Re-renderiza en el Canvas cada vez que cambian la foto o los controles
  useEffect(() => {
    if (!rawSource || !canvasRef.current) return;
    let cancelled = false;

    const img = new window.Image();
    img.onload = () => {
      if (cancelled || !canvasRef.current) return;
      const canvas = canvasRef.current;
      const W = 640;
      const H = 480;
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      // 1. Fondo unificado
      if (preset === "studio_andino") {
        const bgGrad = ctx.createLinearGradient(0, 0, W, H);
        bgGrad.addColorStop(0, "#0B1F28");
        bgGrad.addColorStop(0.55, "#133442");
        bgGrad.addColorStop(1, "#0D2732");
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, W, H);
      } else {
        ctx.fillStyle = "#0B1F28";
        ctx.fillRect(0, 0, W, H);
      }

      // 2. Filtros visuales según preset + sliders
      let b = brightness;
      let c = contrast;
      let s = warmth;
      let sat = 104;
      if (preset === "warm_artisan") {
        b += 4;
        s = Math.min(40, s + 12);
        sat = 112;
      } else if (preset === "high_contrast") {
        c += 14;
        sat = 110;
      } else if (preset === "original") {
        b = 100;
        c = 100;
        s = 0;
        sat = 100;
      }

      const pad = preset === "studio_andino" ? 22 : 0;
      const targetW = W - pad * 2;
      const targetH = H - pad * 2;

      const scale = Math.max(targetW / img.width, targetH / img.height);
      const drawW = img.width * scale;
      const drawH = img.height * scale;
      const dx = pad + (targetW - drawW) / 2;
      const dy = pad + (targetH - drawH) / 2;

      ctx.save();
      if (pad > 0) {
        drawRoundedRect(ctx, pad, pad, targetW, targetH, 18);
        ctx.clip();
      }
      ctx.filter = `brightness(${b}%) contrast(${c}%) sepia(${s}%) saturate(${sat}%)`;
      ctx.drawImage(img, dx, dy, drawW, drawH);
      ctx.filter = "none";

      // Viñeta suave inferior para legibilidad de textos/marca de agua
      if (watermark || showBadge || preset !== "original") {
        const vig = ctx.createLinearGradient(0, H * 0.52, 0, H);
        vig.addColorStop(0, "rgba(11, 31, 40, 0)");
        vig.addColorStop(1, "rgba(11, 31, 40, 0.72)");
        ctx.fillStyle = vig;
        ctx.fillRect(pad, pad, targetW, targetH);
      }
      ctx.restore();

      // Marco terracota sutil en modo Estudio Andino
      if (preset === "studio_andino") {
        ctx.save();
        drawRoundedRect(ctx, pad, pad, targetW, targetH, 18);
        ctx.strokeStyle = "rgba(240, 138, 96, 0.55)";
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.restore();
      }

      // 3. Etiqueta de texto / precio en esquina inferior izquierda
      const cleanOverlay = overlayText.trim();
      const numericPrice = Number(productPrice);
      const priceLabel =
        Number.isFinite(numericPrice) && numericPrice > 0
          ? `$${numericPrice.toLocaleString("es-AR")}`
          : "";

      if (showBadge && (cleanOverlay || priceLabel)) {
        const bx = pad + 16;
        const by = H - pad - 56;
        ctx.save();
        ctx.font = "700 13px system-ui, -apple-system, sans-serif";
        const mainText = cleanOverlay.toUpperCase().slice(0, 32);
        const textWidth = Math.max(
          ctx.measureText(mainText).width,
          priceLabel ? ctx.measureText(priceLabel).width + 16 : 0,
        );
        const boxW = Math.min(W - pad * 2 - 110, Math.max(120, textWidth + 28));
        const boxH = priceLabel && mainText ? 44 : 30;
        const topY = H - pad - boxH - 14;

        drawRoundedRect(ctx, bx, topY, boxW, boxH, 10);
        ctx.fillStyle = "rgba(11, 31, 40, 0.84)";
        ctx.fill();
        ctx.strokeStyle = "rgba(240, 138, 96, 0.65)";
        ctx.lineWidth = 1.2;
        ctx.stroke();

        if (mainText) {
          ctx.fillStyle = "#FAF4EE";
          ctx.font = "700 11px system-ui, -apple-system, sans-serif";
          ctx.fillText(mainText, bx + 12, topY + (priceLabel ? 17 : 19));
        }
        if (priceLabel) {
          ctx.fillStyle = "#F08A60";
          ctx.font = "800 15px system-ui, -apple-system, sans-serif";
          ctx.fillText(priceLabel, bx + 12, topY + (mainText ? 36 : 21));
        }
        ctx.restore();
        void by;
      }

      // 4. Marca de agua oficial de Andino en esquina inferior derecha
      if (watermark) {
        const size = 62;
        const wx = W - pad - size - 14;
        const wy = H - pad - size - 14;
        ctx.save();
        drawRoundedRect(ctx, wx, wy, size, size, 12);
        ctx.fillStyle = "rgba(19, 52, 66, 0.86)";
        ctx.fill();
        ctx.strokeStyle = "rgba(240, 138, 96, 0.6)";
        ctx.lineWidth = 1.5;
        ctx.stroke();

        if (logoImgRef.current) {
          ctx.globalAlpha = 0.94;
          ctx.drawImage(logoImgRef.current, wx + 5, wy + 5, size - 10, size - 10);
        } else {
          ctx.fillStyle = "#F08A60";
          ctx.font = "800 12px system-ui, sans-serif";
          ctx.fillText("ANDINO", wx + 8, wy + 35);
        }
        ctx.restore();
      }

      const exported = canvas.toDataURL("image/jpeg", 0.78);
      lastExternalValueRef.current = exported;
      onChange(exported);
    };
    img.src = rawSource;

    return () => {
      cancelled = true;
    };
  }, [
    rawSource,
    preset,
    watermark,
    showBadge,
    overlayText,
    brightness,
    contrast,
    warmth,
    productPrice,
    onChange,
  ]);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setAiError("Seleccioná un archivo de imagen válido (JPG, PNG o WebP).");
      return;
    }
    setAiError(null);
    setAiResult(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setRawSource(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleAnalyzeWithAi() {
    if (!rawSource || aiLoading) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const previewUrl =
        canvasRef.current?.toDataURL("image/jpeg", 0.72) || rawSource;
      const res = await fetch("/api/ai-image-assist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageDataUrl: previewUrl,
          currentName: productName,
        }),
      });
      const data = (await res.json()) as {
        suggestion?: ProductImageAssistResult;
        billing?: OpenAiBillingState;
        error?: string;
      };
      if (!res.ok || !data.suggestion) {
        setAiError(data.error ?? "No se pudo analizar la imagen.");
        return;
      }

      setAiResult(data.suggestion);
      setPreset(data.suggestion.suggestedPreset);
      setOverlayText(data.suggestion.suggestedOverlayText);
      setWatermark(true);
      setShowBadge(true);
      if (data.billing && onBillingUpdate) {
        onBillingUpdate(data.billing);
      }
      if (onApplyAiSuggestion) {
        onApplyAiSuggestion(data.suggestion);
      }
    } catch {
      setAiError("Error de red al consultar la asistencia de IA.");
    } finally {
      setAiLoading(false);
    }
  }

  function handleClearImage() {
    setRawSource("");
    setAiResult(null);
    setAiError(null);
    lastExternalValueRef.current = "";
    onChange("");
  }

  return (
    <div className="space-y-3 rounded-2xl border border-[#F08A60]/30 bg-[#0B1F28]/80 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-extrabold text-[#FAF4EE]">
            Estudio fotográfico con IA (marca de agua, texto y estética Andino)
          </p>
          <p className="text-[11px] text-[#94ADB7]">
            Subí una foto del sombrero: la IA sugiere mejoras, unifica el marco
            y estampa el logo de Andino automáticamente.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="cursor-pointer rounded-xl border border-[#F08A60]/50 bg-[#F08A60]/15 px-3 py-1.5 text-[11px] font-bold text-[#F5A07C] transition hover:bg-[#F08A60]/25">
            {rawSource ? "Cambiar foto" : "📷 Subir foto"}
            <input
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>
          {rawSource && (
            <>
              <button
                type="button"
                disabled={aiLoading}
                onClick={() => void handleAnalyzeWithAi()}
                className="cursor-pointer rounded-xl bg-gradient-to-r from-[#F08A60] to-[#9B5DE5] px-3 py-1.5 text-[11px] font-extrabold text-white shadow transition hover:brightness-110 disabled:opacity-50"
              >
                {aiLoading ? "Analizando..." : "✨ Sugerir y mejorar con IA"}
              </button>
              <button
                type="button"
                onClick={handleClearImage}
                className="cursor-pointer rounded-xl border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] text-[#C7D6DC] hover:bg-rose-500/20 hover:text-rose-200"
              >
                Quitar
              </button>
            </>
          )}
        </div>
      </div>

      {aiError && (
        <p className="rounded-xl border border-rose-400/35 bg-rose-500/15 px-3 py-2 text-[11px] text-rose-200">
          {aiError}
        </p>
      )}

      {rawSource ? (
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Vista previa en vivo del Canvas */}
          <div className="space-y-2 lg:col-span-6">
            <div className="overflow-hidden rounded-2xl border border-white/15 bg-[#07151C] shadow-inner">
              <canvas
                ref={canvasRef}
                className="block h-auto w-full object-contain"
              />
            </div>
            <p className="text-[10px] text-[#7D9AA6]">
              Vista previa optimizada (640×480) lista para el catálogo visual y
              WhatsApp.
            </p>
          </div>

          {/* Controles de mejora visual */}
          <div className="space-y-3 lg:col-span-6">
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold text-[#C7D6DC]">
                Fondo y estilo unificado
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPreset(p.id)}
                    className={`cursor-pointer rounded-xl border px-2.5 py-2 text-left transition ${
                      preset === p.id
                        ? "border-[#F08A60] bg-[#F08A60]/20 text-[#FAF4EE]"
                        : "border-white/10 bg-[#133442]/60 text-[#A9C0C9] hover:border-white/25"
                    }`}
                  >
                    <p className="text-[11px] font-bold">{p.label}</p>
                    <p className="text-[10px] opacity-80">{p.desc}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-3 pt-1">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-[#FAF4EE]">
                <input
                  type="checkbox"
                  checked={watermark}
                  onChange={(e) => setWatermark(e.target.checked)}
                  className="accent-[#F08A60]"
                />
                Marca de agua Andino
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-[#FAF4EE]">
                <input
                  type="checkbox"
                  checked={showBadge}
                  onChange={(e) => setShowBadge(e.target.checked)}
                  className="accent-[#F08A60]"
                />
                Etiqueta de texto / precio
              </label>
            </div>

            {showBadge && (
              <label className="block space-y-1 text-[11px] text-[#C7D6DC]">
                <span>Texto destacado en la foto</span>
                <input
                  type="text"
                  maxLength={32}
                  value={overlayText}
                  onChange={(e) => setOverlayText(e.target.value)}
                  placeholder="Ej: LANA DE OVEJA • HECHO A MANO"
                  className="w-full rounded-xl border border-white/15 bg-[#133442]/80 px-3 py-1.5 text-xs text-[#FAF4EE] focus:border-[#F08A60] focus:outline-none"
                />
              </label>
            )}

            <div className="grid grid-cols-3 gap-2 pt-1 text-[10px] text-[#A9C0C9]">
              <label className="space-y-1">
                <span>Brillo ({brightness}%)</span>
                <input
                  type="range"
                  min={80}
                  max={130}
                  value={brightness}
                  onChange={(e) => setBrightness(Number(e.target.value))}
                  className="w-full accent-[#F08A60]"
                />
              </label>
              <label className="space-y-1">
                <span>Contraste ({contrast}%)</span>
                <input
                  type="range"
                  min={80}
                  max={135}
                  value={contrast}
                  onChange={(e) => setContrast(Number(e.target.value))}
                  className="w-full accent-[#F08A60]"
                />
              </label>
              <label className="space-y-1">
                <span>Calidez ({warmth}%)</span>
                <input
                  type="range"
                  min={0}
                  max={35}
                  value={warmth}
                  onChange={(e) => setWarmth(Number(e.target.value))}
                  className="w-full accent-[#F08A60]"
                />
              </label>
            </div>

            {aiResult && (
              <div className="space-y-1.5 rounded-xl border border-[#B784FF]/35 bg-[#133442]/80 p-3 text-[11px]">
                <p className="font-extrabold text-[#D9BEFF]">
                  ✨ Sugerencias aplicadas ({aiResult.source === "openai" ? "OpenAI Vision" : "Guía Andino"})
                </p>
                <ul className="list-disc space-y-1 pl-4 text-[#D7E2E6]">
                  {aiResult.tips.map((tip, i) => (
                    <li key={i}>{tip}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      ) : (
        <label className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-[#F08A60]/40 bg-[#133442]/40 px-4 py-6 text-center transition hover:border-[#F08A60] hover:bg-[#133442]/70">
          <span className="text-xl">📸</span>
          <span className="text-xs font-bold text-[#FAF4EE]">
            Subí una foto del sombrero desde tu celular o PC
          </span>
          <span className="text-[11px] text-[#94ADB7]">
            Podrás aplicar fondo unificado, marca de agua oficial, precio y
            análisis visual con IA.
          </span>
          <input
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="hidden"
          />
        </label>
      )}
    </div>
  );
}
