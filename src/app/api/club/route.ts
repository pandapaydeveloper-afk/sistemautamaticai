import { NextResponse, type NextRequest } from "next/server";
import {
  findClubMemberByPhoneOrCode,
  flushNahueStateToCloud,
  syncNahueStateFromCloud,
  upsertClubMemberFromUi,
} from "@/modules/ai/store";

export async function GET(request: NextRequest) {
  const state = await syncNahueStateFromCloud({ maxAgeMs: 2500 });
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const phone = searchParams.get("phone");

  const match =
    code || phone ? findClubMemberByPhoneOrCode({ code, phone }) : null;

  return NextResponse.json({
    clubEnabled: state.settings.clubEnabled,
    clubDropTitle: state.settings.clubDropTitle,
    tiers: state.membershipTiers.filter((t) => t.active),
    match: match
      ? {
          id: match.member.id,
          name: match.member.name,
          referralCode: match.member.referralCode,
          tierName: match.tier.name,
          badge: match.tier.badge,
          discountPercent: match.tier.discountPercent,
          affiliateCommissionPercent: match.tier.affiliateCommissionPercent,
          freeShipping: match.tier.freeShipping,
          earlyAccessHours: match.tier.earlyAccessHours,
          affiliateCreditsArs: match.member.affiliateCreditsArs,
          totalOrdersReferred: match.member.totalOrdersReferred,
          totalSalesReferredArs: match.member.totalSalesReferredArs,
        }
      : null,
  });
}

export async function POST(request: NextRequest) {
  let body: {
    name?: string;
    phone?: string;
    email?: string;
    tierId?: string;
    billingCycle?: "mensual" | "anual";
    referredByCode?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }

  const name = String(body.name ?? "").trim();
  const phone = String(body.phone ?? "").trim();
  if (name.length < 2 || phone.replace(/\D/g, "").length < 6) {
    return NextResponse.json(
      { error: "Ingresá tu nombre y WhatsApp válido." },
      { status: 400 },
    );
  }

  const state = await syncNahueStateFromCloud({ maxAgeMs: 2500 });
  if (!state.settings.clubEnabled) {
    return NextResponse.json(
      { error: "Las altas de Club Andino están pausadas temporalmente." },
      { status: 403 },
    );
  }

  const tierId =
    body.tierId && state.membershipTiers.some((t) => t.id === body.tierId)
      ? body.tierId
      : state.membershipTiers[0]?.id ?? "tier-socio-clasico";

  const member = upsertClubMemberFromUi({
    name,
    phone,
    email: body.email,
    tierId,
    billingCycle: body.billingCycle === "anual" ? "anual" : "mensual",
    status: "pendiente",
    referredByCode: body.referredByCode || null,
    notes: "Solicitud enviada desde Tienda / Club Andino.",
  });

  await flushNahueStateToCloud();

  return NextResponse.json(
    {
      ok: true,
      member: {
        id: member.id,
        name: member.name,
        referralCode: member.referralCode,
        status: member.status,
      },
    },
    { status: 201 },
  );
}
