import { NextResponse, type NextRequest } from "next/server";
import {
  findClubMemberByPhoneOrCode,
  getMercadoPagoConnectionSummary,
  syncNahueStateFromCloud,
} from "@/modules/ai/store";

export async function GET(request: NextRequest) {
  const state = await syncNahueStateFromCloud({ maxAgeMs: 2500 });
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const phone = searchParams.get("phone");

  const matched =
    code || phone ? findClubMemberByPhoneOrCode({ code, phone }) : null;

  return NextResponse.json({
    store: {
      enabled: state.settings.storeEnabled,
      businessName: state.settings.businessName,
      headline: state.settings.storeHeadline,
      wholesaleEnabled: state.settings.wholesaleEnabled,
      wholesaleMinUnits: state.settings.wholesaleMinUnits,
      wholesaleDiscountPercent: state.settings.wholesaleDiscountPercent,
      wholesaleHeadline: state.settings.wholesaleHeadline,
      businessHours: state.settings.businessHours,
      escalationContact: state.settings.escalationContact,
      transferDiscountPercent: state.settings.transferDiscountPercent,
      transferAlias: state.settings.transferAlias,
      transferHolder: state.settings.transferHolder,
      shippingFlatFee: state.settings.shippingFlatFee,
      freeShippingThreshold: state.settings.freeShippingThreshold,
      clubEnabled: state.settings.clubEnabled,
      clubDropTitle: state.settings.clubDropTitle,
      clubEarlyAccessHours: state.settings.clubEarlyAccessHours,
      mercadoPagoConfigured: getMercadoPagoConnectionSummary().configured,
    },
    catalog: state.catalog,
    membershipTiers: state.membershipTiers.filter((t) => t.active),
    matchedClub: matched
      ? {
          memberName: matched.member.name,
          referralCode: matched.member.referralCode,
          tierName: matched.tier.name,
          badge: matched.tier.badge,
          discountPercent: matched.tier.discountPercent,
          freeShipping: matched.tier.freeShipping,
        }
      : null,
  });
}
