import fs from "node:fs";
import path from "node:path";

export type AiProvider = "gemini" | "openai";

export interface CatalogItem {
  id: string;
  name: string;
  price: number;
  currency: string;
  category: string;
  description: string;
  specs?: string;
  imageUrl?: string;
  stockQuantity?: number;
  available: boolean;
}

export type CustomerIntent =
  | "compra"
  | "consulta_precio"
  | "talles_envios"
  | "soporte"
  | "general";

export type CustomerStage = "nuevo" | "interesado" | "recuperar" | "cerrado";

export interface CustomerInteraction {
  id: string;
  createdAt: string;
  channel: "whatsapp" | "web";
  direction: "inbound" | "recovery";
  userMessage: string;
  replyPreview: string;
  intent: CustomerIntent;
  interest: string | null;
}

export interface CustomerProfile {
  id: string;
  phone: string;
  name: string | null;
  channel: "whatsapp" | "web";
  firstSeenAt: string;
  lastSeenAt: string;
  messageCount: number;
  lastIntent: CustomerIntent;
  purchaseStage: CustomerStage;
  interests: string[];
  notes: string;
  recoverySentAt: string | null;
  interactions: CustomerInteraction[];
}

export interface KnowledgeFaqItem {
  id: string;
  keywords: string[];
  question: string;
  answer: string;
  active: boolean;
}

export interface NahueSettings {
  botEnabled: boolean;
  aiProvider: AiProvider;
  assistantName: string;
  adminName: string;
  adminPhones: string[];
  businessName: string;
  businessHours: string;
  tone: "cercano" | "formal" | "comercial";
  greeting: string;
  autoPurgeMinutes: number;
  escalationContact: string;
  systemRules: string;
  recoveryEnabled: boolean;
  recoveryDelayMinutes: number;
  recoveryTemplate: string;
}

export type AdminOperation =
  | {
      type: "upsert_catalog";
      id?: string;
      name: string;
      price: number;
      currency?: string;
      category?: string;
      description?: string;
      specs?: string;
      imageUrl?: string;
      stockQuantity?: number;
      available?: boolean;
    }
  | {
      type: "adjust_catalog_stock";
      nameOrId: string;
      delta?: number;
      stockQuantity?: number;
    }
  | {
      type: "toggle_catalog";
      nameOrId: string;
      available: boolean;
    }
  | {
      type: "delete_catalog";
      nameOrId: string;
    }
  | {
      type: "update_settings";
      patch: Partial<NahueSettings>;
    }
  | {
      type: "upsert_faq";
      question: string;
      answer: string;
      keywords?: string[];
    }
  | {
      type: "toggle_faq";
      questionOrId: string;
      active: boolean;
    }
  | {
      type: "pause_customer";
      phone: string;
      paused: boolean;
    }
  | {
      type: "revert_change";
      changeIdOrCode?: string;
    };

export interface PendingAdminAction {
  id: string;
  adminPhone: string;
  createdAt: string;
  rawInput: string;
  inputType: "text" | "audio";
  transcript?: string;
  summary: string;
  operations: AdminOperation[];
}

export interface StateSnapshot {
  settings: NahueSettings;
  faqs: KnowledgeFaqItem[];
  catalog: CatalogItem[];
  pausedPhones: string[];
}

export interface ChangeHistoryEntry {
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
  previousSnapshot: StateSnapshot;
}

export interface ActivityLogEntry {
  id: string;
  channel: "web" | "whatsapp";
  role?: "customer" | "admin";
  fromPhone?: string;
  inputType?: "text" | "audio";
  userMessage: string;
  replyPreview: string;
  source: "gemini" | "openai" | "knowledge_base" | "admin_mode";
  needsHuman: boolean;
  createdAt: string;
}

export interface OpenAiBillingState {
  budgetUsd: number;
  spentUsd: number;
  promptTokens: number;
  completionTokens: number;
  aiRequests: number;
  audioTranscriptions: number;
  lastUsageAt: string | null;
}

export interface CustomerThread {
  updatedAt: string;
  turns: Array<{ role: "user" | "assistant"; content: string }>;
}

export interface NahueState {
  settings: NahueSettings;
  billing: OpenAiBillingState;
  catalog: CatalogItem[];
  faqs: KnowledgeFaqItem[];
  customers: CustomerProfile[];
  pausedPhones: string[];
  pendingActions: Record<string, PendingAdminAction>;
  customerThreads: Record<string, CustomerThread>;
  processedMessageIds: string[];
  history: ChangeHistoryEntry[];
  logs: ActivityLogEntry[];
}

const initialState: NahueState = {
  settings: {
    botEnabled: true,
    aiProvider: "openai",
    assistantName: "Nahue",
    adminName: "Nahuel",
    adminPhones: ["+5493885202494"],
    businessName: "Andino",
    businessHours: "Lunes a sábado de 09:00 a 20:00 hs",
    tone: "cercano",
    greeting:
      "¡Hola! Soy Nahue, el asistente de Andino. Hacemos sombreros artesanales hechos a mano 100% con lana de oveja y pelo de conejo. Contame qué estás buscando.",
    autoPurgeMinutes: 10,
    escalationContact: "+5493884656513",
    systemRules:
      "Respondé en español rioplatense claro, cálido y orientado a asesorar y vender los sombreros artesanales de Andino (hechos a mano 100% con lana de oveja y pelo de conejo). Respondé únicamente con precios, modelos y stock reales del catálogo oficial cargado por Nahuel; nunca inventes precios ni disponibilidad. Saludá solo una vez al comenzar, pedí el nombre del cliente si todavía no lo indicó, llamalo por su nombre y derivá a atención humana ante pedidos a medida, reclamos o pagos complejos.",
    recoveryEnabled: true,
    recoveryDelayMinutes: 30,
    recoveryTemplate:
      "¡Hola {{nombre}}! 👋 Te escribo de Andino por tu consulta sobre {{interes}}. ¿Te quedó alguna duda sobre talles, envíos o medios de pago? Si querés te reservo el tuyo.",
  },
  billing: {
    budgetUsd: 5,
    spentUsd: 0,
    promptTokens: 0,
    completionTokens: 0,
    aiRequests: 0,
    audioTranscriptions: 0,
    lastUsageAt: null,
  },
  catalog: [],
  faqs: [
    {
      id: "faq-materiales",
      keywords: [
        "material",
        "materiales",
        "lana",
        "oveja",
        "conejo",
        "pelo",
        "artesanal",
        "hecho a mano",
        "calidad",
      ],
      question: "¿De qué material están hechos los sombreros?",
      answer:
        "Todos los sombreros de Andino están hechos a mano de forma artesanal, 100% con lana de oveja y pelo de conejo seleccionados.",
      active: true,
    },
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
        "Hacemos envíos a todo el país con seguimiento y embalaje reforzado para que cada sombrero llegue impecable.",
      active: true,
    },
    {
      id: "faq-pagos",
      keywords: [
        "pago",
        "pagar",
        "mercado pago",
        "transferencia",
        "tarjeta",
        "cuotas",
      ],
      question: "¿Qué medios de pago aceptan?",
      answer:
        "Aceptamos transferencia bancaria, Mercado Pago y tarjetas de débito/crédito. Consultanos si querés conocer las opciones vigentes.",
      active: true,
    },
    {
      id: "faq-asesor",
      keywords: ["humano", "persona", "asesor", "vendedor", "reclamo"],
      question: "Quiero hablar con una persona",
      answer:
        "Te derivo con atención humana de Andino para acompañarte personalmente con tu pedido o consulta.",
      active: true,
    },
  ],
  customers: [],
  pausedPhones: [],
  pendingActions: {},
  customerThreads: {},
  processedMessageIds: [],
  history: [],
  logs: [],
};

const globalForNahue = globalThis as unknown as {
  __nahueStore?: NahueState;
  __nahueStorePath?: string;
};

interface RedisRestConfig {
  url: string;
  token: string;
  key: string;
}

function getRedisRestConfig(): RedisRestConfig | null {
  const url = (
    process.env.UPSTASH_REDIS_REST_URL?.trim() ||
    process.env.KV_REST_API_URL?.trim() ||
    ""
  ).replace(/\/+$/, "");
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN?.trim() ||
    process.env.KV_REST_API_TOKEN?.trim() ||
    "";
  if (!url || !token) return null;
  const key = process.env.NAHUE_REDIS_KEY?.trim() || "nahue:andino:v1";
  return { url, token, key };
}

export function getStorageMode(): "upstash_redis" | "local_file" {
  return getRedisRestConfig() ? "upstash_redis" : "local_file";
}

function resolveDbPath(): string {
  const custom = process.env.NAHUE_DB_PATH?.trim();
  if (custom) {
    return path.resolve(custom);
  }
  if (process.env.VERCEL === "1") {
    return path.join("/tmp", "nahue-db.json");
  }
  return path.join(process.cwd(), "data", "nahue-db.json");
}

function hydrateState(raw: Partial<NahueState>): NahueState {
  const base = structuredClone(initialState);
  return {
    settings: {
      ...base.settings,
      ...(raw.settings ?? {}),
      botEnabled:
        typeof raw.settings?.botEnabled === "boolean"
          ? raw.settings.botEnabled
          : base.settings.botEnabled,
      recoveryEnabled:
        typeof raw.settings?.recoveryEnabled === "boolean"
          ? raw.settings.recoveryEnabled
          : base.settings.recoveryEnabled,
      recoveryDelayMinutes:
        typeof raw.settings?.recoveryDelayMinutes === "number" &&
        Number.isFinite(raw.settings.recoveryDelayMinutes) &&
        raw.settings.recoveryDelayMinutes >= 1
          ? raw.settings.recoveryDelayMinutes
          : base.settings.recoveryDelayMinutes,
      recoveryTemplate:
        typeof raw.settings?.recoveryTemplate === "string" &&
        raw.settings.recoveryTemplate.trim().length > 0
          ? raw.settings.recoveryTemplate
          : base.settings.recoveryTemplate,
      adminPhones: Array.isArray(raw.settings?.adminPhones)
        ? raw.settings.adminPhones
        : base.settings.adminPhones,
    },
    billing: {
      ...base.billing,
      ...(raw.billing ?? {}),
      budgetUsd:
        typeof raw.billing?.budgetUsd === "number" &&
        Number.isFinite(raw.billing.budgetUsd)
          ? raw.billing.budgetUsd
          : base.billing.budgetUsd,
      spentUsd:
        typeof raw.billing?.spentUsd === "number" &&
        Number.isFinite(raw.billing.spentUsd)
          ? raw.billing.spentUsd
          : base.billing.spentUsd,
    },
    catalog: Array.isArray(raw.catalog) ? raw.catalog : base.catalog,
    faqs: Array.isArray(raw.faqs) ? raw.faqs : base.faqs,
    customers: Array.isArray(raw.customers) ? raw.customers.slice(0, 100) : [],
    pausedPhones: Array.isArray(raw.pausedPhones) ? raw.pausedPhones : [],
    pendingActions:
      raw.pendingActions && typeof raw.pendingActions === "object"
        ? raw.pendingActions
        : {},
    customerThreads:
      raw.customerThreads && typeof raw.customerThreads === "object"
        ? raw.customerThreads
        : {},
    processedMessageIds: Array.isArray(raw.processedMessageIds)
      ? raw.processedMessageIds.slice(0, 60)
      : [],
    history: Array.isArray(raw.history) ? raw.history : [],
    logs: Array.isArray(raw.logs) ? raw.logs : [],
  };
}

function persistState(state: NahueState) {
  if (getRedisRestConfig() && process.env.VERCEL === "1") {
    return;
  }
  const dbPath = resolveDbPath();
  try {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    fs.writeFileSync(dbPath, JSON.stringify(state, null, 2), "utf8");
  } catch (err) {
    console.error("[Nahue Store Persist Error]", err);
  }
}

export function getNahueState(): NahueState {
  const dbPath = resolveDbPath();
  if (!globalForNahue.__nahueStore || globalForNahue.__nahueStorePath !== dbPath) {
    let loaded: NahueState | null = null;
    try {
      if (fs.existsSync(dbPath)) {
        const text = fs.readFileSync(dbPath, "utf8");
        loaded = hydrateState(JSON.parse(text) as Partial<NahueState>);
      }
    } catch (err) {
      console.error("[Nahue Store Load Error]", err);
    }
    globalForNahue.__nahueStore = loaded ?? structuredClone(initialState);
    globalForNahue.__nahueStorePath = dbPath;
    if (!loaded) {
      persistState(globalForNahue.__nahueStore);
    }
  }
  return globalForNahue.__nahueStore;
}

/**
 * Sincroniza el estado desde Redis en la nube (Upstash / Vercel KV) antes de atender una request serverless.
 * En desarrollo local sin Redis devuelve directamente el estado del archivo local.
 */
export async function syncNahueStateFromCloud(): Promise<NahueState> {
  const cfg = getRedisRestConfig();
  if (!cfg) {
    return getNahueState();
  }

  try {
    const res = await fetch(
      `${cfg.url}/get/${encodeURIComponent(cfg.key)}`,
      {
        method: "GET",
        headers: { Authorization: `Bearer ${cfg.token}` },
        cache: "no-store",
      },
    );
    if (res.ok) {
      const data = (await res.json()) as { result?: string | null };
      if (typeof data.result === "string" && data.result.trim().length > 0) {
        const parsed = JSON.parse(data.result) as Partial<NahueState>;
        globalForNahue.__nahueStore = hydrateState(parsed);
        globalForNahue.__nahueStorePath = resolveDbPath();
        return globalForNahue.__nahueStore;
      }
      // Primera inicialización en la nube: sembramos el estado inicial
      const seed = getNahueState();
      await flushNahueStateToCloud();
      return seed;
    }
  } catch (err) {
    console.error("[Nahue Cloud Sync Error]", err);
  }

  return getNahueState();
}

/**
 * Persiste el estado actual en Redis en la nube (Upstash / Vercel KV) esperando confirmación antes de cerrar la request.
 */
export async function flushNahueStateToCloud(): Promise<boolean> {
  const cfg = getRedisRestConfig();
  if (!cfg) return true;

  try {
    const state = getNahueState();
    const res = await fetch(cfg.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(["SET", cfg.key, JSON.stringify(state)]),
      cache: "no-store",
    });
    return res.ok;
  } catch (err) {
    console.error("[Nahue Cloud Flush Error]", err);
    return false;
  }
}

export function resetNahueStateForTests() {
  globalForNahue.__nahueStore = structuredClone(initialState);
  globalForNahue.__nahueStorePath = resolveDbPath();
  persistState(globalForNahue.__nahueStore);
}

export function normalizePhoneDigits(phone: string): string {
  return phone.replace(/\D/g, "");
}

export function phonesMatch(a: string, b: string): boolean {
  const da = normalizePhoneDigits(a);
  const db = normalizePhoneDigits(b);
  if (!da || !db) return false;
  if (da === db) return true;
  // Contempla variantes de WhatsApp Argentina (+54 9 ... vs +54 ... o sin código país)
  if (da.length >= 10 && db.length >= 10) {
    return da.slice(-10) === db.slice(-10);
  }
  return false;
}

export function getConfiguredAdminPhones(settings: NahueSettings): string[] {
  const fromEnv = (process.env.NAHUE_ADMIN_PHONES ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const combined = [...settings.adminPhones, ...fromEnv];
  const unique: string[] = [];
  for (const phone of combined) {
    if (!unique.some((existing) => phonesMatch(existing, phone))) {
      unique.push(phone);
    }
  }
  return unique;
}

export function isAuthorizedAdminPhone(
  phone: string | null | undefined,
  settings: NahueSettings,
): boolean {
  if (!phone) return false;
  return getConfiguredAdminPhones(settings).some((adminPhone) =>
    phonesMatch(adminPhone, phone),
  );
}

export function isCustomerPaused(phone: string | null | undefined): boolean {
  if (!phone) return false;
  const state = getNahueState();
  return state.pausedPhones.some((p) => phonesMatch(p, phone));
}

function createSnapshot(state: NahueState): StateSnapshot {
  return structuredClone({
    settings: state.settings,
    faqs: state.faqs,
    catalog: state.catalog,
    pausedPhones: state.pausedPhones,
  });
}

function normalizeMatchText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function findCatalogIndex(catalog: CatalogItem[], nameOrId: string): number {
  const target = normalizeMatchText(nameOrId);
  if (!target) return -1;
  const exactIdx = catalog.findIndex(
    (item) =>
      normalizeMatchText(item.id) === target ||
      normalizeMatchText(item.name) === target,
  );
  if (exactIdx >= 0) return exactIdx;
  return catalog.findIndex((item) =>
    normalizeMatchText(item.name).includes(target),
  );
}

function findFaqIndex(faqs: KnowledgeFaqItem[], questionOrId: string): number {
  const target = normalizeMatchText(questionOrId);
  if (!target) return -1;
  const exactIdx = faqs.findIndex(
    (f) =>
      normalizeMatchText(f.id) === target ||
      normalizeMatchText(f.question) === target,
  );
  if (exactIdx >= 0) return exactIdx;
  return faqs.findIndex((f) =>
    normalizeMatchText(f.question).includes(target),
  );
}

function buildNextChangeCode(state: NahueState): string {
  const maxNumber = state.history.reduce((max, entry) => {
    const match = entry.code.match(/REV-(\d+)/i);
    const num = match ? Number(match[1]) : 0;
    return Number.isFinite(num) && num > max ? num : max;
  }, 0);
  return `REV-${String(maxNumber + 1).padStart(3, "0")}`;
}

function recordHistoryEntry(
  state: NahueState,
  params: {
    previousSnapshot: StateSnapshot;
    actorPhone: string;
    actorName: string;
    channel: "whatsapp" | "web";
    inputType: "text" | "audio" | "ui";
    rawCommand: string;
    summary: string;
  },
): ChangeHistoryEntry {
  const entry: ChangeHistoryEntry = {
    id: `chg-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
    code: buildNextChangeCode(state),
    createdAt: new Date().toISOString(),
    actorPhone: params.actorPhone,
    actorName: params.actorName,
    channel: params.channel,
    inputType: params.inputType,
    rawCommand: params.rawCommand,
    summary: params.summary,
    revertedAt: null,
    revertedBy: null,
    previousSnapshot: params.previousSnapshot,
  };
  state.history.unshift(entry);
  state.history = state.history.slice(0, 60);
  return entry;
}

export function savePendingAdminAction(
  action: Omit<PendingAdminAction, "id" | "createdAt">,
): PendingAdminAction {
  const state = getNahueState();
  const key = normalizePhoneDigits(action.adminPhone) || action.adminPhone;
  const saved: PendingAdminAction = {
    id: `pend-${Date.now()}`,
    createdAt: new Date().toISOString(),
    ...action,
  };
  state.pendingActions[key] = saved;
  persistState(state);
  return saved;
}

export function getPendingAdminAction(
  adminPhone: string,
): PendingAdminAction | null {
  const state = getNahueState();
  const exactKey = normalizePhoneDigits(adminPhone) || adminPhone;
  if (state.pendingActions[exactKey]) {
    return state.pendingActions[exactKey];
  }
  for (const [k, pending] of Object.entries(state.pendingActions)) {
    if (phonesMatch(k, adminPhone) || phonesMatch(pending.adminPhone, adminPhone)) {
      return pending;
    }
  }
  return null;
}

export function clearPendingAdminAction(adminPhone: string) {
  const state = getNahueState();
  const exactKey = normalizePhoneDigits(adminPhone) || adminPhone;
  delete state.pendingActions[exactKey];
  for (const [k, pending] of Object.entries(state.pendingActions)) {
    if (phonesMatch(k, adminPhone) || phonesMatch(pending.adminPhone, adminPhone)) {
      delete state.pendingActions[k];
    }
  }
  persistState(state);
}

export function applyAdminOperations(params: {
  operations: AdminOperation[];
  summary: string;
  actorPhone: string;
  actorName: string;
  channel: "whatsapp" | "web";
  inputType: "text" | "audio" | "ui";
  rawCommand: string;
}): {
  ok: boolean;
  entry: ChangeHistoryEntry | null;
  message: string;
} {
  const state = getNahueState();
  const revertOp = params.operations.find((op) => op.type === "revert_change");
  if (revertOp && revertOp.type === "revert_change") {
    const reverted = revertChangeById({
      changeIdOrCode: revertOp.changeIdOrCode,
      actorPhone: params.actorPhone,
      actorName: params.actorName,
      channel: params.channel,
      inputType: params.inputType,
      rawCommand: params.rawCommand,
    });
    return {
      ok: reverted.ok,
      entry: reverted.entry,
      message: reverted.message,
    };
  }

  const previousSnapshot = createSnapshot(state);

  for (const op of params.operations) {
    if (op.type === "upsert_catalog") {
      const idx = op.id
        ? state.catalog.findIndex((item) => item.id === op.id)
        : findCatalogIndex(state.catalog, op.name);
      const cleanQty =
        typeof op.stockQuantity === "number" && Number.isFinite(op.stockQuantity)
          ? Math.max(0, Math.round(op.stockQuantity))
          : undefined;

      if (idx >= 0) {
        const current = state.catalog[idx]!;
        const nextQty =
          cleanQty !== undefined ? cleanQty : current.stockQuantity;
        const nextAvailable =
          typeof op.available === "boolean"
            ? op.available
            : cleanQty !== undefined
              ? cleanQty > 0
              : current.available;
        state.catalog[idx] = {
          ...current,
          name: op.name.trim() || current.name,
          price: op.price,
          currency: op.currency ?? current.currency,
          category: op.category ?? current.category,
          description: op.description ?? current.description,
          specs: op.specs !== undefined ? op.specs : current.specs,
          imageUrl: op.imageUrl !== undefined ? op.imageUrl : current.imageUrl,
          stockQuantity: nextQty,
          available: nextAvailable,
        };
      } else {
        const initialQty = cleanQty !== undefined ? cleanQty : 1;
        state.catalog.unshift({
          id: `cat-${Date.now()}-${Math.random().toString(16).slice(2, 5)}`,
          name: op.name.trim(),
          price: op.price,
          currency: op.currency ?? "ARS",
          category: op.category ?? "Sombreros",
          description:
            op.description?.trim() || `${op.name.trim()} artesanal de Andino.`,
          specs: op.specs?.trim() || undefined,
          imageUrl: op.imageUrl?.trim() || undefined,
          stockQuantity: initialQty,
          available:
            typeof op.available === "boolean" ? op.available : initialQty > 0,
        });
      }
      continue;
    }

    if (op.type === "adjust_catalog_stock") {
      const idx = findCatalogIndex(state.catalog, op.nameOrId);
      if (idx >= 0) {
        const current = state.catalog[idx]!;
        const baseQty =
          typeof current.stockQuantity === "number" &&
          Number.isFinite(current.stockQuantity)
            ? current.stockQuantity
            : current.available
              ? 1
              : 0;
        const nextQty =
          typeof op.stockQuantity === "number" && Number.isFinite(op.stockQuantity)
            ? Math.max(0, Math.round(op.stockQuantity))
            : Math.max(0, Math.round(baseQty + (op.delta ?? 0)));
        state.catalog[idx] = {
          ...current,
          stockQuantity: nextQty,
          available: nextQty > 0,
        };
      }
      continue;
    }

    if (op.type === "toggle_catalog") {
      const idx = findCatalogIndex(state.catalog, op.nameOrId);
      if (idx >= 0) {
        state.catalog[idx]!.available = op.available;
      }
      continue;
    }

    if (op.type === "delete_catalog") {
      const idx = findCatalogIndex(state.catalog, op.nameOrId);
      if (idx >= 0) {
        state.catalog.splice(idx, 1);
      }
      continue;
    }

    if (op.type === "update_settings") {
      state.settings = { ...state.settings, ...op.patch };
      if (typeof op.patch.businessHours === "string") {
        const horarioFaq = state.faqs.find((f) => f.id === "faq-horarios");
        if (horarioFaq) {
          horarioFaq.answer = `Atendemos en el siguiente horario: ${op.patch.businessHours}.`;
        }
      }
      continue;
    }

    if (op.type === "upsert_faq") {
      const idx = findFaqIndex(state.faqs, op.question);
      if (idx >= 0) {
        const current = state.faqs[idx]!;
        state.faqs[idx] = {
          ...current,
          answer: op.answer.trim(),
          keywords:
            op.keywords && op.keywords.length > 0
              ? op.keywords.map((k) => k.trim().toLowerCase()).filter(Boolean)
              : current.keywords,
          active: true,
        };
      } else {
        const words = op.question
          .toLowerCase()
          .replace(/[¿?¡!.,]/g, "")
          .split(/\s+/)
          .filter((w) => w.length >= 4);
        state.faqs.unshift({
          id: `faq-${Date.now()}-${Math.random().toString(16).slice(2, 5)}`,
          question: op.question.trim(),
          answer: op.answer.trim(),
          keywords:
            op.keywords && op.keywords.length > 0 ? op.keywords : words,
          active: true,
        });
      }
      continue;
    }

    if (op.type === "toggle_faq") {
      const idx = findFaqIndex(state.faqs, op.questionOrId);
      if (idx >= 0) {
        state.faqs[idx]!.active = op.active;
      }
      continue;
    }

    if (op.type === "pause_customer") {
      const cleanPhone = op.phone.trim();
      if (!cleanPhone) continue;
      if (op.paused) {
        if (!state.pausedPhones.some((p) => phonesMatch(p, cleanPhone))) {
          state.pausedPhones.push(cleanPhone);
        }
      } else {
        state.pausedPhones = state.pausedPhones.filter(
          (p) => !phonesMatch(p, cleanPhone),
        );
      }
    }
  }

  const entry = recordHistoryEntry(state, {
    previousSnapshot,
    actorPhone: params.actorPhone,
    actorName: params.actorName,
    channel: params.channel,
    inputType: params.inputType,
    rawCommand: params.rawCommand,
    summary: params.summary,
  });

  persistState(state);

  return {
    ok: true,
    entry,
    message: `Cambio aplicado y guardado (${entry.code}).`,
  };
}

export function revertChangeById(params: {
  changeIdOrCode?: string;
  actorPhone: string;
  actorName: string;
  channel: "whatsapp" | "web";
  inputType?: "text" | "audio" | "ui";
  rawCommand?: string;
}): {
  ok: boolean;
  entry: ChangeHistoryEntry | null;
  message: string;
} {
  const state = getNahueState();
  const target = params.changeIdOrCode
    ? state.history.find(
        (h) =>
          h.id === params.changeIdOrCode ||
          h.code.toLowerCase() === params.changeIdOrCode!.trim().toLowerCase(),
      )
    : state.history.find((h) => !h.revertedAt);

  if (!target) {
    return {
      ok: false,
      entry: null,
      message: "No encontré ningún cambio pendiente de revertir en el historial.",
    };
  }

  if (target.revertedAt) {
    return {
      ok: false,
      entry: null,
      message: `El cambio ${target.code} ya había sido revertido anteriormente.`,
    };
  }

  const previousSnapshot = createSnapshot(state);
  const restored = structuredClone(target.previousSnapshot);
  state.settings = restored.settings;
  state.faqs = restored.faqs;
  state.catalog = restored.catalog;
  state.pausedPhones = restored.pausedPhones;
  target.revertedAt = new Date().toISOString();
  target.revertedBy = params.actorName;

  const auditEntry = recordHistoryEntry(state, {
    previousSnapshot,
    actorPhone: params.actorPhone,
    actorName: params.actorName,
    channel: params.channel,
    inputType: params.inputType ?? "ui",
    rawCommand: params.rawCommand ?? `Revertir ${target.code}`,
    summary: `Reversión de ${target.code}: ${target.summary}`,
  });

  persistState(state);

  return {
    ok: true,
    entry: auditEntry,
    message: `Listo: se revirtió ${target.code} ("${target.summary}") y quedó registrado como ${auditEntry.code}.`,
  };
}

export function setBotEnabledFromUi(
  enabled: boolean,
  actor: { actorPhone?: string; actorName?: string } = {},
): NahueSettings {
  applyAdminOperations({
    operations: [{ type: "update_settings", patch: { botEnabled: enabled } }],
    summary: enabled
      ? "Bot encendido desde el panel web de Nahuel (respuestas automáticas activas)"
      : "Bot apagado desde el panel web de Nahuel (respuestas automáticas detenidas)",
    actorPhone: actor.actorPhone ?? "web-admin",
    actorName: actor.actorName ?? "Panel de Nahuel",
    channel: "web",
    inputType: "ui",
    rawCommand: enabled ? "bot_on" : "bot_off",
  });
  return getNahueState().settings;
}

export function updateNahueSettings(
  patch: Partial<NahueSettings>,
  actor: { actorPhone?: string; actorName?: string } = {},
): NahueSettings {
  applyAdminOperations({
    operations: [{ type: "update_settings", patch }],
    summary: "Actualización de configuración desde consola web",
    actorPhone: actor.actorPhone ?? "web-admin",
    actorName: actor.actorName ?? "Panel Web",
    channel: "web",
    inputType: "ui",
    rawCommand: "update_settings",
  });
  return getNahueState().settings;
}

export function upsertCatalogItemFromUi(item: {
  id?: string;
  name: string;
  price: number;
  category?: string;
  description?: string;
  specs?: string;
  imageUrl?: string;
  stockQuantity?: number;
  available?: boolean;
}): CatalogItem {
  const stockInfo =
    typeof item.stockQuantity === "number" && Number.isFinite(item.stockQuantity)
      ? ` • Stock: ${Math.max(0, Math.round(item.stockQuantity))} u.`
      : "";
  applyAdminOperations({
    operations: [{ type: "upsert_catalog", ...item }],
    summary: `Producto "${item.name}" actualizado a $${item.price.toLocaleString("es-AR")}${stockInfo}${item.imageUrl ? " (con foto)" : ""}`,
    actorPhone: "web-admin",
    actorName: "Panel Web",
    channel: "web",
    inputType: "ui",
    rawCommand: `upsert_catalog:${item.name}`,
  });
  const state = getNahueState();
  const idx = item.id
    ? state.catalog.findIndex((c) => c.id === item.id)
    : findCatalogIndex(state.catalog, item.name);
  return state.catalog[Math.max(0, idx)]!;
}

export function adjustCatalogStockFromUi(
  id: string,
  params: { delta?: number; stockQuantity?: number },
): CatalogItem | null {
  const state = getNahueState();
  const target = state.catalog.find((c) => c.id === id);
  if (!target) return null;
  const prevQty =
    typeof target.stockQuantity === "number" && Number.isFinite(target.stockQuantity)
      ? target.stockQuantity
      : target.available
        ? 1
        : 0;
  const nextQty =
    typeof params.stockQuantity === "number" && Number.isFinite(params.stockQuantity)
      ? Math.max(0, Math.round(params.stockQuantity))
      : Math.max(0, Math.round(prevQty + (params.delta ?? 0)));

  applyAdminOperations({
    operations: [
      {
        type: "adjust_catalog_stock",
        nameOrId: id,
        stockQuantity: nextQty,
      },
    ],
    summary: `Stock de "${target.name}" actualizado de ${prevQty} a ${nextQty} u. (${nextQty > 0 ? "Disponible" : "Sin stock"})`,
    actorPhone: "web-admin",
    actorName: "Panel Web",
    channel: "web",
    inputType: "ui",
    rawCommand: `adjust_stock:${target.name}:${nextQty}`,
  });
  return getNahueState().catalog.find((c) => c.id === id) ?? null;
}

export function toggleCatalogItemFromUi(id: string): CatalogItem | null {
  const state = getNahueState();
  const target = state.catalog.find((c) => c.id === id);
  if (!target) return null;
  const nextAvailable = !target.available;
  applyAdminOperations({
    operations: [
      { type: "toggle_catalog", nameOrId: id, available: nextAvailable },
    ],
    summary: `Producto "${target.name}" marcado como ${nextAvailable ? "disponible" : "sin stock/pausado"}`,
    actorPhone: "web-admin",
    actorName: "Panel Web",
    channel: "web",
    inputType: "ui",
    rawCommand: `toggle_catalog:${target.name}`,
  });
  return getNahueState().catalog.find((c) => c.id === id) ?? null;
}

export function deleteCatalogItemFromUi(id: string): boolean {
  const state = getNahueState();
  const target = state.catalog.find((c) => c.id === id);
  if (!target) return false;
  applyAdminOperations({
    operations: [{ type: "delete_catalog", nameOrId: id }],
    summary: `Producto "${target.name}" eliminado del catálogo`,
    actorPhone: "web-admin",
    actorName: "Panel Web",
    channel: "web",
    inputType: "ui",
    rawCommand: `delete_catalog:${target.name}`,
  });
  return true;
}

export function addFaqItem(input: {
  question: string;
  answer: string;
  keywords: string[];
}): KnowledgeFaqItem {
  applyAdminOperations({
    operations: [{ type: "upsert_faq", ...input }],
    summary: `FAQ agregada/actualizada: "${input.question.trim()}"`,
    actorPhone: "web-admin",
    actorName: "Panel Web",
    channel: "web",
    inputType: "ui",
    rawCommand: `upsert_faq:${input.question.trim()}`,
  });
  const state = getNahueState();
  return state.faqs[0]!;
}

export function toggleFaqItem(id: string): KnowledgeFaqItem | null {
  const state = getNahueState();
  const target = state.faqs.find((f) => f.id === id);
  if (!target) return null;
  const nextActive = !target.active;
  applyAdminOperations({
    operations: [{ type: "toggle_faq", questionOrId: id, active: nextActive }],
    summary: `FAQ "${target.question}" ${nextActive ? "activada" : "pausada"}`,
    actorPhone: "web-admin",
    actorName: "Panel Web",
    channel: "web",
    inputType: "ui",
    rawCommand: `toggle_faq:${id}`,
  });
  return getNahueState().faqs.find((f) => f.id === id) ?? null;
}

export function deleteFaqItem(id: string): boolean {
  const state = getNahueState();
  const target = state.faqs.find((f) => f.id === id);
  if (!target) return false;
  const previousSnapshot = createSnapshot(state);
  state.faqs = state.faqs.filter((f) => f.id !== id);
  recordHistoryEntry(state, {
    previousSnapshot,
    actorPhone: "web-admin",
    actorName: "Panel Web",
    channel: "web",
    inputType: "ui",
    rawCommand: `delete_faq:${id}`,
    summary: `FAQ eliminada: "${target.question}"`,
  });
  persistState(state);
  return true;
}

export function recordOpenAiTextUsage(params: {
  model: string;
  promptTokens: number;
  completionTokens: number;
}) {
  const state = getNahueState();
  const prompt = Math.max(0, Number(params.promptTokens) || 0);
  const completion = Math.max(0, Number(params.completionTokens) || 0);

  // Tarifas oficiales OpenAI (USD por 1M de tokens)
  const isGpt41Mini = params.model.includes("4.1-mini");
  const inputRate = isGpt41Mini ? 0.4 / 1_000_000 : 0.15 / 1_000_000;
  const outputRate = isGpt41Mini ? 1.6 / 1_000_000 : 0.6 / 1_000_000;
  const deltaUsd = prompt * inputRate + completion * outputRate;

  state.billing.promptTokens += prompt;
  state.billing.completionTokens += completion;
  state.billing.aiRequests += 1;
  state.billing.spentUsd = Number((state.billing.spentUsd + deltaUsd).toFixed(6));
  state.billing.lastUsageAt = new Date().toISOString();
  persistState(state);
}

export function recordOpenAiAudioUsage(bytes: number) {
  const state = getNahueState();
  // Estimación conservadora para notas de voz WhatsApp (ogg/webm ~32kbps = 4KB/s) a USD 0.006/min
  const estimatedSeconds = Math.max(5, Math.round(bytes / 4000));
  const deltaUsd = (estimatedSeconds / 60) * 0.006;

  state.billing.audioTranscriptions += 1;
  state.billing.spentUsd = Number((state.billing.spentUsd + deltaUsd).toFixed(6));
  state.billing.lastUsageAt = new Date().toISOString();
  persistState(state);
}

export function updateOpenAiBudgetFromUi(params: {
  mode: "add_topup" | "set_remaining";
  amountUsd: number;
}): OpenAiBillingState {
  const state = getNahueState();
  const cleanAmount = Math.max(0, Number(params.amountUsd) || 0);
  if (params.mode === "add_topup") {
    state.billing.budgetUsd = Number(
      (state.billing.budgetUsd + cleanAmount).toFixed(4),
    );
  } else {
    state.billing.budgetUsd = Number(
      (state.billing.spentUsd + cleanAmount).toFixed(4),
    );
  }
  state.billing.lastUsageAt = new Date().toISOString();
  persistState(state);
  return state.billing;
}

export function isMessageAlreadyProcessed(messageId: string | null | undefined): boolean {
  const clean = (messageId ?? "").trim();
  if (!clean) return false;
  const state = getNahueState();
  return state.processedMessageIds.includes(clean);
}

export function markMessageProcessed(messageId: string | null | undefined) {
  const clean = (messageId ?? "").trim();
  if (!clean) return;
  const state = getNahueState();
  if (state.processedMessageIds.includes(clean)) return;
  state.processedMessageIds.unshift(clean);
  state.processedMessageIds = state.processedMessageIds.slice(0, 60);
  persistState(state);
}

export function getCustomerThreadTurns(
  phone: string,
): Array<{ role: "user" | "assistant"; content: string }> {
  const state = getNahueState();
  const key = normalizePhoneDigits(phone) || phone.trim();
  if (!key) return [];
  const thread = state.customerThreads[key];
  if (!thread) return [];

  const ttlMs = Math.max(1, state.settings.autoPurgeMinutes) * 60 * 1000;
  const ageMs = Date.now() - Date.parse(thread.updatedAt);
  if (!Number.isFinite(ageMs) || ageMs >= ttlMs) {
    delete state.customerThreads[key];
    persistState(state);
    return [];
  }
  return thread.turns.slice(-8);
}

export function appendCustomerThreadExchange(params: {
  phone: string;
  userText: string;
  assistantReply: string;
}) {
  const state = getNahueState();
  const key = normalizePhoneDigits(params.phone) || params.phone.trim();
  if (!key) return;

  const existing = getCustomerThreadTurns(key);
  const nextTurns = [
    ...existing,
    { role: "user" as const, content: params.userText.slice(0, 800) },
    { role: "assistant" as const, content: params.assistantReply.slice(0, 1000) },
  ].slice(-10);

  state.customerThreads[key] = {
    updatedAt: new Date().toISOString(),
    turns: nextTurns,
  };

  // Mantiene acotado el mapa de hilos activos (máx. 40 clientes recientes)
  const entries = Object.entries(state.customerThreads);
  if (entries.length > 40) {
    entries.sort((a, b) => Date.parse(b[1].updatedAt) - Date.parse(a[1].updatedAt));
    state.customerThreads = Object.fromEntries(entries.slice(0, 40));
  }
  persistState(state);
}

export function appendActivityLog(
  entry: Omit<ActivityLogEntry, "id" | "createdAt">,
) {
  const state = getNahueState();
  state.logs.unshift({
    id: `log-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
    ...entry,
  });
  state.logs = state.logs.slice(0, 50);
  persistState(state);
}

// ---------------------------------------------------------------------------
// Módulo CRM de clientes y Recuperador automático de ventas
// ---------------------------------------------------------------------------

function normalizeCustomerKey(phone: string): string {
  const digits = normalizePhoneDigits(phone);
  if (digits.length >= 6) return digits;
  return phone.trim().toLowerCase();
}

export function findCustomerProfileByPhone(
  phone: string | null | undefined,
): CustomerProfile | null {
  if (!phone) return null;
  const state = getNahueState();
  const targetKey = normalizeCustomerKey(phone);
  if (!targetKey) return null;
  return (
    state.customers.find((c) => {
      if (phonesMatch(c.phone, phone)) return true;
      return normalizeCustomerKey(c.phone) === targetKey;
    }) ?? null
  );
}

export function recordCustomerInteraction(params: {
  phone: string;
  name?: string | null;
  channel: "whatsapp" | "web";
  userMessage: string;
  replyPreview: string;
  intent: CustomerIntent;
  interest?: string | null;
  direction?: "inbound" | "recovery";
}): CustomerProfile {
  const state = getNahueState();
  const nowIso = new Date().toISOString();
  const cleanPhone = params.phone.trim() || "web-visitante";
  const cleanName = params.name?.trim() || null;
  const cleanInterest = params.interest?.trim() || null;

  const existingIdx = state.customers.findIndex((c) => {
    if (phonesMatch(c.phone, cleanPhone)) return true;
    return normalizeCustomerKey(c.phone) === normalizeCustomerKey(cleanPhone);
  });

  const interaction: CustomerInteraction = {
    id: `int-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
    createdAt: nowIso,
    channel: params.channel,
    direction: params.direction ?? "inbound",
    userMessage: params.userMessage.slice(0, 220),
    replyPreview: params.replyPreview.slice(0, 260),
    intent: params.intent,
    interest: cleanInterest,
  };

  const commercialIntent =
    params.intent === "compra" ||
    params.intent === "consulta_precio" ||
    params.intent === "talles_envios";

  if (existingIdx >= 0) {
    const existing = state.customers[existingIdx]!;
    const interests = [...existing.interests];
    if (
      cleanInterest &&
      !interests.some(
        (item) => normalizeMatchText(item) === normalizeMatchText(cleanInterest),
      )
    ) {
      interests.unshift(cleanInterest);
    }

    let nextStage = existing.purchaseStage;
    if (params.direction !== "recovery") {
      if (existing.purchaseStage === "nuevo" && commercialIntent) {
        nextStage = "interesado";
      } else if (existing.purchaseStage === "recuperar" && commercialIntent) {
        nextStage = "interesado";
      }
    }

    const updated: CustomerProfile = {
      ...existing,
      name: cleanName || existing.name,
      lastSeenAt: params.direction === "recovery" ? existing.lastSeenAt : nowIso,
      messageCount:
        params.direction === "recovery"
          ? existing.messageCount
          : existing.messageCount + 1,
      lastIntent:
        params.direction === "recovery" ? existing.lastIntent : params.intent,
      purchaseStage: nextStage,
      interests: interests.slice(0, 8),
      interactions: [interaction, ...existing.interactions].slice(0, 12),
    };

    state.customers.splice(existingIdx, 1);
    state.customers.unshift(updated);
    persistState(state);
    return updated;
  }

  const created: CustomerProfile = {
    id: `cli-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
    phone: cleanPhone,
    name: cleanName,
    channel: params.channel,
    firstSeenAt: nowIso,
    lastSeenAt: nowIso,
    messageCount: params.direction === "recovery" ? 0 : 1,
    lastIntent: params.intent,
    purchaseStage: commercialIntent ? "interesado" : "nuevo",
    interests: cleanInterest ? [cleanInterest] : [],
    notes: "",
    recoverySentAt: null,
    interactions: [interaction],
  };

  state.customers.unshift(created);
  state.customers = state.customers.slice(0, 100);
  persistState(state);
  return created;
}

export function updateCustomerFromUi(
  id: string,
  patch: {
    name?: string | null;
    purchaseStage?: CustomerStage;
    notes?: string;
  },
): CustomerProfile | null {
  const state = getNahueState();
  const idx = state.customers.findIndex((c) => c.id === id);
  if (idx < 0) return null;
  const current = state.customers[idx]!;
  const updated: CustomerProfile = {
    ...current,
    name:
      patch.name !== undefined
        ? patch.name?.trim() || null
        : current.name,
    purchaseStage: patch.purchaseStage ?? current.purchaseStage,
    notes: patch.notes !== undefined ? patch.notes.slice(0, 500) : current.notes,
  };
  state.customers[idx] = updated;
  persistState(state);
  return updated;
}

export function buildRecoveryMessage(
  customer: CustomerProfile,
  settings: NahueSettings,
): string {
  const nombre = customer.name?.trim().split(/\s+/)[0] || "amigo/a";
  const interes = customer.interests[0] || "nuestros sombreros artesanales";
  return settings.recoveryTemplate
    .replace(/\{\{\s*nombre\s*\}\}/gi, nombre)
    .replace(/\{\{\s*interes\s*\}\}/gi, interes);
}

export function getRecoverableCustomers(nowMs = Date.now()): CustomerProfile[] {
  const state = getNahueState();
  if (!state.settings.recoveryEnabled) return [];
  const delayMs = Math.max(1, state.settings.recoveryDelayMinutes) * 60 * 1000;

  return state.customers.filter((c) => {
    if (c.purchaseStage === "cerrado") return false;
    const isCommercial =
      c.lastIntent === "compra" ||
      c.lastIntent === "consulta_precio" ||
      c.lastIntent === "talles_envios" ||
      c.purchaseStage === "interesado";
    if (!isCommercial) return false;

    const lastSeenMs = Date.parse(c.lastSeenAt);
    if (!Number.isFinite(lastSeenMs)) return false;
    if (nowMs - lastSeenMs < delayMs) return false;

    if (c.recoverySentAt) {
      const sentMs = Date.parse(c.recoverySentAt);
      if (Number.isFinite(sentMs) && sentMs >= lastSeenMs) {
        return false;
      }
    }
    return true;
  });
}

export function markCustomerRecoverySent(
  id: string,
  messageSent: string,
): CustomerProfile | null {
  const state = getNahueState();
  const idx = state.customers.findIndex((c) => c.id === id);
  if (idx < 0) return null;
  const current = state.customers[idx]!;
  const nowIso = new Date().toISOString();

  const interaction: CustomerInteraction = {
    id: `rec-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
    createdAt: nowIso,
    channel: current.channel,
    direction: "recovery",
    userMessage: "[Seguimiento automático de venta]",
    replyPreview: messageSent.slice(0, 260),
    intent: current.lastIntent,
    interest: current.interests[0] ?? null,
  };

  const updated: CustomerProfile = {
    ...current,
    recoverySentAt: nowIso,
    purchaseStage: "recuperar",
    interactions: [interaction, ...current.interactions].slice(0, 12),
  };

  state.customers[idx] = updated;
  persistState(state);
  return updated;
}
