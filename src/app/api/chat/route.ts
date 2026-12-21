import { NextResponse, type NextRequest } from "next/server";
import { generateNahueReply, type ChatTurn } from "@/modules/ai/responder";
import { appendActivityLog, getNahueState } from "@/modules/ai/store";

export async function POST(request: NextRequest) {
  let body: {
    customerName?: string;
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

  const state = getNahueState();
  const result = await generateNahueReply({
    messages,
    settings: state.settings,
    faqs: state.faqs,
    customerName: body.customerName ?? null,
  });

  const lastUser =
    [...messages].reverse().find((m) => m.role === "user")?.content ?? "";

  appendActivityLog({
    channel: "web",
    userMessage: lastUser.slice(0, 120),
    replyPreview: result.reply.slice(0, 140),
    source: result.source,
    needsHuman: result.needsHuman,
  });

  return NextResponse.json({
    assistantName: state.settings.assistantName,
    ...result,
  });
}
