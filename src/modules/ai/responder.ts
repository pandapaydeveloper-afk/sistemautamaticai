import type { KnowledgeFaqItem, NahueSettings } from "@/modules/ai/store";

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export interface NahueReplyResult {
  reply: string;
  source: "gemini" | "knowledge_base";
  needsHuman: boolean;
  matchedFaqId: string | null;
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function stripRepeatedGreeting(text: string): string {
  return text
    .replace(
      /^(?:¡?\s*hola[^.!?\n]*[.!?]\s*|buenas[^.!?\n]*[.!?]\s*|soy\s+\*{0,2}nahue\*{0,2}[^.!?\n]*[.!?]\s*)+/i,
      "",
    )
    .trim();
}

export function matchKnowledgeFaq(
  userText: string,
  faqs: KnowledgeFaqItem[],
): KnowledgeFaqItem | null {
  const normalized = normalizeText(userText);
  let best: { item: KnowledgeFaqItem; score: number } | null = null;

  for (const faq of faqs) {
    if (!faq.active) continue;
    let score = 0;
    for (const kw of faq.keywords) {
      const nkw = normalizeText(kw);
      if (nkw && normalized.includes(nkw)) {
        score += 2;
      }
    }
    const qWords = normalizeText(faq.question)
      .split(/\s+/)
      .filter((w) => w.length >= 4);
    for (const w of qWords) {
      if (normalized.includes(w)) {
        score += 1;
      }
    }

    if (score > 0 && (!best || score > best.score)) {
      best = { item: faq, score };
    }
  }

  return best?.item ?? null;
}

function isHumanEscalationIntent(text: string): boolean {
  const n = normalizeText(text);
  return /(humano|persona|asesor|reclamo|queja|hablar con alguien|soporte)/.test(
    n,
  );
}

function isFollowUpMessage(text: string): boolean {
  const n = normalizeText(text.trim());
  return (
    n.length <= 45 &&
    /^(y |como|donde|cuando|por que|y si|no me|cual|cuanto|mas info|ok|dale|si|si\b)/.test(
      n,
    )
  );
}

export function buildKnowledgeFallbackReply(params: {
  messages: ChatTurn[];
  settings: NahueSettings;
  faqs: KnowledgeFaqItem[];
  customerName?: string | null;
}): NahueReplyResult {
  const history = params.messages;
  const lastUser =
    [...history].reverse().find((m) => m.role === "user")?.content ?? "";
  const alreadyGreeted = history.some((m) => m.role === "assistant");
  const firstName = (params.customerName ?? "").trim().split(/\s+/)[0] ?? "";
  const namePrefix = firstName ? `${firstName}, ` : "";
  const intro = alreadyGreeted
    ? namePrefix
    : `¡Hola${firstName ? ` ${firstName}` : ""}! Soy ${params.settings.assistantName}. `;

  if (isHumanEscalationIntent(lastUser)) {
    return {
      reply: `${intro}puedo pasarte directo con atención humana en **${params.settings.businessName}**. Escribinos a **${params.settings.escalationContact}** y seguimos tu caso al instante.`,
      source: "knowledge_base",
      needsHuman: true,
      matchedFaqId: null,
    };
  }

  let matched = matchKnowledgeFaq(lastUser, params.faqs);

  // Continuidad conversacional ante repreguntas cortas
  if (!matched && isFollowUpMessage(lastUser) && history.length > 1) {
    for (let i = history.length - 2; i >= 0; i -= 1) {
      const prev = history[i];
      if (!prev || prev.role !== "user") continue;
      const prevMatch = matchKnowledgeFaq(prev.content, params.faqs);
      if (prevMatch) {
        matched = prevMatch;
        return {
          reply: `${namePrefix}sobre **${prevMatch.question}**: ${prevMatch.answer} Si necesitás confirmación puntual, escribinos a **${params.settings.escalationContact}**.`,
          source: "knowledge_base",
          needsHuman: false,
          matchedFaqId: prevMatch.id,
        };
      }
    }
  }

  if (matched) {
    return {
      reply: `${intro}${matched.answer}`,
      source: "knowledge_base",
      needsHuman: false,
      matchedFaqId: matched.id,
    };
  }

  if (/gracias|genial|perfecto|listo|chau|joya/.test(normalizeText(lastUser))) {
    return {
      reply: `${namePrefix}¡de nada! Acá estoy cuando necesites algo más.`,
      source: "knowledge_base",
      needsHuman: false,
      matchedFaqId: null,
    };
  }

  const activeTopics = params.faqs
    .filter((f) => f.active)
    .slice(0, 4)
    .map((f) => `• ${f.question}`)
    .join("\n");

  return {
    reply: `${intro}no encontré una respuesta automática exacta para eso en la base de **${params.settings.businessName}**. Podés consultarme sobre:\n${activeTopics}\n\nSi necesitás atención directa, escribí a **${params.settings.escalationContact}**.`,
    source: "knowledge_base",
    needsHuman: true,
    matchedFaqId: null,
  };
}

export async function generateNahueReply(params: {
  messages: ChatTurn[];
  settings: NahueSettings;
  faqs: KnowledgeFaqItem[];
  customerName?: string | null;
}): Promise<NahueReplyResult> {
  const cleanMessages = params.messages
    .slice(-12)
    .map((m) => ({ role: m.role, content: m.content.trim().slice(0, 1500) }))
    .filter((m) => m.content.length > 0);

  const alreadyGreeted = cleanMessages.some((m) => m.role === "assistant");
  const firstUserIdx = cleanMessages.findIndex((m) => m.role === "user");
  const llmTurns =
    firstUserIdx >= 0 ? cleanMessages.slice(firstUserIdx) : cleanMessages;

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || llmTurns.length === 0) {
    return buildKnowledgeFallbackReply({
      messages: cleanMessages,
      settings: params.settings,
      faqs: params.faqs,
      customerName: params.customerName,
    });
  }

  const faqContext = params.faqs
    .filter((f) => f.active)
    .map((f) => `- Pregunta: ${f.question}\n  Respuesta oficial: ${f.answer}`)
    .join("\n");

  const systemInstruction = `Sos ${params.settings.assistantName}, el asistente oficial de ${params.settings.businessName}.
Tono requerido: ${params.settings.tone}.
Reglas: ${params.settings.systemRules}
${params.customerName ? `Nombre del cliente: ${params.customerName}. Llamalo por su nombre de forma natural.` : ""}
${alreadyGreeted ? "Ya saludaste al iniciar: NO repitas 'Hola' ni 'Soy Nahue'; andá directo a responder." : "Saludá amablemente solo en esta primera respuesta."}
Si no podés resolver algo o piden atención personal, derivá a: ${params.settings.escalationContact}.

Base de conocimiento oficial del negocio:
${faqContext || "Sin preguntas frecuentes cargadas todavía."}`;

  for (const model of ["gemini-2.5-flash", "gemini-2.0-flash"]) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 14000);
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents: llmTurns.map((t) => ({
              role: t.role === "assistant" ? "model" : "user",
              parts: [{ text: t.content }],
            })),
            generationConfig: { temperature: 0.4, maxOutputTokens: 600 },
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
        const rawText = data.candidates?.[0]?.content?.parts
          ?.map((p) => p.text ?? "")
          .join("")
          .trim();

        if (rawText) {
          const reply = alreadyGreeted
            ? stripRepeatedGreeting(rawText) || rawText
            : rawText;
          const lastUser =
            [...cleanMessages].reverse().find((m) => m.role === "user")
              ?.content ?? "";
          return {
            reply,
            source: "gemini",
            needsHuman: isHumanEscalationIntent(lastUser),
            matchedFaqId: null,
          };
        }
      }
    } catch {
      // Fallback al siguiente modelo o a la base de conocimiento local
    }
  }

  return buildKnowledgeFallbackReply({
    messages: cleanMessages,
    settings: params.settings,
    faqs: params.faqs,
    customerName: params.customerName,
  });
}
