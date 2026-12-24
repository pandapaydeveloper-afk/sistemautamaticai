import fs from "node:fs";
import path from "node:path";
import {
  calculateStoreQuote,
  matchActiveMember,
  type CartSelectionInput,
  type StorePurchaseMode,
} from "@/modules/commerce/pricing";

export type AiProvider = "gemini" | "openai";

export interface CatalogItem {
  id: string;
  name: string;
  price: number;
  wholesalePrice?: number | null;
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

export interface MembershipTier {
  id: string;
  name: string;
  badge: string;
  monthlyPrice: number;
  annualPrice: number;
  discountPercent: number;
  affiliateCommissionPercent: number;
  freeShipping: boolean;
  earlyAccessHours: number;
  perks: string[];
  active: boolean;
}

export type ClubMemberStatus = "activo" | "pausado" | "pendiente";

export interface ClubMember {
  id: string;
  name: string;
  phone: string;
  email: string;
  tierId: string;
  referralCode: string;
  billingCycle: "mensual" | "anual";
  status: ClubMemberStatus;
  referredByCode: string | null;
  affiliateCreditsArs: number;
  totalOrdersReferred: number;
  totalSalesReferredArs: number;
  joinedAt: string;
  notes: string;
}

export type StoreOrderStatus =
  | "pendiente"
  | "pagado"
  | "preparando"
  | "enviado"
  | "cancelado";

export interface StoreOrderItem {
  catalogId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  variant?: string;
}

export interface StoreOrder {
  id: string;
  orderNumber: string;
  purchaseMode?: StorePurchaseMode;
  createdAt: string;
  updatedAt: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  shippingAddress: string;
  notes: string;
  items: StoreOrderItem[];
  paymentMethod: "mercadopago" | "transferencia";
  paymentProvider: "mercadopago_live" | "mercadopago_simulator" | "transferencia_directa";
  mpPreferenceId: string | null;
  mpPaymentId: string | null;
  mpInitPoint: string | null;
  subtotalArs: number;
  wholesaleSavingsArs?: number;
  memberDiscountArs: number;
  transferDiscountArs: number;
  shippingArs: number;
  totalArs: number;
  appliedCode: string | null;
  memberId: string | null;
  affiliateMemberId: string | null;
  affiliateCommissionArs: number;
  status: StoreOrderStatus;
  stockDeducted: boolean;
}

export interface AboutUsCard {
  title: string;
  body: string;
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
  storeEnabled: boolean;
  storeHeadline: string;
  wholesaleEnabled: boolean;
  wholesaleMinUnits: number;
  wholesaleDiscountPercent: number;
  wholesaleHeadline: string;
  transferDiscountPercent: number;
  transferAlias: string;
  transferHolder: string;
  shippingFlatFee: number;
  freeShippingThreshold: number;
  clubEnabled: boolean;
  clubDropTitle: string;
  clubEarlyAccessHours: number;
  aboutUsEnabled: boolean;
  aboutUsBadge: string;
  aboutUsTitle: string;
  aboutUsText: string;
  aboutUsShowInstagram: boolean;
  aboutUsShowCards: boolean;
  aboutUsCards: AboutUsCard[];
  instagramHandle: string;
  instagramUrl: string;
}

export type AdminOperation =
  | {
      type: "upsert_catalog";
      id?: string;
      name: string;
      price: number;
      wholesalePrice?: number | null;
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
  membershipTiers?: MembershipTier[];
  clubMembers?: ClubMember[];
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

export interface PendingAdminVerification {
  phone: string;
  code: string;
  requestedAt: string;
  requestedBy: string;
  deliveryChannel?: "evolution" | "whatsapp_cloud" | "none";
  deliveryOk?: boolean;
  deliveryDetail?: string | null;
}

export interface MercadoPagoOAuthConnection {
  accessToken: string;
  refreshToken: string | null;
  tokenType: string;
  expiresAt: string | null;
  mpUserId: string | null;
  publicKey: string | null;
  liveMode: boolean;
  connectedAt: string;
  connectedLabel: string | null;
}

export interface MercadoPagoConnectionSummary {
  configured: boolean;
  source: "oauth" | "env" | "none";
  mpUserId: string | null;
  liveMode: boolean;
  connectedAt: string | null;
  connectedLabel: string | null;
  expiresAt: string | null;
}

export interface MercadoPagoOAuthAppConfig {
  clientId: string;
  clientSecret: string;
}

export interface MercadoPagoOAuthPending {
  state: string;
  createdAt: string;
  redirectUri: string;
}

export interface CustomerThread {
  updatedAt: string;
  turns: Array<{ role: "user" | "assistant"; content: string }>;
  awaitingCounterpartyReply?: boolean;
  replyInFlightUntil?: string | null;
  replyLockToken?: string | null;
  lastInboundMessageId?: string | null;
  lastInboundAtMs?: number | null;
  lastInboundFingerprint?: string | null;
  lastAssistantSentAtMs?: number | null;
  lastOutboundMessageId?: string | null;
}

export interface NahueState {
  settings: NahueSettings;
  billing: OpenAiBillingState;
  catalog: CatalogItem[];
  faqs: KnowledgeFaqItem[];
  customers: CustomerProfile[];
  membershipTiers: MembershipTier[];
  clubMembers: ClubMember[];
  orders: StoreOrder[];
  pausedPhones: string[];
  pendingActions: Record<string, PendingAdminAction>;
  pendingAdminVerification: PendingAdminVerification | null;
  mercadoPagoOAuth: MercadoPagoOAuthConnection | null;
  mercadoPagoOAuthApp: MercadoPagoOAuthAppConfig | null;
  mercadoPagoOAuthPending: MercadoPagoOAuthPending | null;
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
    storeEnabled: true,
    storeHeadline:
      "Sombreros artesanales hechos a mano — 100% lana de oveja y pelo de conejo",
    wholesaleEnabled: true,
    wholesaleMinUnits: 5,
    wholesaleDiscountPercent: 25,
    wholesaleHeadline:
      "Precios especiales por volumen para comercios, revendedores y eventos",
    transferDiscountPercent: 10,
    transferAlias: "ANDINO.SOMBREROS",
    transferHolder: "Andino Sombreros Artesanales",
    shippingFlatFee: 9500,
    freeShippingThreshold: 120000,
    clubEnabled: true,
    clubDropTitle: "Colección Cordillera — Drop Limitado",
    clubEarlyAccessHours: 48,
    aboutUsEnabled: true,
    aboutUsBadge: "Quiénes somos • Regionales del Norte 🇦🇷",
    aboutUsTitle: "Andino Jujuy — Tradición y calidad en cada pieza",
    aboutUsText:
      "Somos ANDINO JUJUY — tradición y calidad en cada pieza desde el norte argentino para todo el país y el mundo. Elaboramos sombreros artesanales hechos a mano y somos proveedores de fieltros y campanas para sombrerería en 100% lana de oveja (200 g) y pelo de conejo (180 g). Cada pieza atraviesa nuestro oficio paso a paso de vapor, horma, film y presión, acompañando tanto a compradores unitarios como a cientos de clientes, talleres, locales y revendedores mayoristas.",
    aboutUsShowInstagram: true,
    aboutUsShowCards: true,
    aboutUsCards: [
      {
        title: "Materias Primas Oficiales",
        body: "Fieltros y sombreros terminados en 100% lana de oveja (200 g) y pelo de conejo (180 g), elegidos por durabilidad, estructura y terminación artesanal.",
      },
      {
        title: "Oficio del Sombrerero",
        body: "Proceso tradicional paso a paso (01 Vapor · 02 Horma · 03 Film · 04 Presión) desde Jujuy y Purmamarca, cuidando cada ala y copa.",
      },
      {
        title: "Desde Argentina al Mundo",
        body: "Cientos de clientes mayoristas y emprendedores nos eligen. Sin mínimos imposibles, con envíos a todo el país y consultas por exportación.",
      },
    ],
    instagramHandle: "@andino.jujuy",
    instagramUrl: "https://www.instagram.com/andino.jujuy",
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
        "fieltro",
        "campana",
        "campanas",
        "gramaje",
        "artesanal",
        "hecho a mano",
        "calidad",
      ],
      question: "¿De qué material están hechos los sombreros y fieltros?",
      answer:
        "Todos los sombreros y campanas/fieltros de Andino Jujuy están elaborados artesanalmente a mano en 100% lana de oveja (200 g) y pelo de conejo (180 g), con proceso de vapor, horma, film y presión.",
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
      keywords: [
        "envio",
        "envío",
        "entrega",
        "demora",
        "despacho",
        "llega",
        "exterior",
        "internacional",
        "exportacion",
        "exportación",
      ],
      question: "¿Cómo funcionan los envíos y entregas?",
      answer:
        "Hacemos envíos a toda la Argentina con seguimiento y embalaje reforzado, y también respondemos consultas por envíos internacionales y exportación al exterior.",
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
  membershipTiers: [
    {
      id: "tier-socio-clasico",
      name: "Classic",
      badge: "CLASSIC",
      monthlyPrice: 12000,
      annualPrice: 115000,
      discountPercent: 10,
      affiliateCommissionPercent: 5,
      freeShipping: false,
      earlyAccessHours: 24,
      perks: [
        "Tarjeta virtual Classic plateada con código personal",
        "10% OFF automático en tienda y WhatsApp",
        "Acceso anticipado 24 hs antes a drops limitados",
        "Código de referido con 5% de comisión",
      ],
      active: true,
    },
    {
      id: "tier-artesano-vip",
      name: "Gold",
      badge: "GOLD",
      monthlyPrice: 24000,
      annualPrice: 230000,
      discountPercent: 20,
      affiliateCommissionPercent: 10,
      freeShipping: true,
      earlyAccessHours: 48,
      perks: [
        "Tarjeta virtual Gold dorada VIP con beneficios exclusivos",
        "20% OFF preferencial en toda la colección",
        "Envíos bonificados a todo el país",
        "Acceso anticipado 48 hs a piezas únicas y 10% por referidos",
      ],
      active: true,
    },
  ],
  clubMembers: [
    {
      id: "mem-andino-vip",
      name: "Embajador Andino",
      phone: "+5493885202494",
      email: "club@andino.ar",
      tierId: "tier-artesano-vip",
      referralCode: "ANDINO-VIP",
      billingCycle: "anual",
      status: "activo",
      referredByCode: null,
      affiliateCreditsArs: 0,
      totalOrdersReferred: 0,
      totalSalesReferredArs: 0,
      joinedAt: "2026-12-01T12:00:00.000Z",
      notes: "Socio Gold oficial inicial del Club Andino (editable desde /panel).",
    },
  ],
  orders: [],
  pausedPhones: [],
  pendingActions: {},
  pendingAdminVerification: null,
  mercadoPagoOAuth: null,
  mercadoPagoOAuthApp: null,
  mercadoPagoOAuthPending: null,
  customerThreads: {},
  processedMessageIds: [],
  history: [],
  logs: [],
};

const globalForNahue = globalThis as unknown as {
  __nahueStore?: NahueState;
  __nahueStorePath?: string;
  __nahueLastCloudSyncAt?: number;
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
      storeEnabled:
        typeof raw.settings?.storeEnabled === "boolean"
          ? raw.settings.storeEnabled
          : base.settings.storeEnabled,
      storeHeadline:
        typeof raw.settings?.storeHeadline === "string" &&
        raw.settings.storeHeadline.trim().length > 0
          ? raw.settings.storeHeadline
          : base.settings.storeHeadline,
      wholesaleEnabled:
        typeof raw.settings?.wholesaleEnabled === "boolean"
          ? raw.settings.wholesaleEnabled
          : base.settings.wholesaleEnabled,
      wholesaleMinUnits:
        typeof raw.settings?.wholesaleMinUnits === "number" &&
        Number.isFinite(raw.settings.wholesaleMinUnits) &&
        raw.settings.wholesaleMinUnits >= 1
          ? Math.round(raw.settings.wholesaleMinUnits)
          : base.settings.wholesaleMinUnits,
      wholesaleDiscountPercent:
        typeof raw.settings?.wholesaleDiscountPercent === "number" &&
        Number.isFinite(raw.settings.wholesaleDiscountPercent)
          ? raw.settings.wholesaleDiscountPercent
          : base.settings.wholesaleDiscountPercent,
      wholesaleHeadline:
        typeof raw.settings?.wholesaleHeadline === "string" &&
        raw.settings.wholesaleHeadline.trim().length > 0
          ? raw.settings.wholesaleHeadline
          : base.settings.wholesaleHeadline,
      transferDiscountPercent:
        typeof raw.settings?.transferDiscountPercent === "number" &&
        Number.isFinite(raw.settings.transferDiscountPercent)
          ? raw.settings.transferDiscountPercent
          : base.settings.transferDiscountPercent,
      transferAlias:
        typeof raw.settings?.transferAlias === "string" &&
        raw.settings.transferAlias.trim().length > 0
          ? raw.settings.transferAlias
          : base.settings.transferAlias,
      transferHolder:
        typeof raw.settings?.transferHolder === "string" &&
        raw.settings.transferHolder.trim().length > 0
          ? raw.settings.transferHolder
          : base.settings.transferHolder,
      shippingFlatFee:
        typeof raw.settings?.shippingFlatFee === "number" &&
        Number.isFinite(raw.settings.shippingFlatFee)
          ? raw.settings.shippingFlatFee
          : base.settings.shippingFlatFee,
      freeShippingThreshold:
        typeof raw.settings?.freeShippingThreshold === "number" &&
        Number.isFinite(raw.settings.freeShippingThreshold)
          ? raw.settings.freeShippingThreshold
          : base.settings.freeShippingThreshold,
      clubEnabled:
        typeof raw.settings?.clubEnabled === "boolean"
          ? raw.settings.clubEnabled
          : base.settings.clubEnabled,
      clubDropTitle:
        typeof raw.settings?.clubDropTitle === "string" &&
        raw.settings.clubDropTitle.trim().length > 0
          ? raw.settings.clubDropTitle
          : base.settings.clubDropTitle,
      clubEarlyAccessHours:
        typeof raw.settings?.clubEarlyAccessHours === "number" &&
        Number.isFinite(raw.settings.clubEarlyAccessHours)
          ? raw.settings.clubEarlyAccessHours
          : base.settings.clubEarlyAccessHours,
      aboutUsEnabled:
        typeof raw.settings?.aboutUsEnabled === "boolean"
          ? raw.settings.aboutUsEnabled
          : base.settings.aboutUsEnabled,
      aboutUsBadge:
        typeof raw.settings?.aboutUsBadge === "string"
          ? raw.settings.aboutUsBadge
          : base.settings.aboutUsBadge,
      aboutUsTitle:
        typeof raw.settings?.aboutUsTitle === "string" &&
        raw.settings.aboutUsTitle.trim().length > 0
          ? raw.settings.aboutUsTitle
          : base.settings.aboutUsTitle,
      aboutUsShowInstagram:
        typeof raw.settings?.aboutUsShowInstagram === "boolean"
          ? raw.settings.aboutUsShowInstagram
          : base.settings.aboutUsShowInstagram,
      aboutUsShowCards:
        typeof raw.settings?.aboutUsShowCards === "boolean"
          ? raw.settings.aboutUsShowCards
          : base.settings.aboutUsShowCards,
      aboutUsCards:
        Array.isArray(raw.settings?.aboutUsCards) &&
        raw.settings.aboutUsCards.length > 0
          ? raw.settings.aboutUsCards
          : base.settings.aboutUsCards,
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
    membershipTiers:
      Array.isArray(raw.membershipTiers) && raw.membershipTiers.length > 0
        ? raw.membershipTiers
        : base.membershipTiers,
    clubMembers: Array.isArray(raw.clubMembers)
      ? raw.clubMembers
      : base.clubMembers,
    orders: Array.isArray(raw.orders) ? raw.orders.slice(0, 120) : [],
    pausedPhones: Array.isArray(raw.pausedPhones) ? raw.pausedPhones : [],
    pendingActions:
      raw.pendingActions && typeof raw.pendingActions === "object"
        ? raw.pendingActions
        : {},
    pendingAdminVerification:
      raw.pendingAdminVerification &&
      typeof raw.pendingAdminVerification === "object" &&
      typeof raw.pendingAdminVerification.phone === "string"
        ? raw.pendingAdminVerification
        : null,
    mercadoPagoOAuth:
      raw.mercadoPagoOAuth &&
      typeof raw.mercadoPagoOAuth === "object" &&
      typeof raw.mercadoPagoOAuth.accessToken === "string" &&
      raw.mercadoPagoOAuth.accessToken.trim().length > 0
        ? raw.mercadoPagoOAuth
        : null,
    mercadoPagoOAuthApp:
      raw.mercadoPagoOAuthApp &&
      typeof raw.mercadoPagoOAuthApp === "object" &&
      typeof raw.mercadoPagoOAuthApp.clientId === "string" &&
      typeof raw.mercadoPagoOAuthApp.clientSecret === "string"
        ? raw.mercadoPagoOAuthApp
        : null,
    mercadoPagoOAuthPending:
      raw.mercadoPagoOAuthPending &&
      typeof raw.mercadoPagoOAuthPending === "object" &&
      typeof raw.mercadoPagoOAuthPending.state === "string"
        ? raw.mercadoPagoOAuthPending
        : null,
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
export async function syncNahueStateFromCloud(options?: {
  maxAgeMs?: number;
}): Promise<NahueState> {
  const cfg = getRedisRestConfig();
  if (!cfg) {
    return getNahueState();
  }

  const maxAgeMs = options?.maxAgeMs ?? 0;
  if (
    maxAgeMs > 0 &&
    globalForNahue.__nahueStore &&
    typeof globalForNahue.__nahueLastCloudSyncAt === "number" &&
    Date.now() - globalForNahue.__nahueLastCloudSyncAt < maxAgeMs
  ) {
    return globalForNahue.__nahueStore;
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
        globalForNahue.__nahueLastCloudSyncAt = Date.now();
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
    if (res.ok) {
      globalForNahue.__nahueLastCloudSyncAt = Date.now();
    }
    return res.ok;
  } catch (err) {
    console.error("[Nahue Cloud Flush Error]", err);
    return false;
  }
}

async function acquireRedisNxLock(
  lockSuffix: string,
  value: string,
  ttlSeconds: number,
): Promise<boolean> {
  const cfg = getRedisRestConfig();
  if (!cfg) return true;
  try {
    const res = await fetch(cfg.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([
        "SET",
        `${cfg.key}:${lockSuffix}`,
        value,
        "NX",
        "EX",
        String(Math.max(1, Math.round(ttlSeconds))),
      ]),
      cache: "no-store",
    });
    if (!res.ok) return true;
    const data = (await res.json()) as { result?: string | null };
    return data.result === "OK";
  } catch {
    return true;
  }
}

async function releaseRedisLockIfOwned(
  lockSuffix: string,
  token: string,
): Promise<void> {
  const cfg = getRedisRestConfig();
  if (!cfg || !token) return;
  try {
    const fullKey = `${cfg.key}:${lockSuffix}`;
    const checkRes = await fetch(
      `${cfg.url}/get/${encodeURIComponent(fullKey)}`,
      {
        method: "GET",
        headers: { Authorization: `Bearer ${cfg.token}` },
        cache: "no-store",
      },
    );
    if (!checkRes.ok) return;
    const data = (await checkRes.json()) as { result?: string | null };
    if (data.result === token) {
      await fetch(cfg.url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${cfg.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(["DEL", fullKey]),
        cache: "no-store",
      });
    }
  } catch {
    // TTL libera el lock si la red falla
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

export function normalizeAdminPhoneDisplay(phone: string): string {
  const clean = phone.trim().replace(/[^\d+]/g, "");
  if (!clean) return "";
  if (clean.startsWith("+")) return clean;
  const digits = clean.replace(/\D/g, "");
  return digits ? `+${digits}` : "";
}

export function buildAdminVerificationWhatsAppText(params: {
  adminName: string;
  businessName: string;
  code: string;
}): string {
  return [
    `¡Hola **${params.adminName}**! 👋`,
    `Desde el Panel Web de **${params.businessName}** solicitaron activar este número como **Administrador principal**.`,
    "",
    `Respondé **CONFIRMAR** (o el código **${params.code}**) a este mensaje para darte poder de:`,
    "• Subir y editar ítems del catálogo (texto o audio)",
    "• Cambiar precios, stock y horarios",
    "• Darle órdenes al asistente de WhatsApp",
  ].join("\n");
}

export function requestAdminPhoneChangeVerification(params: {
  newPhone: string;
  requestedBy?: string;
}): PendingAdminVerification {
  const formatted = normalizeAdminPhoneDisplay(params.newPhone);
  if (normalizePhoneDigits(formatted).length < 8) {
    throw new Error("Ingresá un número de WhatsApp válido (con código de país/área).");
  }
  const state = getNahueState();
  const code = String(Math.floor(100000 + Math.random() * 900000));
  const pending: PendingAdminVerification = {
    phone: formatted,
    code,
    requestedAt: new Date().toISOString(),
    requestedBy: params.requestedBy?.trim() || state.settings.adminName,
  };
  state.pendingAdminVerification = pending;
  appendActivityLog({
    channel: "web",
    role: "admin",
    fromPhone: formatted,
    inputType: "text",
    userMessage: `Solicitud de cambio de número administrador a ${formatted}`,
    replyPreview: `Esperando confirmación por WhatsApp (código ${code})`,
    source: "admin_mode",
    needsHuman: false,
  });
  persistState(state);
  return pending;
}

export function updatePendingAdminDeliveryStatus(params: {
  deliveryChannel: "evolution" | "whatsapp_cloud" | "none";
  deliveryOk: boolean;
  deliveryDetail?: string | null;
  sentMessageId?: string | null;
}) {
  const state = getNahueState();
  if (!state.pendingAdminVerification) return;
  state.pendingAdminVerification = {
    ...state.pendingAdminVerification,
    deliveryChannel: params.deliveryChannel,
    deliveryOk: params.deliveryOk,
    deliveryDetail: params.deliveryDetail ?? null,
  };
  if (params.sentMessageId) {
    markMessageProcessed(params.sentMessageId);
  }
  persistState(state);
}

export function cancelPendingAdminPhoneVerification(): void {
  const state = getNahueState();
  if (!state.pendingAdminVerification) return;
  state.pendingAdminVerification = null;
  persistState(state);
}

export function isConfirmationForPendingAdmin(params: {
  fromPhone: string;
  text: string;
}): boolean {
  const state = getNahueState();
  const pending = state.pendingAdminVerification;
  if (!pending) return false;
  if (!phonesMatch(params.fromPhone, pending.phone)) return false;

  const normalized = params.text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[!¡?¿.,]/g, " ")
    .trim();

  if (
    /^(?:confirmar|confirmo|si|acepto|aceptar|ok|activar|listo|soy nahuel|soy el administrador)$/.test(
      normalized,
    ) ||
    /\bconfirmar\b/.test(normalized)
  ) {
    return true;
  }

  const digitsOnly = params.text.replace(/\D/g, "");
  return Boolean(pending.code && digitsOnly.includes(pending.code));
}

export function confirmPendingAdminPhone(params: {
  fromPhone: string;
  channel?: "whatsapp" | "web";
}): {
  confirmed: boolean;
  activatedPhone: string;
  historyCode?: string;
  reply: string;
} {
  const state = getNahueState();
  const pending = state.pendingAdminVerification;
  if (!pending || !phonesMatch(params.fromPhone, pending.phone)) {
    return {
      confirmed: false,
      activatedPhone: "",
      reply: "No hay ninguna solicitud pendiente de administrador para este número.",
    };
  }

  const activatedPhone = normalizeAdminPhoneDisplay(pending.phone);
  const { entry } = applyAdminOperations({
    actorPhone: activatedPhone,
    actorName: state.settings.adminName,
    channel: params.channel ?? "whatsapp",
    inputType: "text",
    rawCommand: `confirm_admin_phone:${activatedPhone}`,
    summary: `Confirmado ${activatedPhone} como número de Administrador (${state.settings.adminName})`,
    operations: [{ type: "update_settings", patch: { adminPhones: [activatedPhone] } }],
  });

  state.pendingAdminVerification = null;
  const reply = [
    `✅ **¡Número de Administrador confirmado!**`,
    "",
    `A partir de ahora **${activatedPhone}** tiene permisos completos de **Administrador** en **${state.settings.businessName}**.`,
    "Ya podés subir ítems al catálogo por texto o audio, cambiar precios/stock y darle órdenes al bot.",
    "Escribí **/ayuda** para ver ejemplos.",
  ].join("\n");

  appendActivityLog({
    channel: params.channel ?? "whatsapp",
    role: "admin",
    fromPhone: activatedPhone,
    inputType: "text",
    userMessage: "CONFIRMAR administrador",
    replyPreview: reply.slice(0, 140),
    source: "admin_mode",
    needsHuman: false,
  });
  persistState(state);

  return {
    confirmed: true,
    activatedPhone,
    historyCode: entry?.code,
    reply,
  };
}

function createSnapshot(state: NahueState): StateSnapshot {
  return structuredClone({
    settings: state.settings,
    faqs: state.faqs,
    catalog: state.catalog,
    pausedPhones: state.pausedPhones,
    membershipTiers: state.membershipTiers,
    clubMembers: state.clubMembers,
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
  state.history = state.history.slice(0, 25);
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
          wholesalePrice:
            op.wholesalePrice !== undefined
              ? op.wholesalePrice
              : current.wholesalePrice,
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
          wholesalePrice:
            typeof op.wholesalePrice === "number" && op.wholesalePrice > 0
              ? op.wholesalePrice
              : null,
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
  if (Array.isArray(restored.membershipTiers)) {
    state.membershipTiers = restored.membershipTiers;
  }
  if (Array.isArray(restored.clubMembers)) {
    state.clubMembers = restored.clubMembers;
  }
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
  wholesalePrice?: number | null;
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

export type ReplyTurnBlockReason =
  | "duplicate_message"
  | "reply_in_flight"
  | "awaiting_counterparty_reply"
  | "stale_inbound_message";

export function normalizeInboundTimestampMs(
  raw: number | string | null | undefined,
): number | null {
  if (raw === undefined || raw === null || raw === "") return null;
  const num = typeof raw === "number" ? raw : Number(String(raw).trim());
  if (!Number.isFinite(num) || num <= 0) return null;
  return num < 1e12 ? Math.round(num * 1000) : Math.round(num);
}

function buildMessageFingerprint(text?: string | null): string | null {
  const clean = (text ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  return clean ? clean.slice(0, 160) : null;
}

/**
 * Regla anti-cascada: solo autoriza 1 respuesta de la IA cuando entra un mensaje nuevo
 * y distinto de la otra parte; bloquea reintentos, ráfagas en vuelo y mensajes viejos/repetidos
 * hasta que vuelva a responder el contacto.
 */
export async function tryClaimIncomingReplyTurn(params: {
  phone: string;
  messageId?: string | null;
  messageTimestampMs?: number | null;
  textFingerprint?: string | null;
  lockTtlMs?: number;
  nowMs?: number;
}): Promise<{
  allowed: boolean;
  reason?: ReplyTurnBlockReason;
  lockToken?: string;
  previousAwaitingState?: boolean;
}> {
  const key = normalizePhoneDigits(params.phone) || params.phone.trim();
  if (!key) return { allowed: false, reason: "awaiting_counterparty_reply" };

  const nowMs = params.nowMs ?? Date.now();
  const cleanMsgId = (params.messageId ?? "").trim() || null;
  const fingerprint = buildMessageFingerprint(params.textFingerprint);
  const state = getNahueState();
  const thread = state.customerThreads[key];
  const previousAwaitingState = Boolean(thread?.awaitingCounterpartyReply);

  if (
    cleanMsgId &&
    (state.processedMessageIds.includes(cleanMsgId) ||
      thread?.lastInboundMessageId === cleanMsgId ||
      thread?.lastOutboundMessageId === cleanMsgId)
  ) {
    return { allowed: false, reason: "duplicate_message" };
  }

  if (thread?.replyInFlightUntil) {
    const lockUntilMs = Date.parse(thread.replyInFlightUntil);
    if (Number.isFinite(lockUntilMs) && lockUntilMs > nowMs) {
      return { allowed: false, reason: "reply_in_flight" };
    }
  }

  if (thread?.awaitingCounterpartyReply && !cleanMsgId) {
    if (
      !fingerprint ||
      fingerprint === thread.lastInboundFingerprint ||
      (typeof thread.lastAssistantSentAtMs === "number" &&
        nowMs - thread.lastAssistantSentAtMs < 15000)
    ) {
      return { allowed: false, reason: "awaiting_counterparty_reply" };
    }
  }

  if (
    typeof params.messageTimestampMs === "number" &&
    Number.isFinite(params.messageTimestampMs) &&
    thread
  ) {
    if (
      typeof thread.lastInboundAtMs === "number" &&
      params.messageTimestampMs < thread.lastInboundAtMs
    ) {
      return { allowed: false, reason: "stale_inbound_message" };
    }
    if (
      typeof thread.lastAssistantSentAtMs === "number" &&
      params.messageTimestampMs < thread.lastAssistantSentAtMs - 5000
    ) {
      return { allowed: false, reason: "stale_inbound_message" };
    }
  }

  const lockToken = `lock-${nowMs}-${Math.random().toString(16).slice(2, 8)}`;
  if (cleanMsgId) {
    const msgLockOk = await acquireRedisNxLock(`msg:${cleanMsgId}`, lockToken, 300);
    if (!msgLockOk) {
      return { allowed: false, reason: "duplicate_message" };
    }
  }

  const lockTtlMs = Math.max(5000, params.lockTtlMs ?? 45000);
  const replyLockOk = await acquireRedisNxLock(
    `reply-lock:${key}`,
    lockToken,
    Math.ceil(lockTtlMs / 1000),
  );
  if (!replyLockOk) {
    return { allowed: false, reason: "reply_in_flight" };
  }

  if (cleanMsgId) {
    markMessageProcessed(cleanMsgId);
  }

  const ttlMs = Math.max(1, state.settings.autoPurgeMinutes) * 60 * 1000;
  const existingAgeMs = thread ? nowMs - Date.parse(thread.updatedAt) : Infinity;
  const preservedTurns =
    thread && Number.isFinite(existingAgeMs) && existingAgeMs < ttlMs
      ? thread.turns
      : [];

  state.customerThreads[key] = {
    ...(thread ?? {}),
    updatedAt: new Date(nowMs).toISOString(),
    turns: preservedTurns,
    awaitingCounterpartyReply: true,
    replyInFlightUntil: new Date(nowMs + lockTtlMs).toISOString(),
    replyLockToken: lockToken,
    lastInboundMessageId: cleanMsgId ?? thread?.lastInboundMessageId ?? null,
    lastInboundAtMs: params.messageTimestampMs ?? nowMs,
    lastInboundFingerprint: fingerprint ?? thread?.lastInboundFingerprint ?? null,
  };
  persistState(state);
  await flushNahueStateToCloud();

  return { allowed: true, lockToken, previousAwaitingState };
}

export async function completeIncomingReplyTurn(params: {
  phone: string;
  lockToken?: string;
  sentMessageId?: string | null;
  nowMs?: number;
}): Promise<void> {
  const key = normalizePhoneDigits(params.phone) || params.phone.trim();
  if (!key) return;
  const nowMs = params.nowMs ?? Date.now();
  const state = getNahueState();
  const thread = state.customerThreads[key];
  const sentId = (params.sentMessageId ?? "").trim() || null;

  if (sentId) {
    markMessageProcessed(sentId);
  }

  state.customerThreads[key] = {
    ...(thread ?? { turns: [] }),
    updatedAt: new Date(nowMs).toISOString(),
    turns: thread?.turns ?? [],
    awaitingCounterpartyReply: true,
    replyInFlightUntil: null,
    replyLockToken: null,
    lastAssistantSentAtMs: nowMs,
    lastOutboundMessageId: sentId ?? thread?.lastOutboundMessageId ?? null,
  };
  persistState(state);
  await flushNahueStateToCloud();

  if (params.lockToken) {
    await releaseRedisLockIfOwned(`reply-lock:${key}`, params.lockToken);
  }
}

export async function releaseIncomingReplyLock(params: {
  phone: string;
  lockToken?: string;
  restoreAwaitingState?: boolean;
}): Promise<void> {
  const key = normalizePhoneDigits(params.phone) || params.phone.trim();
  if (!key) return;
  const state = getNahueState();
  const thread = state.customerThreads[key];
  if (thread && (!params.lockToken || thread.replyLockToken === params.lockToken)) {
    state.customerThreads[key] = {
      ...thread,
      awaitingCounterpartyReply: params.restoreAwaitingState ?? false,
      replyInFlightUntil: null,
      replyLockToken: null,
    };
    persistState(state);
    await flushNahueStateToCloud();
  }
  if (params.lockToken) {
    await releaseRedisLockIfOwned(`reply-lock:${key}`, params.lockToken);
  }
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
    if (thread.turns.length > 0) {
      state.customerThreads[key] = {
        ...thread,
        turns: [],
      };
      persistState(state);
    }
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
  const currentThread = state.customerThreads[key];
  const nextTurns = [
    ...existing,
    { role: "user" as const, content: params.userText.slice(0, 800) },
    { role: "assistant" as const, content: params.assistantReply.slice(0, 1000) },
  ].slice(-10);

  state.customerThreads[key] = {
    ...(currentThread ?? {}),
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


// ---------------------------------------------------------------------------
// Módulos V2: Tienda sincronizada con Mercado Pago y Club Andino (Membresías/Afiliados)
// ---------------------------------------------------------------------------

export function seedDemoCatalogFromUi(): CatalogItem[] {
  const state = getNahueState();
  if (state.catalog.length > 0) {
    return state.catalog;
  }
  const previousSnapshot = createSnapshot(state);
  const demoItems: CatalogItem[] = [
    {
      id: "cat-andino-gaucho",
      name: "Sombrero Gaucho Clásico",
      price: 85000,
      currency: "ARS",
      category: "Lana de Oveja",
      specs: "100% lana de oveja merino • Ala 9 cm • Talles 55 a 61 cm",
      description:
        "Tejido y modelado artesanalmente en horma tradicional con toquilla trenzada a mano.",
      imageUrl: "/products/gaucho.jpg",
      stockQuantity: 6,
      available: true,
    },
    {
      id: "cat-andino-cordillera",
      name: "Sombrero Cordillera VIP",
      price: 128000,
      currency: "ARS",
      category: "Pelo de Conejo",
      specs: "100% pelo de conejo afieltrado • Acabado aterciopelado • Talles 55 a 60 cm",
      description:
        "Pieza liviana e impermeable de alta durabilidad con banda interior de cuero.",
      imageUrl: "/products/cordillera.jpg",
      stockQuantity: 4,
      available: true,
    },
    {
      id: "cat-andino-altiplano",
      name: "Sombrero Altiplano Ala Ancha",
      price: 96000,
      currency: "ARS",
      category: "Lana de Oveja",
      specs: "100% lana de oveja • Ala ancha 10.5 cm • Color vicuña natural",
      description:
        "Silueta versátil pensada para campo, ciudad y eventos al aire libre.",
      imageUrl: "/products/altiplano.jpg",
      stockQuantity: 5,
      available: true,
    },
  ];
  state.catalog = demoItems;
  recordHistoryEntry(state, {
    previousSnapshot,
    actorPhone: "web-admin",
    actorName: "Panel Web",
    channel: "web",
    inputType: "ui",
    rawCommand: "seed_demo_catalog",
    summary: "Carga inicial de 3 sombreros artesanales de muestra editables",
  });
  persistState(state);
  return state.catalog;
}

export function upsertMembershipTierFromUi(input: {
  id?: string;
  name: string;
  badge?: string;
  monthlyPrice: number;
  annualPrice?: number;
  discountPercent: number;
  affiliateCommissionPercent: number;
  freeShipping: boolean;
  earlyAccessHours?: number;
  perks?: string[];
  active?: boolean;
}): MembershipTier {
  const state = getNahueState();
  const previousSnapshot = createSnapshot(state);
  const existingIdx = input.id
    ? state.membershipTiers.findIndex((t) => t.id === input.id)
    : state.membershipTiers.findIndex(
        (t) => normalizeMatchText(t.name) === normalizeMatchText(input.name),
      );

  const monthly = Math.max(0, Math.round(Number(input.monthlyPrice) || 0));
  const annual =
    typeof input.annualPrice === "number" && Number.isFinite(input.annualPrice)
      ? Math.max(0, Math.round(input.annualPrice))
      : Math.round(monthly * 10);

  const nextTier: MembershipTier = {
    id:
      existingIdx >= 0
        ? state.membershipTiers[existingIdx]!.id
        : `tier-${Date.now()}-${Math.random().toString(16).slice(2, 5)}`,
    name: input.name.trim(),
    badge: (input.badge ?? input.name.trim().split(/\s+/)[0] ?? "VIP").trim(),
    monthlyPrice: monthly,
    annualPrice: annual,
    discountPercent: Math.max(0, Math.min(80, Number(input.discountPercent) || 0)),
    affiliateCommissionPercent: Math.max(
      0,
      Math.min(50, Number(input.affiliateCommissionPercent) || 0),
    ),
    freeShipping: Boolean(input.freeShipping),
    earlyAccessHours: Math.max(0, Math.round(Number(input.earlyAccessHours) || 0)),
    perks:
      input.perks && input.perks.length > 0
        ? input.perks.map((p) => p.trim()).filter(Boolean)
        : existingIdx >= 0
          ? state.membershipTiers[existingIdx]!.perks
          : ["Descuento preferencial en tienda y WhatsApp"],
    active:
      typeof input.active === "boolean"
        ? input.active
        : existingIdx >= 0
          ? state.membershipTiers[existingIdx]!.active
          : true,
  };

  if (existingIdx >= 0) {
    state.membershipTiers[existingIdx] = nextTier;
  } else {
    state.membershipTiers.push(nextTier);
  }

  recordHistoryEntry(state, {
    previousSnapshot,
    actorPhone: "web-admin",
    actorName: "Panel Web",
    channel: "web",
    inputType: "ui",
    rawCommand: `upsert_tier:${nextTier.name}`,
    summary: `Plan Club Andino "${nextTier.name}" guardado (${nextTier.discountPercent}% OFF, comisión ${nextTier.affiliateCommissionPercent}%)`,
  });
  persistState(state);
  return nextTier;
}

export function toggleMembershipTierFromUi(id: string): MembershipTier | null {
  const state = getNahueState();
  const tier = state.membershipTiers.find((t) => t.id === id);
  if (!tier) return null;
  const previousSnapshot = createSnapshot(state);
  tier.active = !tier.active;
  recordHistoryEntry(state, {
    previousSnapshot,
    actorPhone: "web-admin",
    actorName: "Panel Web",
    channel: "web",
    inputType: "ui",
    rawCommand: `toggle_tier:${id}`,
    summary: `Plan "${tier.name}" ${tier.active ? "activado" : "pausado"}`,
  });
  persistState(state);
  return tier;
}

export function deleteMembershipTierFromUi(id: string): boolean {
  const state = getNahueState();
  const target = state.membershipTiers.find((t) => t.id === id);
  if (!target) return false;
  const previousSnapshot = createSnapshot(state);
  state.membershipTiers = state.membershipTiers.filter((t) => t.id !== id);
  recordHistoryEntry(state, {
    previousSnapshot,
    actorPhone: "web-admin",
    actorName: "Panel Web",
    channel: "web",
    inputType: "ui",
    rawCommand: `delete_tier:${id}`,
    summary: `Plan "${target.name}" eliminado de Club Andino`,
  });
  persistState(state);
  return true;
}

function generateReferralCode(name: string, state: NahueState): string {
  const base = name
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 8);
  const prefix = base || "ANDINO";
  let candidate = `${prefix}-VIP`;
  let suffix = 2;
  while (
    state.clubMembers.some(
      (m) => m.referralCode.toUpperCase() === candidate.toUpperCase(),
    )
  ) {
    candidate = `${prefix}-${suffix}`;
    suffix += 1;
  }
  return candidate;
}

export function upsertClubMemberFromUi(input: {
  id?: string;
  name: string;
  phone: string;
  email?: string;
  tierId: string;
  referralCode?: string;
  billingCycle?: "mensual" | "anual";
  status?: ClubMemberStatus;
  referredByCode?: string | null;
  notes?: string;
}): ClubMember {
  const state = getNahueState();
  const previousSnapshot = createSnapshot(state);
  const existingIdx = input.id
    ? state.clubMembers.findIndex((m) => m.id === input.id)
    : state.clubMembers.findIndex((m) => phonesMatch(m.phone, input.phone));

  const cleanCode =
    input.referralCode?.trim().toUpperCase().replace(/\s+/g, "-") ||
    (existingIdx >= 0
      ? state.clubMembers[existingIdx]!.referralCode
      : generateReferralCode(input.name, state));

  const existing = existingIdx >= 0 ? state.clubMembers[existingIdx]! : null;
  const validTier =
    state.membershipTiers.find((t) => t.id === input.tierId) ??
    state.membershipTiers[0];

  const member: ClubMember = {
    id: existing?.id ?? `mem-${Date.now()}-${Math.random().toString(16).slice(2, 5)}`,
    name: input.name.trim(),
    phone: input.phone.trim(),
    email: (input.email ?? existing?.email ?? "").trim(),
    tierId: validTier?.id ?? input.tierId,
    referralCode: cleanCode,
    billingCycle: input.billingCycle ?? existing?.billingCycle ?? "mensual",
    status: input.status ?? existing?.status ?? "activo",
    referredByCode:
      input.referredByCode !== undefined
        ? input.referredByCode?.trim().toUpperCase() || null
        : existing?.referredByCode ?? null,
    affiliateCreditsArs: existing?.affiliateCreditsArs ?? 0,
    totalOrdersReferred: existing?.totalOrdersReferred ?? 0,
    totalSalesReferredArs: existing?.totalSalesReferredArs ?? 0,
    joinedAt: existing?.joinedAt ?? new Date().toISOString(),
    notes: (input.notes ?? existing?.notes ?? "").trim(),
  };

  if (existingIdx >= 0) {
    state.clubMembers[existingIdx] = member;
  } else {
    state.clubMembers.unshift(member);
  }

  recordHistoryEntry(state, {
    previousSnapshot,
    actorPhone: "web-admin",
    actorName: "Panel Web",
    channel: "web",
    inputType: "ui",
    rawCommand: `upsert_member:${member.referralCode}`,
    summary: `Socio Club Andino "${member.name}" (${member.referralCode}) guardado como ${member.status}`,
  });
  persistState(state);
  return member;
}

export function toggleClubMemberStatusFromUi(
  id: string,
  nextStatus?: ClubMemberStatus,
): ClubMember | null {
  const state = getNahueState();
  const member = state.clubMembers.find((m) => m.id === id);
  if (!member) return null;
  const previousSnapshot = createSnapshot(state);
  member.status =
    nextStatus ?? (member.status === "activo" ? "pausado" : "activo");
  recordHistoryEntry(state, {
    previousSnapshot,
    actorPhone: "web-admin",
    actorName: "Panel Web",
    channel: "web",
    inputType: "ui",
    rawCommand: `toggle_member:${id}`,
    summary: `Socio "${member.name}" (${member.referralCode}) marcado como ${member.status}`,
  });
  persistState(state);
  return member;
}

export function deleteClubMemberFromUi(id: string): boolean {
  const state = getNahueState();
  const target = state.clubMembers.find((m) => m.id === id);
  if (!target) return false;
  const previousSnapshot = createSnapshot(state);
  state.clubMembers = state.clubMembers.filter((m) => m.id !== id);
  recordHistoryEntry(state, {
    previousSnapshot,
    actorPhone: "web-admin",
    actorName: "Panel Web",
    channel: "web",
    inputType: "ui",
    rawCommand: `delete_member:${id}`,
    summary: `Socio "${target.name}" (${target.referralCode}) eliminado`,
  });
  persistState(state);
  return true;
}

export function settleMemberCreditsFromUi(id: string): {
  ok: boolean;
  settledAmount: number;
  member: ClubMember | null;
} {
  const state = getNahueState();
  const member = state.clubMembers.find((m) => m.id === id);
  if (!member) {
    return { ok: false, settledAmount: 0, member: null };
  }
  const amount = Math.max(0, Math.round(member.affiliateCreditsArs || 0));
  if (amount <= 0) {
    return { ok: true, settledAmount: 0, member };
  }
  const previousSnapshot = createSnapshot(state);
  member.affiliateCreditsArs = 0;
  recordHistoryEntry(state, {
    previousSnapshot,
    actorPhone: "web-admin",
    actorName: "Panel Web",
    channel: "web",
    inputType: "ui",
    rawCommand: `settle_credits:${member.referralCode}:${amount}`,
    summary: `Comisión de afiliado liquidada a "${member.name}" (${member.referralCode}): $${amount.toLocaleString("es-AR")}`,
  });
  persistState(state);
  return { ok: true, settledAmount: amount, member };
}

export function findClubMemberByPhoneOrCode(params: {
  phone?: string | null;
  code?: string | null;
}): { member: ClubMember; tier: MembershipTier } | null {
  const state = getNahueState();
  if (!state.settings.clubEnabled) return null;
  const member = matchActiveMember({
    clubMembers: state.clubMembers,
    customerPhone: params.phone,
    promoCode: params.code,
  });
  if (!member) return null;
  const tier = state.membershipTiers.find(
    (t) => t.id === member.tierId && t.active,
  );
  if (!tier) return null;
  return { member, tier };
}

function buildNextOrderNumber(state: NahueState): string {
  const maxNum = state.orders.reduce((max, order) => {
    const m = order.orderNumber.match(/AND-(\d+)/i);
    const n = m ? Number(m[1]) : 0;
    return Number.isFinite(n) && n > max ? n : max;
  }, 0);
  return `AND-${String(maxNum + 1).padStart(4, "0")}`;
}

export function getStoreOrderByIdOrNumber(
  idOrNumber: string,
): StoreOrder | null {
  const state = getNahueState();
  const clean = idOrNumber.trim().toLowerCase();
  return (
    state.orders.find(
      (o) =>
        o.id.toLowerCase() === clean ||
        o.orderNumber.toLowerCase() === clean,
    ) ?? null
  );
}

export function createStoreOrder(input: {
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  shippingAddress?: string;
  notes?: string;
  items: CartSelectionInput[];
  promoCode?: string | null;
  paymentMethod: "mercadopago" | "transferencia";
  purchaseMode?: StorePurchaseMode;
  paymentProvider?: StoreOrder["paymentProvider"];
  mpPreferenceId?: string | null;
  mpInitPoint?: string | null;
}): { ok: boolean; error?: string; order?: StoreOrder } {
  const state = getNahueState();
  const quote = calculateStoreQuote({
    items: input.items,
    catalog: state.catalog,
    settings: state.settings,
    membershipTiers: state.membershipTiers,
    clubMembers: state.clubMembers,
    promoCode: input.promoCode,
    customerPhone: input.customerPhone,
    paymentMethod: input.paymentMethod,
    purchaseMode: input.purchaseMode,
  });

  if (quote.errors.length > 0 || quote.validItems.length === 0) {
    return {
      ok: false,
      error: quote.errors[0] || "Seleccioná al menos un producto con stock.",
    };
  }

  const nowIso = new Date().toISOString();
  const order: StoreOrder = {
    id: `ord-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
    orderNumber: buildNextOrderNumber(state),
    purchaseMode: quote.purchaseMode,
    createdAt: nowIso,
    updatedAt: nowIso,
    customerName: input.customerName.trim(),
    customerPhone: input.customerPhone.trim(),
    customerEmail: (input.customerEmail ?? "").trim(),
    shippingAddress: (input.shippingAddress ?? "").trim(),
    notes: (input.notes ?? "").trim(),
    items: quote.validItems,
    paymentMethod: input.paymentMethod,
    paymentProvider:
      input.paymentProvider ??
      (input.paymentMethod === "transferencia"
        ? "transferencia_directa"
        : "mercadopago_simulator"),
    mpPreferenceId: input.mpPreferenceId ?? null,
    mpPaymentId: null,
    mpInitPoint: input.mpInitPoint ?? null,
    subtotalArs: quote.subtotalArs,
    wholesaleSavingsArs: quote.wholesaleSavingsArs,
    memberDiscountArs: quote.memberDiscountArs,
    transferDiscountArs: quote.transferDiscountArs,
    shippingArs: quote.shippingArs,
    totalArs: quote.totalArs,
    appliedCode: quote.appliedCode,
    memberId: quote.matchedMember?.id ?? null,
    affiliateMemberId:
      quote.affiliateCommissionArs > 0 ? quote.matchedMember?.id ?? null : null,
    affiliateCommissionArs: quote.affiliateCommissionArs,
    status: "pendiente",
    stockDeducted: false,
  };

  state.orders.unshift(order);
  state.orders = state.orders.slice(0, 120);

  recordCustomerInteraction({
    phone: order.customerPhone,
    name: order.customerName,
    channel: "web",
    userMessage: `Pedido ${order.orderNumber} (${order.items.map((i) => `${i.quantity}x ${i.name}`).join(", ")})`,
    replyPreview: `Checkout iniciado por $${order.totalArs.toLocaleString("es-AR")} (${order.paymentMethod})`,
    intent: "compra",
    interest: order.items[0]?.name ?? null,
  });

  persistState(state);
  return { ok: true, order };
}

export function markStoreOrderPaid(params: {
  orderIdOrNumber: string;
  mpPaymentId?: string | null;
}): { ok: boolean; order?: StoreOrder; alreadyPaid?: boolean; error?: string } {
  const state = getNahueState();
  const order = getStoreOrderByIdOrNumber(params.orderIdOrNumber);
  if (!order) {
    return { ok: false, error: "Pedido no encontrado." };
  }

  if (order.status === "pagado" && order.stockDeducted) {
    return { ok: true, order, alreadyPaid: true };
  }

  const previousSnapshot = createSnapshot(state);

  // Descuenta stock del catálogo en vivo si aún no fue descontado
  if (!order.stockDeducted) {
    for (const line of order.items) {
      const product = state.catalog.find((c) => c.id === line.catalogId);
      if (!product) continue;
      const currentQty =
        typeof product.stockQuantity === "number"
          ? product.stockQuantity
          : product.available
            ? Math.max(1, line.quantity)
            : 0;
      const nextQty = Math.max(0, currentQty - line.quantity);
      product.stockQuantity = nextQty;
      if (nextQty <= 0) {
        product.available = false;
      }
    }
    order.stockDeducted = true;
  }

  // Acredita comisión al afiliado del Club Andino si aplicó código
  if (order.affiliateMemberId && order.affiliateCommissionArs > 0) {
    const affiliate = state.clubMembers.find(
      (m) => m.id === order.affiliateMemberId,
    );
    if (affiliate) {
      affiliate.affiliateCreditsArs += order.affiliateCommissionArs;
      affiliate.totalOrdersReferred += 1;
      affiliate.totalSalesReferredArs += order.totalArs;
    }
  }

  // Actualiza etapa del cliente en CRM a cerrado
  const crmCustomer = findCustomerProfileByPhone(order.customerPhone);
  if (crmCustomer) {
    crmCustomer.purchaseStage = "cerrado";
  }

  order.status = "pagado";
  if (params.mpPaymentId) {
    order.mpPaymentId = params.mpPaymentId;
  }
  order.updatedAt = new Date().toISOString();

  recordHistoryEntry(state, {
    previousSnapshot,
    actorPhone: order.customerPhone,
    actorName: order.customerName,
    channel: "web",
    inputType: "ui",
    rawCommand: `order_paid:${order.orderNumber}`,
    summary: `Pedido ${order.orderNumber} pagado ($${order.totalArs.toLocaleString("es-AR")}) • Stock actualizado`,
  });

  appendActivityLog({
    channel: "web",
    role: "customer",
    fromPhone: order.customerPhone,
    userMessage: `Compra ${order.orderNumber} ($${order.totalArs.toLocaleString("es-AR")})`,
    replyPreview: `Pago confirmado (${order.paymentProvider}) • Stock descontado`,
    source: "admin_mode",
    needsHuman: false,
  });

  persistState(state);
  return { ok: true, order, alreadyPaid: false };
}

export function updateStoreOrderStatusFromUi(
  orderId: string,
  nextStatus: StoreOrderStatus,
): StoreOrder | null {
  if (nextStatus === "pagado") {
    const res = markStoreOrderPaid({ orderIdOrNumber: orderId });
    return res.order ?? null;
  }
  const state = getNahueState();
  const order = state.orders.find((o) => o.id === orderId);
  if (!order) return null;
  order.status = nextStatus;
  order.updatedAt = new Date().toISOString();
  persistState(state);
  return order;
}

// ---------------------------------------------------------------------------
// Conexión Mercado Pago OAuth (autorización con 1 clic para el dueño)
// ---------------------------------------------------------------------------

export function getMercadoPagoAppCredentials(): {
  clientId: string;
  clientSecret: string;
  configured: boolean;
  fromEnv: boolean;
} {
  const envClientId = process.env.MERCADOPAGO_CLIENT_ID?.trim() || "";
  const envClientSecret = process.env.MERCADOPAGO_CLIENT_SECRET?.trim() || "";
  if (envClientId && envClientSecret) {
    return {
      clientId: envClientId,
      clientSecret: envClientSecret,
      configured: true,
      fromEnv: true,
    };
  }
  const state = getNahueState();
  const clientId = state.mercadoPagoOAuthApp?.clientId?.trim() || "";
  const clientSecret = state.mercadoPagoOAuthApp?.clientSecret?.trim() || "";
  return {
    clientId,
    clientSecret,
    configured: Boolean(clientId && clientSecret),
    fromEnv: false,
  };
}

export function setMercadoPagoOAuthAppCredentials(params: {
  clientId: string;
  clientSecret: string;
}): void {
  const cleanId = params.clientId.trim();
  const cleanSecret = params.clientSecret.trim();
  if (!cleanId || !cleanSecret) {
    throw new Error("Ingresá Client ID (APP_ID) y Client Secret válidos de Mercado Pago.");
  }
  const state = getNahueState();
  state.mercadoPagoOAuthApp = { clientId: cleanId, clientSecret: cleanSecret };
  persistState(state);
}

export function createMercadoPagoOAuthPendingState(params: {
  redirectUri: string;
}): MercadoPagoOAuthPending {
  const state = getNahueState();
  const token = `mp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
  const pending: MercadoPagoOAuthPending = {
    state: token,
    createdAt: new Date().toISOString(),
    redirectUri: params.redirectUri.trim(),
  };
  state.mercadoPagoOAuthPending = pending;
  persistState(state);
  return pending;
}

export function consumeMercadoPagoOAuthState(
  stateToken: string,
): { valid: boolean; redirectUri: string | null } {
  const state = getNahueState();
  const pending = state.mercadoPagoOAuthPending;
  if (!pending || !stateToken.trim() || pending.state !== stateToken.trim()) {
    return { valid: false, redirectUri: null };
  }
  const ageMs = Date.now() - Date.parse(pending.createdAt);
  state.mercadoPagoOAuthPending = null;
  persistState(state);
  if (!Number.isFinite(ageMs) || ageMs > 2 * 60 * 60 * 1000) {
    return { valid: false, redirectUri: null };
  }
  return { valid: true, redirectUri: pending.redirectUri };
}

export function saveMercadoPagoOAuthConnection(
  conn: MercadoPagoOAuthConnection,
): void {
  const state = getNahueState();
  state.mercadoPagoOAuth = conn;
  appendActivityLog({
    channel: "web",
    role: "admin",
    fromPhone: conn.connectedLabel || conn.mpUserId || "Mercado Pago OAuth",
    userMessage: "Autorización Mercado Pago OAuth completada",
    replyPreview: `Cobros en vivo conectados (${conn.connectedLabel || conn.mpUserId || "cuenta vinculada"})`,
    source: "admin_mode",
    needsHuman: false,
  });
  persistState(state);
}

export function disconnectMercadoPagoOAuth(): void {
  const state = getNahueState();
  state.mercadoPagoOAuth = null;
  state.mercadoPagoOAuthPending = null;
  appendActivityLog({
    channel: "web",
    role: "admin",
    fromPhone: state.settings.adminName,
    userMessage: "Desconexión Mercado Pago OAuth",
    replyPreview: "Se desconectó la cuenta OAuth de Mercado Pago",
    source: "admin_mode",
    needsHuman: false,
  });
  persistState(state);
}

export function getStoredMercadoPagoAccessTokenRaw(): string | null {
  const state = getNahueState();
  const oauthToken = state.mercadoPagoOAuth?.accessToken?.trim();
  if (oauthToken) return oauthToken;
  return process.env.MERCADOPAGO_ACCESS_TOKEN?.trim() || null;
}

export function getMercadoPagoConnectionSummary(): MercadoPagoConnectionSummary {
  const state = getNahueState();
  if (state.mercadoPagoOAuth?.accessToken?.trim()) {
    return {
      configured: true,
      source: "oauth",
      mpUserId: state.mercadoPagoOAuth.mpUserId,
      liveMode: state.mercadoPagoOAuth.liveMode,
      connectedAt: state.mercadoPagoOAuth.connectedAt,
      connectedLabel: state.mercadoPagoOAuth.connectedLabel,
      expiresAt: state.mercadoPagoOAuth.expiresAt,
    };
  }
  const envToken = process.env.MERCADOPAGO_ACCESS_TOKEN?.trim();
  if (envToken) {
    return {
      configured: true,
      source: "env",
      mpUserId: null,
      liveMode: !envToken.startsWith("TEST-"),
      connectedAt: null,
      connectedLabel: "Variable de entorno (MERCADOPAGO_ACCESS_TOKEN)",
      expiresAt: null,
    };
  }
  return {
    configured: false,
    source: "none",
    mpUserId: null,
    liveMode: false,
    connectedAt: null,
    connectedLabel: null,
    expiresAt: null,
  };
}
