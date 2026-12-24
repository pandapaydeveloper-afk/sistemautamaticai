import { NextResponse, type NextRequest } from "next/server";
import { generateNahueReply, type ChatTurn } from "@/modules/ai/responder";
import {
  appendActivityLog,
  completeIncomingReplyTurn,
  findClubMemberByPhoneOrCode,
  findCustomerProfileByPhone,
  recordCustomerInteraction,
  releaseIncomingReplyLock,
  syncNahueStateFromCloud,
  tryClaimIncomingReplyTurn,
} from "@/modules/ai/store";

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  let body: {
    customerName?: string;
    customerPhone?: string;
    messageId?: string;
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

  const lastTurn = messages[messages.length - 1];
  if (lastTurn?.role !== "user") {
    return NextResponse.json({
      assistantName: state.settings.assistantName,
      botEnabled: state.settings.botEnabled,
      paused: false,
      blocked: true,
      awaitingCounterpartyReply: true,
      reason: "awaiting_user_reply",
    });
  }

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

  const webTurnId = body.messageId?.trim() || `web:${customerKey}:t${messages.length}`;
  const turnClaim = await tryClaimIncomingReplyTurn({
    phone: customerKey,
    messageId: body.messageId?.trim() ? `web:${body.messageId.trim()}` : null,
    textFingerprint: `${messages.length}:${lastTurn.content}`,
  });
  if (!turnClaim.allowed) {
    return NextResponse.json({
      assistantName: state.settings.assistantName,
      botEnabled: true,
      paused: false,
      blocked: true,
      awaitingCounterpartyReply: true,
      reason: turnClaim.reason ?? "awaiting_counterparty_reply",
    });
  }

  let turnCompleted = false;
  try {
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

    const lastUser = lastTurn.content;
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

    await completeIncomingReplyTurn({
      phone: customerKey,
      lockToken: turnClaim.lockToken,
      sentMessageId: body.messageId?.trim() ? `web-out:${webTurnId}` : null,
    });
    turnCompleted = true;

    return NextResponse.json({
      assistantName: state.settings.assistantName,
      customerId: crmCustomer.id,
      customerName: crmCustomer.name,
      ...result,
    });
  } finally {
    if (!turnCompleted) {
      await releaseIncomingReplyLock({
        phone: customerKey,
        lockToken: turnClaim.lockToken,
        restoreAwaitingState: turnClaim.previousAwaitingState,
      });
    }
  }
}
