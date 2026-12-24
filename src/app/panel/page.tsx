import { NahuelPanel } from "@/components/NahuelPanel";
import { PanelLogin } from "@/components/PanelLogin";
import { getConfiguredProviders } from "@/modules/ai/llm";
import {
  getMercadoPagoConnectionSummary,
  getRecoverableCustomers,
  getStorageMode,
  syncNahueStateFromCloud,
} from "@/modules/ai/store";
import { getPanelSession } from "@/modules/auth/panelAuth";

export const dynamic = "force-dynamic";

export default async function PanelPage() {
  const session = await getPanelSession();

  if (!session.authenticated) {
    return (
      <main className="min-h-screen bg-transparent text-[#FAF4EE]">
        <PanelLogin />
      </main>
    );
  }

  const state = await syncNahueStateFromCloud();
  const providers = getConfiguredProviders();
  const recoverableIds = getRecoverableCustomers().map((c) => c.id);
  const mpConnection = getMercadoPagoConnectionSummary();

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
      <NahuelPanel
        initialSettings={state.settings}
        initialBilling={state.billing}
        initialCatalog={state.catalog}
        initialFaqs={state.faqs}
        initialCustomers={state.customers}
        initialRecoverableIds={recoverableIds}
        initialTiers={state.membershipTiers}
        initialMembers={state.clubMembers}
        initialOrders={state.orders}
        initialPausedPhones={state.pausedPhones}
        initialPendingAdminVerification={state.pendingAdminVerification}
        initialHistory={initialHistory}
        initialLogs={state.logs}
        openaiConfigured={providers.openai}
        geminiConfigured={providers.gemini}
        mercadoPagoConfigured={mpConnection.configured}
        initialMpConnection={mpConnection}
        storageMode={getStorageMode()}
        signedInUser={session.username ?? "andinoadm"}
      />
    </main>
  );
}
