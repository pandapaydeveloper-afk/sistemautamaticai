import { callLlmText } from "@/modules/ai/llm";
import type {
  CatalogItem,
  ClubMember,
  CustomerIntent,
  KnowledgeFaqItem,
  MembershipTier,
  NahueSettings,
} from "@/modules/ai/store";

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export interface NahueReplyResult {
  reply: string;
  source: "gemini" | "openai" | "knowledge_base";
  needsHuman: boolean;
  matchedFaqId: string | null;
  detectedName?: string | null;
  intent?: CustomerIntent;
  interest?: string | null;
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

export function matchCatalogItems(
  userText: string,
  catalog: CatalogItem[],
): CatalogItem[] {
  const normalized = normalizeText(userText);
  const scored: Array<{ item: CatalogItem; score: number }> = [];

  for (const item of catalog) {
    let score = 0;
    const nName = normalizeText(item.name);
    if (nName && normalized.includes(nName)) {
      score += 4;
    } else {
      const words = nName.split(/\s+/).filter((w) => w.length >= 3);
      for (const w of words) {
        if (normalized.includes(w)) score += 2;
      }
    }
    if (item.category && normalized.includes(normalizeText(item.category))) {
      score += 1;
    }
    if (score > 0) scored.push({ item, score });
  }

  return scored.sort((a, b) => b.score - a.score).map((s) => s.item);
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

function isPriceOrCatalogQuery(text: string): boolean {
  const n = normalizeText(text);
  return /(precio|precios|cuanto sale|cuanto cuesta|valor|vale|catalogo|lista|promo|promocion|stock|tienen)/.test(
    n,
  );
}

const NON_NAME_WORDS = new Set([
  "hola",
  "buenas",
  "buenos",
  "dias",
  "tardes",
  "noches",
  "si",
  "no",
  "ok",
  "dale",
  "gracias",
  "genial",
  "perfecto",
  "listo",
  "chau",
  "precio",
  "precios",
  "catalogo",
  "sombrero",
  "sombreros",
  "envio",
  "envios",
  "talle",
  "talles",
  "pago",
  "pagos",
  "cliente",
  "nuevo",
  "nueva",
  "de",
  "del",
  "en",
  "el",
  "la",
  "un",
  "una",
  "para",
  "por",
  "con",
  "quiero",
  "busco",
  "necesito",
  "interesado",
  "interesada",
  "consultando",
  "escribo",
  "jujuy",
  "salta",
  "argentina",
  "andino",
  "nahue",
]);

function toProperCaseName(raw: string): string {
  return raw
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

export function extractCustomerNameFromText(
  text: string,
  previousTurns: ChatTurn[] = [],
): string | null {
  const clean = text.trim();
  if (!clean) return null;

  const explicitPatterns = [
    /(?:me\s+llamo|mi\s+nombre\s+es|llamame)\s+([a-záéíóúüñ]{2,20}(?:\s+[a-záéíóúüñ]{2,20})?)/i,
    /\bsoy\s+([a-záéíóúüñ]{2,20}(?:\s+[a-záéíóúüñ]{2,20})?)/i,
  ];

  for (const regex of explicitPatterns) {
    const match = clean.match(regex);
    if (match?.[1]) {
      const words = match[1].trim().split(/\s+/);
      const filtered: string[] = [];
      for (const word of words) {
        if (NON_NAME_WORDS.has(normalizeText(word))) break;
        filtered.push(word);
      }
      if (filtered.length > 0) {
        return toProperCaseName(filtered.join(" "));
      }
    }
  }

  // Si el turno anterior del asistente pidió el nombre, aceptar respuesta corta (1-2 palabras solo letras)
  const lastAssistant = [...previousTurns]
    .reverse()
    .find((m) => m.role === "assistant");
  const askedForName =
    lastAssistant &&
    /(como te llamas|tu nombre|con quien hablo|decime tu nombre)/i.test(
      normalizeText(lastAssistant.content),
    );

  if (askedForName && !/[0-9?$@]/.test(clean) && clean.length <= 32) {
    const stripped = clean
      .replace(/^(?:hola[,!\s]+|buenas[,!\s]+)/i, "")
      .replace(/[.!,]+$/g, "")
      .trim();
    const words = stripped.split(/\s+/).filter(Boolean);
    if (
      words.length >= 1 &&
      words.length <= 2 &&
      words.every(
        (w) =>
          /^[a-záéíóúüñ]{2,20}$/i.test(w) &&
          !NON_NAME_WORDS.has(normalizeText(w)),
      )
    ) {
      return toProperCaseName(words.join(" "));
    }
  }

  return null;
}

export function analyzeCustomerMessage(
  text: string,
  catalog: CatalogItem[],
): { intent: CustomerIntent; interest: string | null } {
  const n = normalizeText(text);
  const catalogMatches = matchCatalogItems(text, catalog);

  let intent: CustomerIntent = "general";
  if (isHumanEscalationIntent(text)) {
    intent = "soporte";
  } else if (
    /(quiero comprar|quiero llevar|me lo llevo|lo llevo|reservar|encargar|hacer pedido|pedir uno|como compro|link de pago|quiero el |quiero un |comprar)/.test(
      n,
    )
  ) {
    intent = "compra";
  } else if (
    /(talle|medida|centimetro|cm|envio|envios|entrega|despacho|correo|pago|pagar|cuotas|transferencia|mercado pago|tarjeta|efectivo)/.test(
      n,
    )
  ) {
    intent = "talles_envios";
  } else if (isPriceOrCatalogQuery(text) || catalogMatches.length > 0) {
    intent = "consulta_precio";
  }

  let interest: string | null = catalogMatches[0]?.name ?? null;
  if (!interest) {
    if (/(pelo de conejo|conejo)/.test(n)) {
      interest = "Sombrero pelo de conejo";
    } else if (/(lana de oveja|lana|oveja)/.test(n)) {
      interest = "Sombrero lana de oveja";
    } else if (/(talle|medida)/.test(n)) {
      interest = "Talles y medidas";
    } else if (/(envio|entrega|despacho)/.test(n)) {
      interest = "Envíos a todo el país";
    } else if (/(pago|mercado pago|cuotas|transferencia|tarjeta)/.test(n)) {
      interest = "Medios de pago";
    } else if (intent === "consulta_precio" || intent === "compra") {
      interest = "Catálogo de sombreros Andino";
    }
  }

  return { intent, interest };
}

function alreadyAskedCustomerName(history: ChatTurn[]): boolean {
  return history.some(
    (m) =>
      m.role === "assistant" &&
      /(como te llamas|tu nombre|con quien hablo|decime tu nombre)/i.test(
        normalizeText(m.content),
      ),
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

function formatCatalogLine(item: CatalogItem): string {
  const stockTag =
    typeof item.stockQuantity === "number"
      ? item.stockQuantity > 0
        ? `Disponible (${item.stockQuantity} u.)`
        : "Sin stock por ahora"
      : item.available
        ? "Disponible"
        : "Sin stock por ahora";
  const detail = [item.specs, item.description].filter(Boolean).join(" • ");
  return `• **${item.name}** — $${item.price.toLocaleString("es-AR")} ${item.currency} (${stockTag})${detail ? `: ${detail}` : ""}`;
}

export function buildKnowledgeFallbackReply(params: {
  messages: ChatTurn[];
  settings: NahueSettings;
  faqs: KnowledgeFaqItem[];
  catalog?: CatalogItem[];
  customerName?: string | null;
  clubInfo?: { member: ClubMember; tier: MembershipTier } | null;
  membershipTiers?: MembershipTier[];
  storeUrl?: string | null;
}): NahueReplyResult {
  const history = params.messages;
  const catalog = params.catalog ?? [];
  const lastUser =
    [...history].reverse().find((m) => m.role === "user")?.content ?? "";
  const previousTurns = history.slice(0, -1);
  const detectedName = extractCustomerNameFromText(lastUser, previousTurns);
  const effectiveName = detectedName || params.customerName?.trim() || null;
  const analysis = analyzeCustomerMessage(lastUser, catalog);
  const alreadyGreeted = history.some((m) => m.role === "assistant");
  const shouldAskName = !effectiveName && !alreadyAskedCustomerName(history);
  const nameAskSuffix = shouldAskName
    ? "\n\n¿Cómo te llamás así te atiendo mejor?"
    : "";
  const firstName = (effectiveName ?? "").trim().split(/\s+/)[0] ?? "";
  const namePrefix = firstName ? `${firstName}, ` : "";
  const intro = alreadyGreeted
    ? namePrefix
    : `¡Hola${firstName ? ` ${firstName}` : ""}! Soy ${params.settings.assistantName}. `;

  const attachMeta = (
    res: Omit<NahueReplyResult, "detectedName" | "intent" | "interest">,
    appendNameQuestion = true,
  ): NahueReplyResult => ({
    ...res,
    reply:
      appendNameQuestion &&
      nameAskSuffix &&
      !/(como te llamas|tu nombre)/i.test(normalizeText(res.reply))
        ? `${res.reply}${nameAskSuffix}`
        : res.reply,
    detectedName,
    intent: analysis.intent,
    interest: analysis.interest,
  });

  if (isHumanEscalationIntent(lastUser)) {
    return attachMeta({
      reply: `${intro}puedo pasarte directo con atención humana en **${params.settings.businessName}**. Escribinos a **${params.settings.escalationContact}** y seguimos tu caso al instante.`,
      source: "knowledge_base",
      needsHuman: true,
      matchedFaqId: null,
    });
  }

  // Consulta puntual por productos o precios del catálogo actualizado
  const catalogMatches = matchCatalogItems(lastUser, catalog);
  if (catalogMatches.length > 0) {
    const lines = catalogMatches.slice(0, 4).map(formatCatalogLine).join("\n");
    const clubBenefit = params.clubInfo
      ? `\n\nPor ser **${params.clubInfo.tier.name}** (código \`${params.clubInfo.member.referralCode}\`) tenés **${params.clubInfo.tier.discountPercent}% OFF**${params.clubInfo.tier.freeShipping ? " + envío bonificado" : ""}.`
      : "";
    const buyLink =
      params.settings.storeEnabled && params.storeUrl
        ? `\nPodés comprarlo directo en nuestra tienda online (${params.storeUrl}) con Mercado Pago o ${params.settings.transferDiscountPercent}% OFF por transferencia.`
        : "\nSi querés reservar o pedir alguno, decime cuál y la cantidad.";
    return attachMeta({
      reply: `${intro}esto es lo vigente en **${params.settings.businessName}**:\n${lines}${clubBenefit}${buyLink}`,
      source: "knowledge_base",
      needsHuman: false,
      matchedFaqId: null,
    });
  }

  if (
    params.settings.clubEnabled &&
    /(club|membresia|socio|afiliado|referido|codigo|vip)/.test(
      normalizeText(lastUser),
    )
  ) {
    const activeTiers = (params.membershipTiers ?? []).filter((t) => t.active);
    if (params.clubInfo) {
      return attachMeta({
        reply: `${intro}sos socio activo en **${params.clubInfo.tier.name}**. Tu código es **${params.clubInfo.member.referralCode}** (**${params.clubInfo.tier.discountPercent}% OFF**${params.clubInfo.tier.freeShipping ? " + envío bonificado" : ""} y ${params.clubInfo.tier.affiliateCommissionPercent}% de comisión por referidos).`,
        source: "knowledge_base",
        needsHuman: false,
        matchedFaqId: null,
      });
    }
    if (activeTiers.length > 0) {
      const tiersText = activeTiers
        .map(
          (t) =>
            `• **${t.name}** ($${t.monthlyPrice.toLocaleString("es-AR")}/mes): ${t.discountPercent}% OFF en tienda y WhatsApp${t.freeShipping ? " + envíos gratis" : ""}`,
        )
        .join("\n");
      return attachMeta({
        reply: `${intro}en **${params.settings.businessName}** tenemos el **${params.settings.clubDropTitle}**:\n${tiersText}${params.storeUrl ? `\nPodés pedir tu alta y código de afiliado desde ${params.storeUrl}` : ""}`,
        source: "knowledge_base",
        needsHuman: false,
        matchedFaqId: null,
      });
    }
  }

  if (isPriceOrCatalogQuery(lastUser)) {
    if (catalog.length === 0) {
      return attachMeta({
        reply: `${intro}todavía estamos terminando de cargar los precios y modelos vigentes en el catálogo de **${params.settings.businessName}**. Escribinos a **${params.settings.escalationContact}** y te pasamos la lista al instante.`,
        source: "knowledge_base",
        needsHuman: true,
        matchedFaqId: null,
      });
    }
    const activeLines = catalog
      .filter((c) => c.available)
      .slice(0, 6)
      .map(formatCatalogLine)
      .join("\n");
    return attachMeta({
      reply: `${intro}nuestra lista vigente en **${params.settings.businessName}** es:\n${activeLines || "Por el momento no hay productos activos en stock."}`,
      source: "knowledge_base",
      needsHuman: false,
      matchedFaqId: null,
    });
  }

  let matched = matchKnowledgeFaq(lastUser, params.faqs);

  // Continuidad conversacional ante repreguntas cortas
  if (!matched && isFollowUpMessage(lastUser) && history.length > 1) {
    for (let i = history.length - 2; i >= 0; i -= 1) {
      const prev = history[i];
      if (!prev || prev.role !== "user") continue;
      const prevCatalog = matchCatalogItems(prev.content, catalog);
      if (prevCatalog.length > 0) {
        return attachMeta({
          reply: `${namePrefix}sobre **${prevCatalog[0]!.name}**: cuesta **$${prevCatalog[0]!.price.toLocaleString("es-AR")} ${prevCatalog[0]!.currency}** y actualmente está ${prevCatalog[0]!.available ? "disponible" : "sin stock"}.`,
          source: "knowledge_base",
          needsHuman: false,
          matchedFaqId: null,
        });
      }
      const prevMatch = matchKnowledgeFaq(prev.content, params.faqs);
      if (prevMatch) {
        matched = prevMatch;
        return attachMeta({
          reply: `${namePrefix}sobre **${prevMatch.question}**: ${prevMatch.answer} Si necesitás confirmación puntual, escribinos a **${params.settings.escalationContact}**.`,
          source: "knowledge_base",
          needsHuman: false,
          matchedFaqId: prevMatch.id,
        });
      }
    }
  }

  if (matched) {
    return attachMeta({
      reply: `${intro}${matched.answer}`,
      source: "knowledge_base",
      needsHuman: false,
      matchedFaqId: matched.id,
    });
  }

  if (/(horario|abierto|abren|cierran|atienden|a que hora)/.test(normalizeText(lastUser))) {
    return attachMeta({
      reply: `${intro}nuestro horario vigente en **${params.settings.businessName}** es: **${params.settings.businessHours}**.`,
      source: "knowledge_base",
      needsHuman: false,
      matchedFaqId: null,
    });
  }

  if (/gracias|genial|perfecto|listo|chau|joya/.test(normalizeText(lastUser))) {
    return attachMeta(
      {
        reply: `${namePrefix}¡de nada! Acá estoy cuando necesites algo más.`,
        source: "knowledge_base",
        needsHuman: false,
        matchedFaqId: null,
      },
      false,
    );
  }

  if (detectedName && lastUser.trim().split(/\s+/).length <= 4) {
    return attachMeta(
      {
        reply: `¡Un gusto, ${detectedName}! Contame qué modelo de sombrero, talle o material estás buscando y te ayudo al instante.`,
        source: "knowledge_base",
        needsHuman: false,
        matchedFaqId: null,
      },
      false,
    );
  }

  const activeTopics = params.faqs
    .filter((f) => f.active)
    .slice(0, 4)
    .map((f) => `• ${f.question}`)
    .join("\n");

  return attachMeta({
    reply: `${intro}no encontré una respuesta automática exacta para eso en la base de **${params.settings.businessName}**. Podés consultarme por precios del catálogo o sobre:\n${activeTopics}\n\nSi necesitás atención directa, escribí a **${params.settings.escalationContact}**.`,
    source: "knowledge_base",
    needsHuman: true,
    matchedFaqId: null,
  });
}

export async function generateNahueReply(params: {
  messages: ChatTurn[];
  settings: NahueSettings;
  faqs: KnowledgeFaqItem[];
  catalog?: CatalogItem[];
  customerName?: string | null;
  clubInfo?: { member: ClubMember; tier: MembershipTier } | null;
  membershipTiers?: MembershipTier[];
  storeUrl?: string | null;
}): Promise<NahueReplyResult> {
  const catalog = params.catalog ?? [];
  const cleanMessages = params.messages
    .slice(-12)
    .map((m) => ({ role: m.role, content: m.content.trim().slice(0, 1500) }))
    .filter((m) => m.content.length > 0);

  const alreadyGreeted = cleanMessages.some((m) => m.role === "assistant");
  const firstUserIdx = cleanMessages.findIndex((m) => m.role === "user");
  const llmTurns =
    firstUserIdx >= 0 ? cleanMessages.slice(firstUserIdx) : cleanMessages;

  if (llmTurns.length === 0) {
    return buildKnowledgeFallbackReply({
      messages: cleanMessages,
      settings: params.settings,
      faqs: params.faqs,
      catalog,
      customerName: params.customerName,
      clubInfo: params.clubInfo,
      membershipTiers: params.membershipTiers,
      storeUrl: params.storeUrl,
    });
  }

  const lastUser =
    [...cleanMessages].reverse().find((m) => m.role === "user")?.content ?? "";
  const detectedName = extractCustomerNameFromText(
    lastUser,
    cleanMessages.slice(0, -1),
  );
  const effectiveName = detectedName || params.customerName?.trim() || null;
  const analysis = analyzeCustomerMessage(lastUser, catalog);
  const shouldAskName =
    !effectiveName && !alreadyAskedCustomerName(cleanMessages);

  const faqContext = params.faqs
    .filter((f) => f.active)
    .map((f) => `- Pregunta: ${f.question}\n  Respuesta oficial: ${f.answer}`)
    .join("\n");

  const catalogContext =
    catalog.length > 0
      ? catalog
          .map(
            (c) =>
              `- ${c.name} [${c.category}]: $${c.price.toLocaleString("es-AR")} ${c.currency} | Estado: ${c.available ? `DISPONIBLE${typeof c.stockQuantity === "number" ? ` (${c.stockQuantity} u.)` : ""}` : "SIN STOCK"} | ${[c.specs, c.description].filter(Boolean).join(" • ")}`,
          )
          .join("\n")
      : "Sin productos cargados.";

  const storeContext = params.settings.storeEnabled
    ? `Tienda online activa${params.storeUrl ? `: ${params.storeUrl}` : " (/tienda)"} | Descuento por transferencia: ${params.settings.transferDiscountPercent}% | Envío: $${params.settings.shippingFlatFee.toLocaleString("es-AR")}${params.settings.freeShippingThreshold > 0 ? ` (gratis desde $${params.settings.freeShippingThreshold.toLocaleString("es-AR")})` : ""}. Ofrecé el link directo de la tienda para pagar con Mercado Pago o transferencia cuando quieran comprar.`
    : "Tienda web pausada.";

  const clubContext = params.clubInfo
    ? `ESTE CLIENTE ES SOCIO ACTIVO DEL CLUB ANDINO (${params.clubInfo.tier.name}): código ${params.clubInfo.member.referralCode}, ${params.clubInfo.tier.discountPercent}% OFF automático${params.clubInfo.tier.freeShipping ? ", envío bonificado" : ""}. Reconocé sus beneficios al cotizar.`
    : params.settings.clubEnabled
      ? `Club Andino activo (${params.settings.clubDropTitle}): ${(params.membershipTiers ?? []).filter((t) => t.active).map((t) => `${t.name} $${t.monthlyPrice.toLocaleString("es-AR")}/mes (${t.discountPercent}% OFF)`).join(" | ")}.`
      : "Club Andino inactivo.";

  const systemInstruction = `Sos ${params.settings.assistantName}, el asistente oficial de ventas y atención de ${params.settings.businessName}.
Identidad / Quiénes somos (${params.settings.instagramHandle} — ${params.settings.instagramUrl}): ${params.settings.aboutUsText}
Oficio y materias primas oficiales: 100% lana de oveja (200 g) y pelo de conejo (180 g), sombreros terminados y fieltros/campanas para sombrerería, con envíos a toda Argentina y consultas al exterior.
Horario vigente del negocio: ${params.settings.businessHours}
Tono requerido: ${params.settings.tone}.
Reglas: ${params.settings.systemRules}
${storeContext}
${clubContext}
${effectiveName ? `Nombre del cliente: ${effectiveName}. Llamalo por su nombre de forma natural.` : shouldAskName ? "Todavía no sabés el nombre del cliente: respondé su consulta con claridad y al final preguntale brevemente cómo se llama ('¿Cómo te llamás así te atiendo mejor?') para dejarlo registrado." : ""}
${alreadyGreeted ? "Ya saludaste al iniciar: NO repitas 'Hola' ni 'Soy Nahue'; andá directo a responder." : "Saludá amablemente solo en esta primera respuesta."}
Respondé siempre en UN ÚNICO mensaje completo, claro y conciso; nunca mandes mensajes divididos ni múltiples seguidos hasta que la otra persona vuelva a responder.
Respondé únicamente con precios, productos y disponibilidad reales del catálogo oficial; nunca inventes montos.
Si no podés resolver algo o piden atención personal, derivá a: ${params.settings.escalationContact}.

Catálogo oficial actualizado:
${catalogContext}

Base de conocimiento oficial del negocio:
${faqContext || "Sin preguntas frecuentes cargadas todavía."}`;

  const llmRes = await callLlmText({
    preferredProvider: params.settings.aiProvider,
    systemInstruction,
    messages: llmTurns,
    temperature: 0.35,
    maxTokens: 600,
  });

  if (llmRes?.text) {
    const reply = alreadyGreeted
      ? stripRepeatedGreeting(llmRes.text) || llmRes.text
      : llmRes.text;
    return {
      reply,
      source: llmRes.provider,
      needsHuman: isHumanEscalationIntent(lastUser),
      matchedFaqId: null,
      detectedName,
      intent: analysis.intent,
      interest: analysis.interest,
    };
  }

  return buildKnowledgeFallbackReply({
    messages: cleanMessages,
    settings: params.settings,
    faqs: params.faqs,
    catalog,
    customerName: effectiveName,
    clubInfo: params.clubInfo,
    membershipTiers: params.membershipTiers,
    storeUrl: params.storeUrl,
  });
}
