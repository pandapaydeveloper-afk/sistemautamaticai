import { NextResponse, type NextRequest } from "next/server";
import {
  getConfiguredProviders,
  testOpenAiConnection,
} from "@/modules/ai/llm";
import {
  getStorageMode,
  syncNahueStateFromCloud,
} from "@/modules/ai/store";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const state = await syncNahueStateFromCloud({ maxAgeMs: 2500 });
  const providers = getConfiguredProviders();
  const openAiCheck =
    searchParams.get("checkOpenAi") === "1"
      ? await testOpenAiConnection()
      : undefined;

  const remainingUsd = Math.max(
    0,
    Number((state.billing.budgetUsd - state.billing.spentUsd).toFixed(4)),
  );

  return NextResponse.json({
    ok: true,
    project: "Andino — Asistente con IA",
    botEnabled: state.settings.botEnabled,
    storageMode: getStorageMode(),
    aiProvider: state.settings.aiProvider,
    geminiConfigured: providers.gemini,
    openaiConfigured: providers.openai,
    whatsappConfigured: Boolean(
      process.env.WHATSAPP_ACCESS_TOKEN?.trim() &&
        process.env.WHATSAPP_PHONE_NUMBER_ID?.trim(),
    ),
    evolutionConfigured: Boolean(
      process.env.EVOLUTION_API_URL?.trim() &&
        process.env.EVOLUTION_API_KEY?.trim() &&
        process.env.EVOLUTION_INSTANCE?.trim(),
    ),
    billing: {
      ...state.billing,
      remainingUsd,
    },
    activeFaqs: state.faqs.filter((f) => f.active).length,
    activeCatalogItems: state.catalog.filter((c) => c.available).length,
    historyCount: state.history.length,
    ...(openAiCheck ? { openAiCheck } : {}),
  });
}
