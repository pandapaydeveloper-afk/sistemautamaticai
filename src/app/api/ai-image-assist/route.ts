import { NextResponse, type NextRequest } from "next/server";
import { analyzeProductImageWithOpenAi } from "@/modules/ai/llm";
import {
  flushNahueStateToCloud,
  syncNahueStateFromCloud,
} from "@/modules/ai/store";
import { getPanelSession } from "@/modules/auth/panelAuth";

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const session = await getPanelSession();
  if (!session.authenticated) {
    return NextResponse.json(
      { error: "Iniciá sesión en /panel para usar el asistente visual IA." },
      { status: 401 },
    );
  }

  let body: {
    imageDataUrl?: string;
    currentName?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }

  const imageDataUrl = (body.imageDataUrl ?? "").trim();
  if (!imageDataUrl.startsWith("data:image/")) {
    return NextResponse.json(
      { error: "Subí una imagen válida antes de pedir sugerencias a la IA." },
      { status: 400 },
    );
  }

  if (imageDataUrl.length > 1_500_000) {
    return NextResponse.json(
      { error: "La imagen es demasiado grande para analizar." },
      { status: 400 },
    );
  }

  const state = await syncNahueStateFromCloud();
  const suggestion = await analyzeProductImageWithOpenAi({
    imageDataUrl,
    currentName: body.currentName,
    businessName: state.settings.businessName,
  });

  if (suggestion.source === "openai") {
    await flushNahueStateToCloud();
  }

  return NextResponse.json({
    ok: true,
    suggestion,
    billing: state.billing,
  });
}
