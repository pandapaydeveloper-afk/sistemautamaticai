import { NextResponse, type NextRequest } from "next/server";
import {
  addFaqItem,
  deleteFaqItem,
  getNahueState,
  toggleFaqItem,
  updateNahueSettings,
  type NahueSettings,
} from "@/modules/ai/store";

export async function GET() {
  const state = getNahueState();
  return NextResponse.json({
    settings: state.settings,
    faqs: state.faqs,
    logs: state.logs,
  });
}

export async function POST(request: NextRequest) {
  let body: {
    action?: "update_settings" | "add_faq" | "toggle_faq" | "delete_faq";
    settings?: Partial<NahueSettings>;
    faq?: { question?: string; answer?: string; keywords?: string[] };
    faqId?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }

  if (body.action === "update_settings" && body.settings) {
    const updated = updateNahueSettings(body.settings);
    return NextResponse.json({ settings: updated });
  }

  if (body.action === "add_faq" && body.faq) {
    const question = (body.faq.question ?? "").trim();
    const answer = (body.faq.answer ?? "").trim();
    if (question.length < 3 || answer.length < 3) {
      return NextResponse.json(
        { error: "Pregunta y respuesta deben tener al menos 3 caracteres." },
        { status: 400 },
      );
    }
    const created = addFaqItem({
      question,
      answer,
      keywords: Array.isArray(body.faq.keywords) ? body.faq.keywords : [],
    });
    return NextResponse.json({ faq: created }, { status: 201 });
  }

  if (body.action === "toggle_faq" && body.faqId) {
    const updated = toggleFaqItem(body.faqId);
    if (!updated) {
      return NextResponse.json({ error: "FAQ no encontrada." }, { status: 404 });
    }
    return NextResponse.json({ faq: updated });
  }

  if (body.action === "delete_faq" && body.faqId) {
    const removed = deleteFaqItem(body.faqId);
    return NextResponse.json({ ok: removed });
  }

  return NextResponse.json({ error: "Acción inválida." }, { status: 400 });
}
