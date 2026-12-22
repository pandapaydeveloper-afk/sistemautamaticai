import {
  recordOpenAiAudioUsage,
  recordOpenAiTextUsage,
  type AiProvider,
} from "@/modules/ai/store";

export interface LlmTurn {
  role: "user" | "assistant";
  content: string;
}

export interface LlmTextResult {
  text: string;
  provider: AiProvider;
}

async function callOpenAiText(params: {
  apiKey: string;
  systemInstruction: string;
  messages: LlmTurn[];
  temperature: number;
  maxTokens: number;
  jsonMode?: boolean;
}): Promise<string | null> {
  for (const model of ["gpt-4.1-mini", "gpt-4o-mini"]) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 14000);
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${params.apiKey}`,
          "Content-Type": "application/json",
        },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          temperature: params.temperature,
          max_tokens: params.maxTokens,
          ...(params.jsonMode
            ? { response_format: { type: "json_object" } }
            : {}),
          messages: [
            { role: "system", content: params.systemInstruction },
            ...params.messages.map((m) => ({
              role: m.role,
              content: m.content,
            })),
          ],
        }),
      });
      clearTimeout(timeout);

      if (!res.ok) continue;
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      const text = data.choices?.[0]?.message?.content?.trim();
      if (text) {
        recordOpenAiTextUsage({
          model,
          promptTokens: data.usage?.prompt_tokens ?? 0,
          completionTokens: data.usage?.completion_tokens ?? 0,
        });
        return text;
      }
    } catch {
      // Intenta el siguiente modelo
    }
  }
  return null;
}

async function callGeminiText(params: {
  apiKey: string;
  systemInstruction: string;
  messages: LlmTurn[];
  temperature: number;
  maxTokens: number;
  jsonMode?: boolean;
}): Promise<string | null> {
  for (const model of ["gemini-2.5-flash", "gemini-2.0-flash"]) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 14000);
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(params.apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: params.systemInstruction }] },
            contents: params.messages.map((t) => ({
              role: t.role === "assistant" ? "model" : "user",
              parts: [{ text: t.content }],
            })),
            generationConfig: {
              temperature: params.temperature,
              maxOutputTokens: params.maxTokens,
              ...(params.jsonMode ? { responseMimeType: "application/json" } : {}),
            },
          }),
        },
      );
      clearTimeout(timeout);

      if (!res.ok) continue;
      const data = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      const text = data.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? "")
        .join("")
        .trim();
      if (text) return text;
    } catch {
      // Intenta el siguiente modelo
    }
  }
  return null;
}

export function getConfiguredProviders() {
  return {
    gemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
    openai: Boolean(process.env.OPENAI_API_KEY?.trim()),
  };
}

export interface OpenAiHealthCheck {
  ok: boolean;
  status: "connected" | "no_key" | "no_credits" | "invalid_key" | "error";
  model?: string;
  detail: string;
}

export async function testOpenAiConnection(): Promise<OpenAiHealthCheck> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      status: "no_key",
      detail: "Falta configurar OPENAI_API_KEY en el servidor.",
    };
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: "gpt-4.1-mini",
        max_tokens: 5,
        temperature: 0,
        messages: [{ role: "user", content: "Respondé OK" }],
      }),
    });
    clearTimeout(timeout);

    if (res.ok) {
      return {
        ok: true,
        status: "connected",
        model: "gpt-4.1-mini",
        detail:
          "OpenAI activo y con saldo operativo (respuestas IA + transcripción Whisper listos).",
      };
    }

    const errBody = (await res.json().catch(() => ({}))) as {
      error?: { code?: string; type?: string; message?: string };
    };
    const errCode = errBody.error?.code || errBody.error?.type || "";

    if (res.status === 401) {
      return {
        ok: false,
        status: "invalid_key",
        detail: "La clave OPENAI_API_KEY es inválida o fue revocada.",
      };
    }
    if (res.status === 429 || errCode === "insufficient_quota") {
      return {
        ok: false,
        status: "no_credits",
        detail:
          "Clave de OpenAI válida, pero falta cargar saldo en OpenAI Billing (cuando carguen créditos en la reunión pasa a activo al instante).",
      };
    }
    return {
      ok: false,
      status: "error",
      detail: `OpenAI respondió HTTP ${res.status}${errBody.error?.message ? `: ${errBody.error.message}` : ""}.`,
    };
  } catch {
    return {
      ok: false,
      status: "error",
      detail: "No se pudo contactar a api.openai.com (timeout o red).",
    };
  }
}

/**
 * Llama al proveedor de IA preferido (Gemini u OpenAI) y hace fallback automático al otro si está disponible.
 */
export async function callLlmText(params: {
  preferredProvider: AiProvider;
  systemInstruction: string;
  messages: LlmTurn[];
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
}): Promise<LlmTextResult | null> {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  const temperature = params.temperature ?? 0.4;
  const maxTokens = params.maxTokens ?? 600;

  const order: AiProvider[] =
    params.preferredProvider === "openai"
      ? ["openai", "gemini"]
      : ["gemini", "openai"];

  for (const provider of order) {
    if (provider === "openai" && openaiKey) {
      const text = await callOpenAiText({
        apiKey: openaiKey,
        systemInstruction: params.systemInstruction,
        messages: params.messages,
        temperature,
        maxTokens,
        jsonMode: params.jsonMode,
      });
      if (text) return { text, provider: "openai" };
    }
    if (provider === "gemini" && geminiKey) {
      const text = await callGeminiText({
        apiKey: geminiKey,
        systemInstruction: params.systemInstruction,
        messages: params.messages,
        temperature,
        maxTokens,
        jsonMode: params.jsonMode,
      });
      if (text) return { text, provider: "gemini" };
    }
  }

  return null;
}

/**
 * Transcribe un audio enviado por WhatsApp o desde la consola web usando OpenAI Whisper o Gemini multimodal.
 */
export async function transcribeAudioBuffer(params: {
  buffer: ArrayBuffer;
  mimeType: string;
  preferredProvider: AiProvider;
}): Promise<{ text: string; engine: AiProvider } | null> {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const openaiKey = process.env.OPENAI_API_KEY?.trim();

  const order: AiProvider[] =
    params.preferredProvider === "openai"
      ? ["openai", "gemini"]
      : ["gemini", "openai"];

  for (const provider of order) {
    if (provider === "openai" && openaiKey) {
      try {
        const cleanMime =
          params.mimeType.split(";")[0]?.trim().toLowerCase() || "audio/ogg";
        const ext = cleanMime.includes("mp4")
          ? "m4a"
          : cleanMime.includes("mpeg")
            ? "mp3"
            : cleanMime.includes("wav")
              ? "wav"
              : cleanMime.includes("webm")
                ? "webm"
                : "ogg";
        const form = new FormData();
        form.append(
          "file",
          new Blob([params.buffer], { type: cleanMime }),
          `audio.${ext}`,
        );
        form.append("model", "whisper-1");
        form.append("language", "es");

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 20000);
        const res = await fetch(
          "https://api.openai.com/v1/audio/transcriptions",
          {
            method: "POST",
            headers: { Authorization: `Bearer ${openaiKey}` },
            signal: controller.signal,
            body: form,
          },
        );
        clearTimeout(timeout);

        if (res.ok) {
          const data = (await res.json()) as { text?: string };
          const text = data.text?.trim();
          if (text) {
            recordOpenAiAudioUsage(params.buffer.byteLength);
            return { text, engine: "openai" };
          }
        }
      } catch {
        // Fallback al otro motor
      }
    }

    if (provider === "gemini" && geminiKey) {
      try {
        const base64Audio = Buffer.from(params.buffer).toString("base64");
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 20000);
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
              contents: [
                {
                  role: "user",
                  parts: [
                    {
                      text: "Transcribí exactamente este audio en español rioplatense. Devolvé únicamente el texto transcripto, sin explicaciones ni comillas.",
                    },
                    {
                      inlineData: {
                        mimeType: params.mimeType || "audio/ogg",
                        data: base64Audio,
                      },
                    },
                  ],
                },
              ],
              generationConfig: { temperature: 0.1, maxOutputTokens: 500 },
            }),
          },
        );
        clearTimeout(timeout);

        if (res.ok) {
          const data = (await res.json()) as {
            candidates?: Array<{
              content?: { parts?: Array<{ text?: string }> };
            }>;
          };
          const text = data.candidates?.[0]?.content?.parts
            ?.map((p) => p.text ?? "")
            .join("")
            .trim();
          if (text) return { text, engine: "gemini" };
        }
      } catch {
        // Fallback
      }
    }
  }

  return null;
}

export type ImageStudioPreset =
  | "original"
  | "studio_andino"
  | "warm_artisan"
  | "high_contrast";

export interface ProductImageAssistResult {
  suggestedName: string;
  suggestedSpecs: string;
  suggestedOverlayText: string;
  suggestedPreset: Exclude<ImageStudioPreset, "original">;
  tips: string[];
  source: "openai" | "fallback";
}

/**
 * Analiza una foto de producto usando OpenAI Vision para sugerir mejoras estéticas,
 * marca de agua, texto destacado y ficha comercial coherente con la marca Andino.
 */
export async function analyzeProductImageWithOpenAi(params: {
  imageDataUrl: string;
  currentName?: string;
  businessName: string;
}): Promise<ProductImageAssistResult> {
  const fallback: ProductImageAssistResult = {
    suggestedName: params.currentName?.trim() || "Sombrero Artesanal Andino",
    suggestedSpecs:
      "100% lana de oveja / pelo de conejo • Hecho a mano • Talles 55 a 61 cm",
    suggestedOverlayText: "HECHO A MANO • LANA 100%",
    suggestedPreset: "studio_andino",
    tips: [
      "Aplicá el marco 'Estudio Andino' para unificar todas las fotos del catálogo con el azul petróleo y acento terracota.",
      "Activá la marca de agua oficial de Andino en la esquina inferior derecha para proteger tus fotos en WhatsApp y redes.",
      "Usá luz natural lateral para resaltar la textura artesanal del fieltro y la copa del sombrero.",
    ],
    source: "fallback",
  };

  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey || !params.imageDataUrl.startsWith("data:image/")) {
    return fallback;
  }

  const prompt = `Sos el director creativo y especialista en fotografía de catálogo de "${params.businessName}" (sombreros artesanales argentinos 100% lana de oveja y pelo de conejo, paleta petróleo #133442 y terracota #F08A60).
Analizá la foto del producto subida${params.currentName ? ` (nombre tentativo: "${params.currentName}")` : ""} y devolvé SOLO un JSON válido con esta estructura exacta:
{
  "suggestedName": "nombre comercial atractivo y claro en español (máx 45 caracteres)",
  "suggestedSpecs": "ficha breve: material probable, color/forma, talles sugeridos (máx 90 caracteres)",
  "suggestedOverlayText": "etiqueta corta para estampar en la foto (máx 28 caracteres, ej: 'PELO DE CONEJO • ARTESANAL')",
  "suggestedPreset": "studio_andino" | "warm_artisan" | "high_contrast",
  "tips": ["consejo 1 práctico y específico sobre la foto", "consejo 2", "consejo 3"]
}`;

  for (const model of ["gpt-4.1-mini", "gpt-4o-mini"]) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 18000);
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          temperature: 0.3,
          max_tokens: 380,
          response_format: { type: "json_object" },
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: prompt },
                {
                  type: "image_url",
                  image_url: {
                    url: params.imageDataUrl,
                    detail: "low",
                  },
                },
              ],
            },
          ],
        }),
      });
      clearTimeout(timeout);

      if (!res.ok) continue;
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      const raw = data.choices?.[0]?.message?.content?.trim();
      if (!raw) continue;

      recordOpenAiTextUsage({
        model,
        promptTokens: data.usage?.prompt_tokens ?? 0,
        completionTokens: data.usage?.completion_tokens ?? 0,
      });

      const parsed = JSON.parse(raw) as Partial<ProductImageAssistResult>;
      const preset =
        parsed.suggestedPreset === "warm_artisan" ||
        parsed.suggestedPreset === "high_contrast"
          ? parsed.suggestedPreset
          : "studio_andino";

      return {
        suggestedName:
          typeof parsed.suggestedName === "string" && parsed.suggestedName.trim()
            ? parsed.suggestedName.trim().slice(0, 60)
            : fallback.suggestedName,
        suggestedSpecs:
          typeof parsed.suggestedSpecs === "string" && parsed.suggestedSpecs.trim()
            ? parsed.suggestedSpecs.trim().slice(0, 140)
            : fallback.suggestedSpecs,
        suggestedOverlayText:
          typeof parsed.suggestedOverlayText === "string" &&
          parsed.suggestedOverlayText.trim()
            ? parsed.suggestedOverlayText.trim().slice(0, 36)
            : fallback.suggestedOverlayText,
        suggestedPreset: preset,
        tips:
          Array.isArray(parsed.tips) && parsed.tips.length > 0
            ? parsed.tips
                .filter((t): t is string => typeof t === "string" && t.trim().length > 0)
                .slice(0, 4)
            : fallback.tips,
        source: "openai",
      };
    } catch {
      // Intenta el siguiente modelo
    }
  }

  return fallback;
}
