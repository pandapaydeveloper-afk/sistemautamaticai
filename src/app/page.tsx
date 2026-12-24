import { NahueConsole } from "@/components/NahueConsole";
import { getConfiguredProviders } from "@/modules/ai/llm";
import {
  getConfiguredAdminPhones,
  getStorageMode,
  syncNahueStateFromCloud,
} from "@/modules/ai/store";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const state = await syncNahueStateFromCloud({ maxAgeMs: 2500 });
  const providers = getConfiguredProviders();
  const configuredAdminPhones = getConfiguredAdminPhones(state.settings);
  const whatsappConfigured = Boolean(
    process.env.WHATSAPP_ACCESS_TOKEN?.trim() &&
      process.env.WHATSAPP_PHONE_NUMBER_ID?.trim(),
  );

  const initialHistory = state.history.map((h) => ({
    id: h.id,
    code: h.code,
    createdAt: h.createdAt,
    actorPhone: h.actorPhone,
    actorName: h.actorName,
    channel: h.channel,
    inputType: h.inputType,
    rawCommand: h.rawCommand,
    summary: h.summary,
    revertedAt: h.revertedAt,
    revertedBy: h.revertedBy,
  }));

  return (
    <main className="min-h-screen bg-transparent text-[#FAF4EE]">
      <NahueConsole
        initialSettings={state.settings}
        initialCatalog={state.catalog}
        initialFaqs={state.faqs}
        initialHistory={initialHistory}
        initialPausedPhones={state.pausedPhones}
        initialLogs={state.logs}
        configuredAdminPhones={configuredAdminPhones}
        geminiConfigured={providers.gemini}
        openaiConfigured={providers.openai}
        whatsappConfigured={whatsappConfigured}
        storageMode={getStorageMode()}
      />
    </main>
  );
}
