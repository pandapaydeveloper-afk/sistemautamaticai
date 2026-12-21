import { NahueConsole } from "@/components/NahueConsole";
import { getNahueState } from "@/modules/ai/store";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const state = getNahueState();
  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());

  return (
    <main className="min-h-screen bg-[#070B14] text-slate-100">
      <NahueConsole
        initialSettings={state.settings}
        initialFaqs={state.faqs}
        initialLogs={state.logs}
        geminiConfigured={geminiConfigured}
      />
    </main>
  );
}
