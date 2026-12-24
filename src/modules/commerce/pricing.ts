import type {
  CatalogItem,
  ClubMember,
  MembershipTier,
  NahueSettings,
} from "@/modules/ai/store";

export type StorePurchaseMode = "minorista" | "mayorista";

export interface CartSelectionInput {
  catalogId: string;
  quantity: number;
  variant?: string;
}

export interface QuotedOrderItem {
  catalogId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  retailUnitPrice: number;
  lineTotal: number;
  variant?: string;
}

export interface StoreQuoteResult {
  purchaseMode: StorePurchaseMode;
  totalUnits: number;
  wholesaleMinUnits: number;
  missingWholesaleUnits: number;
  validItems: QuotedOrderItem[];
  errors: string[];
  subtotalArs: number;
  retailSubtotalArs: number;
  wholesaleSavingsArs: number;
  memberDiscountPercent: number;
  memberDiscountArs: number;
  transferDiscountPercent: number;
  transferDiscountArs: number;
  shippingArs: number;
  freeShippingReason: string | null;
  totalArs: number;
  appliedCode: string | null;
  matchedMember: ClubMember | null;
  appliedTier: MembershipTier | null;
  affiliateCommissionPercent: number;
  affiliateCommissionArs: number;
}

function normalizePhone(phone: string | undefined | null): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export function getWholesaleUnitPrice(
  product: CatalogItem,
  settings: NahueSettings,
): number {
  if (
    typeof product.wholesalePrice === "number" &&
    Number.isFinite(product.wholesalePrice) &&
    product.wholesalePrice > 0
  ) {
    return Math.round(product.wholesalePrice);
  }
  const disc = Math.max(0, Math.min(70, settings.wholesaleDiscountPercent || 0));
  return Math.max(1, Math.round(product.price * (1 - disc / 100)));
}

export function matchActiveMember(params: {
  clubMembers: ClubMember[];
  promoCode?: string | null;
  customerPhone?: string | null;
}): ClubMember | null {
  const cleanCode = (params.promoCode ?? "").trim().toUpperCase();
  if (cleanCode) {
    const byCode = params.clubMembers.find(
      (m) =>
        m.status === "activo" &&
        m.referralCode.trim().toUpperCase() === cleanCode,
    );
    if (byCode) return byCode;
  }

  const targetPhone = normalizePhone(params.customerPhone);
  if (targetPhone) {
    const byPhone = params.clubMembers.find(
      (m) =>
        m.status === "activo" && normalizePhone(m.phone) === targetPhone,
    );
    if (byPhone) return byPhone;
  }

  return null;
}

/**
 * Calcula cotización Minorista (precio unitario + Club Andino) o Mayorista
 * (precio mayorista por volumen + validación de mínimo de unidades).
 */
export function calculateStoreQuote(params: {
  items: CartSelectionInput[];
  catalog: CatalogItem[];
  settings: NahueSettings;
  membershipTiers: MembershipTier[];
  clubMembers: ClubMember[];
  promoCode?: string | null;
  customerPhone?: string | null;
  paymentMethod: "mercadopago" | "transferencia";
  purchaseMode?: StorePurchaseMode;
}): StoreQuoteResult {
  const purchaseMode: StorePurchaseMode =
    params.purchaseMode === "mayorista" ? "mayorista" : "minorista";
  const wholesaleMinUnits = Math.max(
    1,
    Math.round(params.settings.wholesaleMinUnits || 5),
  );

  const validItems: QuotedOrderItem[] = [];
  const errors: string[] = [];

  for (const row of params.items) {
    const qty = Math.max(0, Math.round(Number(row.quantity) || 0));
    if (qty <= 0) continue;

    const product = params.catalog.find((c) => c.id === row.catalogId);
    if (!product) {
      errors.push(`Producto no encontrado (${row.catalogId}).`);
      continue;
    }

    const stockAvailable =
      typeof product.stockQuantity === "number"
        ? product.stockQuantity
        : product.available
          ? 99
          : 0;

    if (!product.available || stockAvailable <= 0) {
      errors.push(`"${product.name}" figura sin stock en este momento.`);
      continue;
    }

    if (qty > stockAvailable) {
      errors.push(
        `Solo quedan ${stockAvailable} u. disponibles de "${product.name}".`,
      );
      continue;
    }

    const unitPrice =
      purchaseMode === "mayorista"
        ? getWholesaleUnitPrice(product, params.settings)
        : product.price;

    validItems.push({
      catalogId: product.id,
      name: product.name,
      quantity: qty,
      unitPrice,
      retailUnitPrice: product.price,
      lineTotal: Math.round(unitPrice * qty),
      variant: row.variant?.trim() || undefined,
    });
  }

  const totalUnits = validItems.reduce((sum, item) => sum + item.quantity, 0);
  const missingWholesaleUnits =
    purchaseMode === "mayorista"
      ? Math.max(0, wholesaleMinUnits - totalUnits)
      : 0;

  if (
    purchaseMode === "mayorista" &&
    validItems.length > 0 &&
    missingWholesaleUnits > 0
  ) {
    errors.push(
      `La compra al por mayor requiere un mínimo de ${wholesaleMinUnits} unidades (te faltan ${missingWholesaleUnits} u.).`,
    );
  }

  const subtotalArs = validItems.reduce((sum, item) => sum + item.lineTotal, 0);
  const retailSubtotalArs = validItems.reduce(
    (sum, item) => sum + Math.round(item.retailUnitPrice * item.quantity),
    0,
  );
  const wholesaleSavingsArs =
    purchaseMode === "mayorista"
      ? Math.max(0, retailSubtotalArs - subtotalArs)
      : 0;

  // En minorista aplica Club Andino; en mayorista ya rige tarifa mayorista especial
  const matchedMember =
    purchaseMode === "minorista" && params.settings.clubEnabled
      ? matchActiveMember({
          clubMembers: params.clubMembers,
          promoCode: params.promoCode,
          customerPhone: params.customerPhone,
        })
      : null;

  const appliedTier = matchedMember
    ? params.membershipTiers.find(
        (t) => t.id === matchedMember.tierId && t.active,
      ) ?? null
    : null;

  const memberDiscountPercent = appliedTier
    ? Math.max(0, Math.min(80, appliedTier.discountPercent))
    : 0;
  const memberDiscountArs = Math.round(
    subtotalArs * (memberDiscountPercent / 100),
  );
  const afterMember = Math.max(0, subtotalArs - memberDiscountArs);

  const transferDiscountPercent =
    params.paymentMethod === "transferencia"
      ? Math.max(0, Math.min(50, params.settings.transferDiscountPercent))
      : 0;
  const transferDiscountArs = Math.round(
    afterMember * (transferDiscountPercent / 100),
  );
  const afterDiscounts = Math.max(0, afterMember - transferDiscountArs);

  let shippingArs =
    validItems.length > 0 ? Math.max(0, params.settings.shippingFlatFee) : 0;
  let freeShippingReason: string | null = null;

  if (validItems.length > 0) {
    if (appliedTier?.freeShipping) {
      shippingArs = 0;
      freeShippingReason = `Envío bonificado (${appliedTier.name})`;
    } else if (
      params.settings.freeShippingThreshold > 0 &&
      afterDiscounts >= params.settings.freeShippingThreshold
    ) {
      shippingArs = 0;
      freeShippingReason = `Envío gratis superando $${params.settings.freeShippingThreshold.toLocaleString("es-AR")}`;
    }
  }

  const totalArs = afterDiscounts + shippingArs;

  const cleanPromo = (params.promoCode ?? "").trim().toUpperCase();
  const isAffiliateCodeUsed =
    purchaseMode === "minorista" &&
    Boolean(cleanPromo) &&
    Boolean(matchedMember) &&
    matchedMember?.referralCode.trim().toUpperCase() === cleanPromo;

  const affiliateCommissionPercent =
    isAffiliateCodeUsed && appliedTier
      ? Math.max(0, Math.min(50, appliedTier.affiliateCommissionPercent))
      : 0;
  const affiliateCommissionArs = Math.round(
    afterDiscounts * (affiliateCommissionPercent / 100),
  );

  return {
    purchaseMode,
    totalUnits,
    wholesaleMinUnits,
    missingWholesaleUnits,
    validItems,
    errors,
    subtotalArs,
    retailSubtotalArs,
    wholesaleSavingsArs,
    memberDiscountPercent,
    memberDiscountArs,
    transferDiscountPercent,
    transferDiscountArs,
    shippingArs,
    freeShippingReason,
    totalArs,
    appliedCode: matchedMember ? matchedMember.referralCode : null,
    matchedMember,
    appliedTier,
    affiliateCommissionPercent,
    affiliateCommissionArs,
  };
}
