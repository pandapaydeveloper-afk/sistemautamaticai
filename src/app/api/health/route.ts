import { NextResponse } from "next/server";
import { getNahueState } from "@/modules/ai/store";

export async function GET() {
  const state = getNahueState();
  return NextResponse.json({
    ok: true,
    project: "Sistema respuesta con IA Nahue",
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    whatsappConfigured: Boolean(
      process.env.WHATSAPP_ACCESS_TOKEN?.trim() &&
        process.env.WHATSAPP_PHONE_NUMBER_ID?.trim(),
    ),
    activeFaqs: state.faqs.filter((f) => f.active).length,
  });
}
