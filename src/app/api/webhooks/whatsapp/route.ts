import { NextResponse, type NextRequest } from "next/server";
import { generateNahueReply } from "@/modules/ai/responder";
import { appendActivityLog, getNahueState } from "@/modules/ai/store";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  const expectedToken =
    process.env.WHATSAPP_VERIFY_TOKEN?.trim() || "nahue-verify-token";

  if (mode === "subscribe" && token === expectedToken && challenge) {
    return new NextResponse(challenge, { status: 200 });
  }

  return NextResponse.json(
    { error: "Verificación de webhook WhatsApp inválida." },
    { status: 403 },
  );
}

export async function POST(request: NextRequest) {
  let payload: {
    entry?: Array<{
      changes?: Array<{
        value?: {
          contacts?: Array<{ profile?: { name?: string } }>;
          messages?: Array<{
            from?: string;
            type?: string;
            text?: { body?: string };
          }>;
        };
      }>;
    }>;
  };

  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }

  const change = payload.entry?.[0]?.changes?.[0]?.value;
  const incoming = change?.messages?.[0];
  const textBody = incoming?.text?.body?.trim();

  if (!incoming || !textBody) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  const customerName = change?.contacts?.[0]?.profile?.name ?? null;
  const state = getNahueState();
  const result = await generateNahueReply({
    messages: [{ role: "user", content: textBody }],
    settings: state.settings,
    faqs: state.faqs,
    customerName,
  });

  appendActivityLog({
    channel: "whatsapp",
    userMessage: textBody.slice(0, 120),
    replyPreview: result.reply.slice(0, 140),
    source: result.source,
    needsHuman: result.needsHuman,
  });

  const waToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const waPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();

  if (waToken && waPhoneId && incoming.from) {
    await fetch(`https://graph.facebook.com/v21.0/${waPhoneId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${waToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: incoming.from,
        text: { body: result.reply.replace(/\*\*/g, "") },
      }),
    }).catch((err) => {
      console.error("[WhatsApp Reply Error]", err);
    });
  }

  return NextResponse.json({
    ok: true,
    replied: Boolean(waToken && waPhoneId),
    preview: result.reply,
    source: result.source,
  });
}
