export interface KnowledgeFaqItem {
  id: string;
  keywords: string[];
  question: string;
  answer: string;
  active: boolean;
}

export interface NahueSettings {
  assistantName: string;
  businessName: string;
  tone: "cercano" | "formal" | "comercial";
  greeting: string;
  autoPurgeMinutes: number;
  escalationContact: string;
  systemRules: string;
}

export interface ActivityLogEntry {
  id: string;
  channel: "web" | "whatsapp";
  userMessage: string;
  replyPreview: string;
  source: "gemini" | "knowledge_base";
  needsHuman: boolean;
  createdAt: string;
}

export interface NahueState {
  settings: NahueSettings;
  faqs: KnowledgeFaqItem[];
  logs: ActivityLogEntry[];
}

const initialState: NahueState = {
  settings: {
    assistantName: "Nahue",
    businessName: "Mi Negocio",
    tone: "cercano",
    greeting:
      "¡Hola! Soy Nahue, tu asistente de atención. Contame en qué te puedo ayudar hoy.",
    autoPurgeMinutes: 10,
    escalationContact: "contacto@ejemplo.com",
    systemRules:
      "Respondé en español rioplatense claro, breve y útil. Saludá solo una vez al comenzar, llamá al cliente por su nombre si lo indicó y derivá a un humano ante reclamos de pagos o pedidos complejos.",
  },
  faqs: [
    {
      id: "faq-horarios",
      keywords: ["horario", "abierto", "hora", "atienden", "cuando"],
      question: "¿Cuáles son los horarios de atención?",
      answer:
        "Atendemos de lunes a sábado de 09:00 a 20:00 hs. Podés dejarnos tu consulta por acá en cualquier momento y la respondemos al instante.",
      active: true,
    },
    {
      id: "faq-envios",
      keywords: ["envio", "envío", "entrega", "demora", "despacho", "llega"],
      question: "¿Cómo funcionan los envíos y entregas?",
      answer:
        "Hacemos envíos en el día dentro de la zona y despachos a todo el país en 24 a 72 hs hábiles con código de seguimiento.",
      active: true,
    },
    {
      id: "faq-pagos",
      keywords: ["pago", "pagar", "mercado pago", "transferencia", "tarjeta", "cuotas"],
      question: "¿Qué medios de pago aceptan?",
      answer:
        "Aceptamos Mercado Pago, tarjetas de débito/crédito y transferencia bancaria. Si abonás por transferencia tenés descuento directo.",
      active: true,
    },
    {
      id: "faq-asesor",
      keywords: ["humano", "persona", "asesor", "vendedor", "reclamo"],
      question: "Quiero hablar con una persona",
      answer:
        "Te derivo con un asesor humano. Podés escribir directo a nuestro contacto oficial o dejar tu teléfono/email para que te respondan a la brevedad.",
      active: true,
    },
  ],
  logs: [],
};

// Store en memoria por proceso (listo para reemplazar por Supabase / PostgreSQL)
const globalForNahue = globalThis as unknown as {
  __nahueStore?: NahueState;
};

export function getNahueState(): NahueState {
  if (!globalForNahue.__nahueStore) {
    globalForNahue.__nahueStore = structuredClone(initialState);
  }
  return globalForNahue.__nahueStore;
}

export function updateNahueSettings(
  patch: Partial<NahueSettings>,
): NahueSettings {
  const state = getNahueState();
  state.settings = { ...state.settings, ...patch };
  return state.settings;
}

export function addFaqItem(input: {
  question: string;
  answer: string;
  keywords: string[];
}): KnowledgeFaqItem {
  const state = getNahueState();
  const item: KnowledgeFaqItem = {
    id: `faq-${Date.now()}`,
    question: input.question.trim(),
    answer: input.answer.trim(),
    keywords: input.keywords.map((k) => k.trim().toLowerCase()).filter(Boolean),
    active: true,
  };
  state.faqs.unshift(item);
  return item;
}

export function toggleFaqItem(id: string): KnowledgeFaqItem | null {
  const state = getNahueState();
  const target = state.faqs.find((f) => f.id === id);
  if (!target) return null;
  target.active = !target.active;
  return target;
}

export function deleteFaqItem(id: string): boolean {
  const state = getNahueState();
  const before = state.faqs.length;
  state.faqs = state.faqs.filter((f) => f.id !== id);
  return state.faqs.length < before;
}

export function appendActivityLog(entry: Omit<ActivityLogEntry, "id" | "createdAt">) {
  const state = getNahueState();
  state.logs.unshift({
    id: `log-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
    ...entry,
  });
  state.logs = state.logs.slice(0, 40);
}
