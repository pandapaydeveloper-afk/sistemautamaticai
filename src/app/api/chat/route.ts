import { NextResponse, type NextRequest } from "next/server";
import { generateNahueReply, type ChatTurn } from "@/modules/ai/responder";
import {
  appendActivityLog,
  findClubMemberByPhoneOrCode,
  findCustomerProfileByPhone,
  flushNahueStateToCloud,
  recordCustomerInteraction,
  syncNahueStateFromCloud,
} from "@/modules/ai/store";

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  let body: {
    customerName?: string;
    customerPhone?: string;
    messages?: ChatTurn[];
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }

  const rawMessages = Array.isArray(body.messages) ? body.messages : [];
  const messages: ChatTurn[] = rawMessages.filter(
    (m): m is ChatTurn =>
      Boolean(m) &&
      (m.role === "user" || m.role === "assistant") &&
      typeof m.content === "string" &&
      m.content.trim().length > 0,
  );

  if (!messages.some((m) => m.role === "user")) {
    return NextResponse.json(
      { error: "Enviá al menos un mensaje de consulta." },
      { status: 400 },
    );
  }

  const state = await syncNahueStateFromCloud();

  if (!state.settings.botEnabled) {
    return NextResponse.json({
      assistantName: state.settings.assistantName,
      botEnabled: false,
      paused: true,
      reply: `⏸️ El asistente automático de **${state.settings.businessName}** está apagado en este momento desde el panel de ${state.settings.adminName}. Prendelo para reanudar las respuestas automáticas.`,
      source: "knowledge_base",
      needsHuman: true,
      matchedFaqId: null,
    });
  }

  const customerKey =
    body.customerPhone?.trim() ||
    (body.customerName?.trim()
      ? `web:${body.customerName.trim().toLowerCase().replace(/\s+/g, "-")}`
      : "web:visitante");
  const existingProfile = findCustomerProfileByPhone(customerKey);
  const initialCustomerName =
    body.customerName?.trim() || existingProfile?.name || null;

  const clubInfo = body.customerPhone
    ? findClubMemberByPhoneOrCode({ phone: body.customerPhone })
    : null;
  const storeOrigin = new URL(request.url).origin.replace(/\/+$/, "");

  const result = await generateNahueReply({
    messages,
    settings: state.settings,
    faqs: state.faqs,
    catalog: state.catalog,
    customerName: initialCustomerName,
    clubInfo,
    membershipTiers: state.membershipTiers,
    storeUrl: `${storeOrigin}/tienda`,
  });

  const lastUser =
    [...messages].reverse().find((m) => m.role === "user")?.content ?? "";

  const resolvedName = result.detectedName || initialCustomerName;
  const crmCustomer = recordCustomerInteraction({
    phone: customerKey,
    name: resolvedName,
    channel: "web",
    userMessage: lastUser,
    replyPreview: result.reply,
    intent: result.intent ?? "general",
    interest: result.interest ?? null,
  });

  appendActivityLog({
    channel: "web",
    role: "customer",
    fromPhone: crmCustomer.name || customerKey,
    userMessage: lastUser.slice(0, 120),
    replyPreview: result.reply.slice(0, 140),
    source: result.source,
    needsHuman: result.needsHuman,
  });
  await flushNahueStateToCloud();

  return NextResponse.json({
    assistantName: state.settings.assistantName,
    customerId: crmCustomer.id,
    customerName: crmCustomer.name,
    ...result,
  });
}
