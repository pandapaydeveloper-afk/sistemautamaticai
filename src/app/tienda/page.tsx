import { AndinoStorefront } from "@/components/AndinoStorefront";
import { syncNahueStateFromCloud } from "@/modules/ai/store";

export const dynamic = "force-dynamic";

export default async function TiendaPage() {
  const state = await syncNahueStateFromCloud();

  return (
    <main className="min-h-screen bg-transparent text-[#FAF4EE]">
      <AndinoStorefront
        initialSettings={state.settings}
        initialCatalog={state.catalog}
        initialTiers={state.membershipTiers.filter((t) => t.active)}
        initialMembers={state.clubMembers.filter((m) => m.status === "activo")}
        mercadoPagoConfigured={Boolean(
          process.env.MERCADOPAGO_ACCESS_TOKEN?.trim(),
        )}
      />
    </main>
  );
}
