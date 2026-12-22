import { callLlmText, getConfiguredProviders } from "@/modules/ai/llm";
import {
  applyAdminOperations,
  clearPendingAdminAction,
  getNahueState,
  getPendingAdminAction,
  isAuthorizedAdminPhone,
  savePendingAdminAction,
  type AdminOperation,
  type CatalogItem,
  type NahueSettings,
  type NahueState,
} from "@/modules/ai/store";

export interface AdminMessageResponse {
  authorized: boolean;
  reply: string;
  status:
    | "unauthorized"
    | "awaiting_confirmation"
    | "confirmed"
    | "cancelled"
    | "info"
    | "not_understood";
  transcript?: string;
  pendingSummary?: string;
  historyCode?: string | null;
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function isConfirmMessage(text: string): boolean {
  const n = normalizeText(text).replace(/[.!?,]/g, "");
  return /^(si|sí|ok|dale|confirmar|confirmo|aprobado|aplicar|guardar|hacelo|listo|yes)$/.test(
    n,
  );
}

function isCancelMessage(text: string): boolean {
  const n = normalizeText(text).replace(/[.!?,]/g, "");
  return /^(no|cancelar|cancelo|anular|dejalo|descartar|nop)$/.test(n);
}

const STOP_WORDS = new Set([
  "de",
  "del",
  "la",
  "las",
  "el",
  "los",
  "un",
  "una",
  "con",
  "por",
  "para",
  "en",
  "al",
]);

function findBestCatalogMatch(
  normalizedInput: string,
  catalog: CatalogItem[],
): CatalogItem | null {
  // 1. Coincidencia exacta por inclusión del nombre completo
  const exact = catalog.find((c) => {
    const cn = normalizeText(c.name);
    return cn.length >= 2 && normalizedInput.includes(cn);
  });
  if (exact) return exact;

  // 2. Coincidencia parcial inteligente (ej: "Subí Sombrero Gaucho a 92 mil" -> "Sombrero Gaucho Lana de Oveja")
  let best: { item: CatalogItem; score: number } | null = null;
  for (const item of catalog) {
    const tokens = normalizeText(item.name)
      .split(/\s+/)
      .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
    if (tokens.length === 0) continue;

    let matched = 0;
    for (const token of tokens) {
      if (normalizedInput.includes(token)) matched += 1;
    }

    const ratio = matched / tokens.length;
    if (matched >= 2 || (tokens.length === 1 && matched === 1) || ratio >= 0.6) {
      const score = matched * 10 + ratio;
      if (!best || score > best.score) {
        best = { item, score };
      }
    }
  }
  return best?.item ?? null;
}

function shouldPreferLlmForAdminInput(text: string): boolean {
  const providers = getConfiguredProviders();
  if (!providers.openai && !providers.gemini) return false;
  const n = normalizeText(text);
  // Comandos explícitos o muy cortos van directo al parser determinístico
  if (
    /^(?:\/|revert|reverte|reverti|deshace|apaga|prende|pausa|reactiva)/.test(n)
  ) {
    return false;
  }
  const priceMatches = text.match(/(?:\$\s*\d[\d.,]*|\b\d+(?:[.,]\d+)?\s*(?:mil|k)\b)/gi);
  // Si el audio/texto trae múltiples precios o una descripción rica (>11 palabras), OpenAI extrae nombre + descripción + múltiples operaciones con mucha mejor precisión
  const wordCount = n.split(/\s+/).filter(Boolean).length;
  return (priceMatches?.length ?? 0) >= 2 || wordCount >= 12;
}

function parsePriceAmount(raw: string): number | null {
  // Soporta "$22.000", "22000", "22 mil", "22.5k"
  const milMatch = raw.match(/(\d+(?:[.,]\d+)?)\s*(?:mil|k)\b/i);
  if (milMatch) {
    const base = Number(milMatch[1]!.replace(",", "."));
    if (Number.isFinite(base) && base > 0) return Math.round(base * 1000);
  }
  const numMatch = raw.match(/\$?\s*(\d{1,3}(?:[.,]\d{3})+|\d{3,7})/);
  if (!numMatch) return null;
  const cleaned = numMatch[1]!.replace(/[.,]/g, "");
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function buildInfoReply(text: string, state: NahueState): string | null {
  const n = normalizeText(text).replace(/[!¡?¿.,]/g, "").trim();

  // Saludo rápido en Modo Administrador (ej: "Hola", "Hola soy Nahuel", "Buenas")
  if (
    /^(hola|buenas|buen dia|buenas tardes|buenas noches|que tal|hey)(\s+(soy\s+)?[a-z\s]{1,24})?$/.test(
      n,
    )
  ) {
    return `¡Hola **${state.settings.adminName}**! 👋 Modo Administrador de **${state.settings.businessName}** activo (Bot: **${state.settings.botEnabled ? "PRENDIDO" : "APAGADO"}**).\n\nPodés mandarme texto o una nota de voz con lo que quieras actualizar, por ejemplo:\n• "Agregá Sombrero Gaucho Lana de Oveja a $85.000"\n• "Subí Sombrero Gaucho a $92.000"\n• "Apagá el bot" / "Prendé el bot"\n• Escribí **/estado**, **/historial** o **/ayuda**.\n\nSiempre te voy a mostrar un resumen y pedirte **SÍ** antes de guardar.`;
  }

  if (/^\/?(ayuda|help|comandos)$/.test(n)) {
    return `Modo Administrador activo para **${state.settings.adminName}** (${state.settings.businessName}).\nPodés hablarme en lenguaje natural (texto o audio) o usar comandos:\n• "Apagá el bot" / "Prendé el bot"\n• "Agregá Sombrero Gaucho Lana de Oveja a $85.000"\n• "Subí Sombrero Gaucho a $92.000"\n• "Sin stock Sombrero Fedora Pelo de Conejo"\n• "Horario nuevo: lunes a sábado de 10 a 20 hs"\n• "Pausá el bot con +549..." / "Reactivá +549..."\n• "/estado", "/historial" o "Revertí el último cambio"\n\nSiempre te voy a mostrar un resumen para que confirmes con **SÍ** antes de guardar.`;
  }

  if (/^\/?(estado|catalogo|precios|resumen)/.test(n) || /que precios hay|mostrame el catalogo|ver catalogo|como esta configurado/.test(n)) {
    const items =
      state.catalog.length > 0
        ? state.catalog
            .map(
              (c) =>
                `• ${c.name}: $${c.price.toLocaleString("es-AR")} (${c.available ? "Disponible" : "Sin stock"})`,
            )
            .join("\n")
        : "• Todavía no hay productos cargados. Podés decirme: \"Agregá Sombrero Gaucho a $85.000\".";
    return `Estado actual de **${state.settings.businessName}** (Bot: **${state.settings.botEnabled ? "PRENDIDO" : "APAGADO"}** | Motor: ${state.settings.aiProvider.toUpperCase()}):\nHorario: ${state.settings.businessHours}\nTono: ${state.settings.tone}\nChats pausados: ${state.pausedPhones.length}\n\nCatálogo:\n${items}`;
  }

  if (/^\/?historial/.test(n) || /ver historial|ultimos cambios|últimos cambios/.test(n)) {
    if (state.history.length === 0) {
      return "Todavía no hay cambios confirmados en el historial.";
    }
    const list = state.history
      .slice(0, 6)
      .map(
        (h) =>
          `• **${h.code}** (${new Date(h.createdAt).toLocaleString("es-AR")}): ${h.summary}${h.revertedAt ? " [REVERTIDO]" : ""}`,
      )
      .join("\n");
    return `Últimos cambios registrados:\n${list}\n\nSi querés volver atrás alguno, decime "Revertí ${state.history[0]!.code}" o "Revertí el último cambio".`;
  }

  // Reversión solicitada cuando no existe ningún cambio revertible
  if (/^(?:\/?revertir|reverte|reverti|deshace|deshacer|volv[eé] atras)/.test(n)) {
    const codeMatch = text.match(/REV-\d{3}/i);
    const target = codeMatch
      ? state.history.find(
          (h) => h.code.toLowerCase() === codeMatch[0]!.toLowerCase(),
        )
      : state.history.find((h) => !h.revertedAt);

    if (!target) {
      return codeMatch
        ? `No encontré el cambio **${codeMatch[0]!.toUpperCase()}** en el historial.`
        : "Todavía no hay cambios activos en el historial para revertir.";
    }
    if (target.revertedAt) {
      return `El cambio **${target.code}** ya fue revertido anteriormente.`;
    }
  }

  return null;
}

function parseDeterministicAdminPlan(
  text: string,
  state: NahueState,
): { summary: string; operations: AdminOperation[] } | null {
  const n = normalizeText(text);

  // 1. Reversión explícita
  if (/^(?:\/?revertir|reverte|reverti|deshace|deshacer|volvé atras|volve atras)/.test(n)) {
    const codeMatch = text.match(/REV-\d{3}/i);
    const target = codeMatch
      ? state.history.find(
          (h) => h.code.toLowerCase() === codeMatch[0]!.toLowerCase(),
        )
      : state.history.find((h) => !h.revertedAt);

    if (!target) {
      return null;
    }
    return {
      summary: `Revertir el cambio **${target.code}** ("${target.summary}") y restaurar los valores anteriores en la base de datos.`,
      operations: [{ type: "revert_change", changeIdOrCode: target.code }],
    };
  }

  // 2. Pausar o reactivar bot con un cliente puntual
  const phoneMatch = text.match(/(\+?\d[\d\s-]{7,16}\d)/);
  if (phoneMatch && /(pausa|pausá|frena|frená|detene|reactiva|reactivá|activa|activá)/.test(n)) {
    const paused = /(pausa|pausá|frena|frená|detene)/.test(n);
    const targetPhone = phoneMatch[1]!.replace(/\s+/g, "");
    return {
      summary: `${paused ? "Pausar" : "Reactivar"} respuestas automáticas para el cliente **${targetPhone}**.`,
      operations: [{ type: "pause_customer", phone: targetPhone, paused }],
    };
  }

  // 2b. Apagar o prender el bot globalmente (sin número de cliente)
  if (!phoneMatch && /(apaga|apagar|desactiva|desactivar|pausa|pausar|frena|frenar|prende|prender|enciende|encende|encender|activa|activar|reactiva|reactivar).*(bot|asistente|nahue|respuestas)/.test(n)) {
    const turnOff = /(apaga|apagar|desactiva|desactivar|pausa|pausar|frena|frenar)/.test(n) &&
      !/(prende|prender|enciende|encende|encender|reactiva|reactivar)/.test(n);
    return {
      summary: turnOff
        ? `**Apagar el bot** de ${state.settings.businessName} (no responderá automáticamente a ningún cliente hasta que lo vuelvas a prender).`
        : `**Prender el bot** de ${state.settings.businessName} (volverá a responder automáticamente a los clientes).`,
      operations: [
        { type: "update_settings", patch: { botEnabled: !turnOff } },
      ],
    };
  }

  // 3. Cambio de proveedor IA
  if (/(usa|usá|cambia|cambiá|pasate|pasar).*(openai|chatgpt|gemini)/.test(n)) {
    const provider = /(openai|chatgpt)/.test(n) ? "openai" : "gemini";
    return {
      summary: `Cambiar el motor de IA principal de **${state.settings.aiProvider.toUpperCase()}** a **${provider.toUpperCase()}**.`,
      operations: [{ type: "update_settings", patch: { aiProvider: provider } }],
    };
  }

  // 4. Cambio de tono
  const toneMatch = n.match(/tono\s+(?:a\s+)?(cercano|formal|comercial)/);
  if (toneMatch) {
    const tone = toneMatch[1] as NahueSettings["tone"];
    return {
      summary: `Cambiar el tono del asistente de **${state.settings.tone}** a **${tone}**.`,
      operations: [{ type: "update_settings", patch: { tone } }],
    };
  }

  // 5. Cambio de horario
  const hoursMatch = text.match(
    /(?:horario|abrimos|atendemos)(?:\s+nuevo|\s+es|\s+ser[aá])?[:\s]+(.+)/i,
  );
  if (hoursMatch && hoursMatch[1] && hoursMatch[1].trim().length >= 4) {
    const nextHours = hoursMatch[1].trim();
    return {
      summary: `Actualizar horario del negocio:\n• Antes: ${state.settings.businessHours}\n• Ahora: **${nextHours}**`,
      operations: [
        { type: "update_settings", patch: { businessHours: nextHours } },
      ],
    };
  }

  // 6. Eliminar producto existente
  if (/(elimina|eliminá|borra|borrá|saca|sacá|quita|quitá)/.test(n)) {
    const matchedItem = findBestCatalogMatch(n, state.catalog);
    if (matchedItem) {
      return {
        summary: `Eliminar **${matchedItem.name}** ($${matchedItem.price.toLocaleString("es-AR")} ${matchedItem.currency}) del catálogo oficial.`,
        operations: [{ type: "delete_catalog", nameOrId: matchedItem.id }],
      };
    }
  }

  // 7. Marcar sin stock / disponible en producto existente
  if (/(sin stock|agotado|pausa|pausá|desactiva|hay stock|disponible|activa|reactivá)/.test(n)) {
    const matchedItem = findBestCatalogMatch(n, state.catalog);
    if (matchedItem) {
      const available = /(hay stock|disponible|activa|reactivá)/.test(n) &&
        !/(sin stock|no hay stock|agotado|pausa|pausá|desactiva)/.test(n);
      return {
        summary: `Marcar **${matchedItem.name}** como **${available ? "Disponible" : "Sin stock / Pausado"}**.`,
        operations: [
          {
            type: "toggle_catalog",
            nameOrId: matchedItem.id,
            available,
          },
        ],
      };
    }
  }

  // 8. Cambio de precio o alta de producto (ej: "Subí Sombrero Gaucho a $92.000", "Agregá Sombrero Fedora a 120 mil")
  const price = parsePriceAmount(text);
  if (price) {
    const matchedItem = findBestCatalogMatch(n, state.catalog);
    if (matchedItem) {
      return {
        summary: `Actualizar precio de **${matchedItem.name}**:\n• Antes: $${matchedItem.price.toLocaleString("es-AR")}\n• Nuevo: **$${price.toLocaleString("es-AR")} ${matchedItem.currency}**`,
        operations: [
          {
            type: "upsert_catalog",
            name: matchedItem.name,
            price,
          },
        ],
      };
    }

    const addMatch = text.match(
      /(?:agreg[aá]|carg[aá]|cre[aá]|sum[aá]|pon[eé]|nuevo\s+(?:producto|sombrero|modelo)[:\s]+|precio\s+de|sub[ií]|baj[aá]|cambi[aá])\s*(?:el\s+|la\s+|un\s+|una\s+)?(.+?)(?:\s+(?:a|en|por|=|sale|cuesta))?\s+\$?\s*\d/i,
    );
    if (addMatch && addMatch[1]) {
      const productName = addMatch[1].trim().replace(/["':,-]+$/, "").replace(/^["']+/, "");
      if (productName.length >= 2) {
        return {
          summary: `Guardar producto **${productName}** con precio **$${price.toLocaleString("es-AR")} ARS** en el catálogo oficial de ${state.settings.businessName}.`,
          operations: [
            {
              type: "upsert_catalog",
              name: productName,
              price,
              category: "Sombreros",
              available: true,
            },
          ],
        };
      }
    }
  }

  // 9. Alta o actualización rápida de FAQ (ej: "FAQ: ¿Tienen estacionamiento? -> Sí, cochera gratis")
  const faqArrowMatch = text.match(
    /(?:agreg[aá]\s+)?(?:faq|pregunta)[:\s]+(.+?)\s*(?:->|=>|respuesta:)\s*(.+)/i,
  );
  if (faqArrowMatch && faqArrowMatch[1] && faqArrowMatch[2]) {
    const question = faqArrowMatch[1].trim();
    const answer = faqArrowMatch[2].trim();
    if (question.length >= 3 && answer.length >= 3) {
      return {
        summary: `Guardar pregunta frecuente:\n• Pregunta: **${question}**\n• Respuesta: ${answer}`,
        operations: [{ type: "upsert_faq", question, answer }],
      };
    }
  }

  // 10. Contacto de derivación
  const contactMatch = text.match(
    /(?:contacto|derivaci[oó]n|escalaci[oó]n)(?:\s+nuevo|\s+es|\s+a)?[:\s]+(.+)/i,
  );
  if (contactMatch && contactMatch[1] && contactMatch[1].trim().length >= 4) {
    const nextContact = contactMatch[1].trim();
    return {
      summary: `Actualizar contacto de derivación humana:\n• Antes: ${state.settings.escalationContact}\n• Ahora: **${nextContact}**`,
      operations: [
        { type: "update_settings", patch: { escalationContact: nextContact } },
      ],
    };
  }

  // 11. Regla rápida nueva
  const ruleMatch = text.match(/(?:regla|instrucci[oó]n|record[aá]|aclar[aá])[:\s]+(.+)/i);
  if (ruleMatch && ruleMatch[1]) {
    const addedRule = ruleMatch[1].trim();
    const combinedRules = `${state.settings.systemRules} ${addedRule}`.trim();
    return {
      summary: `Agregar nueva regla comercial al asistente:\n• "${addedRule}"`,
      operations: [
        { type: "update_settings", patch: { systemRules: combinedRules } },
      ],
    };
  }

  return null;
}

async function parseLlmAdminPlan(
  text: string,
  state: NahueState,
): Promise<{ summary: string; operations: AdminOperation[] } | null> {
  const catalogJson = JSON.stringify(
    state.catalog.map((c) => ({
      id: c.id,
      name: c.name,
      price: c.price,
      available: c.available,
    })),
  );
  const historyJson = JSON.stringify(
    state.history.slice(0, 5).map((h) => ({
      code: h.code,
      summary: h.summary,
      revertedAt: h.revertedAt,
    })),
  );

  const systemInstruction = `Sos el parser administrativo del sistema Nahue. El dueño autorizado (${state.settings.adminName}) quiere modificar parámetros, precios, catálogo, reglas o revertir un cambio usando lenguaje natural.
Interpretá su mensaje y devolvé ÚNICAMENTE un JSON válido con esta forma exacta:
{
  "understood": true | false,
  "summary": "Resumen claro y breve en español del antes y después para pedir confirmación al dueño",
  "operations": [ ... ]
}

Operaciones permitidas en "operations":
- {"type":"upsert_catalog","name":"string","price":number,"category":"string (opcional)","description":"string (opcional)","available":true|false}
- {"type":"toggle_catalog","nameOrId":"string","available":true|false}
- {"type":"delete_catalog","nameOrId":"string"}
- {"type":"update_settings","patch":{"botEnabled":true|false,"businessHours":"...","tone":"cercano"|"formal"|"comercial","aiProvider":"gemini"|"openai","businessName":"...","escalationContact":"...","systemRules":"...","greeting":"..."}}
- {"type":"upsert_faq","question":"string","answer":"string","keywords":["string"]}
- {"type":"toggle_faq","questionOrId":"string","active":true|false}
- {"type":"pause_customer","phone":"string","paused":true|false}
- {"type":"revert_change","changeIdOrCode":"REV-001 (opcional; omitir para el último)"}

Estado actual:
- settings.businessHours: ${state.settings.businessHours}
- settings.tone: ${state.settings.tone}
- settings.aiProvider: ${state.settings.aiProvider}
- settings.escalationContact: ${state.settings.escalationContact}
- settings.systemRules: ${state.settings.systemRules}
- catalog: ${catalogJson}
- recentHistory: ${historyJson}

Si el mensaje no solicita un cambio concreto o es ambiguo, devolvé {"understood":false,"summary":"","operations":[]}.`;

  const llmRes = await callLlmText({
    preferredProvider: state.settings.aiProvider,
    systemInstruction,
    messages: [{ role: "user", content: text }],
    temperature: 0.1,
    maxTokens: 500,
    jsonMode: true,
  });

  if (!llmRes?.text) return null;

  try {
    const parsed = JSON.parse(llmRes.text) as {
      understood?: boolean;
      summary?: string;
      operations?: AdminOperation[];
    };
    if (
      parsed.understood &&
      typeof parsed.summary === "string" &&
      parsed.summary.trim().length > 0 &&
      Array.isArray(parsed.operations) &&
      parsed.operations.length > 0
    ) {
      return {
        summary: parsed.summary.trim(),
        operations: parsed.operations,
      };
    }
  } catch {
    return null;
  }

  return null;
}

export async function processAdminMessage(params: {
  fromPhone: string;
  text: string;
  inputType: "text" | "audio";
  channel: "whatsapp" | "web";
  transcript?: string;
}): Promise<AdminMessageResponse> {
  const state = getNahueState();
  const cleanText = params.text.trim();

  if (!isAuthorizedAdminPhone(params.fromPhone, state.settings)) {
    return {
      authorized: false,
      status: "unauthorized",
      reply:
        "Este número no está autorizado para el Modo Administrador de Nahuel.",
    };
  }

  const pending = getPendingAdminAction(params.fromPhone);

  // 1. Si hay confirmación pendiente, validamos Sí / No antes de aplicar
  if (pending) {
    if (isConfirmMessage(cleanText)) {
      const applied = applyAdminOperations({
        operations: pending.operations,
        summary: pending.summary,
        actorPhone: params.fromPhone,
        actorName: state.settings.adminName,
        channel: params.channel,
        inputType: pending.inputType,
        rawCommand: pending.transcript ?? pending.rawInput,
      });
      clearPendingAdminAction(params.fromPhone);

      return {
        authorized: true,
        status: "confirmed",
        transcript: params.transcript,
        historyCode: applied.entry?.code ?? null,
        reply: applied.ok
          ? `✅ Confirmado y guardado (${applied.entry?.code}).\n${pending.summary}\n\nLa próxima consulta de clientes ya responde con este dato actualizado.`
          : `⚠️ ${applied.message}`,
      };
    }

    if (isCancelMessage(cleanText)) {
      clearPendingAdminAction(params.fromPhone);
      return {
        authorized: true,
        status: "cancelled",
        transcript: params.transcript,
        reply:
          "🛑 Cambio cancelado. No se modificó nada en la base de datos.",
      };
    }
  }

  // 2. Consultas informativas rápidas (no modifican datos)
  const infoReply = buildInfoReply(cleanText, state);
  if (infoReply) {
    return {
      authorized: true,
      status: "info",
      transcript: params.transcript,
      reply: params.transcript
        ? `🎙️ Audio entendido: "${params.transcript}"\n\n${infoReply}`
        : infoReply,
    };
  }

  // 3. Parsear cambio: prioriza LLM en audios descriptivos/multi-producto; usa parser determinístico rápido en comandos directos
  let plan: { summary: string; operations: AdminOperation[] } | null = null;
  if (shouldPreferLlmForAdminInput(cleanText)) {
    plan =
      (await parseLlmAdminPlan(cleanText, state)) ??
      parseDeterministicAdminPlan(cleanText, state);
  } else {
    plan =
      parseDeterministicAdminPlan(cleanText, state) ??
      (await parseLlmAdminPlan(cleanText, state));
  }

  if (!plan || plan.operations.length === 0) {
    if (pending) {
      return {
        authorized: true,
        status: "awaiting_confirmation",
        transcript: params.transcript,
        pendingSummary: pending.summary,
        reply: `${params.transcript ? `🎙️ Audio transcripto: "${params.transcript}"\n\n` : ""}Seguís teniendo un cambio pendiente de confirmación:\n${pending.summary}\n\nRespondé **SÍ** para aplicarlo, **NO** para cancelarlo, o enviá un nuevo comando.`,
      };
    }
    return {
      authorized: true,
      status: "not_understood",
      transcript: params.transcript,
      reply: `${params.transcript ? `🎙️ Audio transcripto: "${params.transcript}"\n\n` : ""}No identifiqué qué cambio aplicar todavía. Podés decirme por ejemplo:\n• "Agregá Sombrero Gaucho Lana de Oveja a $85.000"\n• "Subí Sombrero Gaucho a $92.000"\n• "Horario nuevo: lunes a sábado de 10 a 20 hs"\n• "Revertí el último cambio"\nEscribí **/ayuda** para ver todas las opciones.`,
    };
  }

  savePendingAdminAction({
    adminPhone: params.fromPhone,
    rawInput: cleanText,
    inputType: params.inputType,
    transcript: params.transcript,
    summary: plan.summary,
    operations: plan.operations,
  });

  const heardBanner = params.transcript
    ? `🎙️ Audio entendido: "${params.transcript}"\n\n`
    : "";

  return {
    authorized: true,
    status: "awaiting_confirmation",
    transcript: params.transcript,
    pendingSummary: plan.summary,
    reply: `${heardBanner}📋 **Resumen del cambio pendiente:**\n${plan.summary}\n\n¿Confirmás aplicarlo en la base de datos? Respondé **SÍ** para guardar o **NO** para cancelar.`,
  };
}
