import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Política de Privacidad — Andino",
  description:
    "Política de privacidad y eliminación de datos del asistente de atención por WhatsApp de Andino.",
};

export default function PrivacyPolicyPage() {
  return (
    <main className="min-h-screen bg-[#070B14] px-4 py-12 text-slate-200">
      <article className="mx-auto max-w-3xl space-y-6 rounded-3xl border border-white/10 bg-slate-900/80 p-8">
        <header className="space-y-2 border-b border-white/10 pb-5">
          <p className="text-xs font-bold tracking-wider text-amber-300 uppercase">
            Andino — Sombreros Artesanales
          </p>
          <h1 className="text-2xl font-extrabold text-white">
            Política de Privacidad y Eliminación de Datos
          </h1>
          <p className="text-xs text-slate-400">
            Última actualización: diciembre 2026
          </p>
        </header>

        <section className="space-y-2 text-sm leading-relaxed text-slate-300">
          <h2 className="text-base font-bold text-white">
            1. Datos que tratamos
          </h2>
          <p>
            El asistente conversacional de <strong>Andino</strong> recibe
            únicamente los mensajes de texto o audio, el número de teléfono y el
            nombre de perfil que los usuarios envían voluntariamente al canal de
            WhatsApp Business oficial de Andino (+54 9 388 465-6513) o a través
            del chat web.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-300">
          <h2 className="text-base font-bold text-white">
            2. Finalidad del uso
          </h2>
          <p>
            Utilizamos la información exclusivamente para responder consultas
            sobre sombreros artesanales de lana de oveja y pelo de conejo,
            informar precios, stock, talles, envíos, medios de pago y derivar
            pedidos a atención humana cuando corresponda. No vendemos ni cedemos
            datos personales a terceros con fines publicitarios.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-300">
          <h2 className="text-base font-bold text-white">
            3. Proveedores de infraestructura
          </h2>
          <p>
            Los mensajes se procesan de forma cifrada mediante la API oficial de
            WhatsApp Cloud (Meta Platforms), infraestructura serverless (Vercel)
            y servicios de inteligencia artificial (OpenAI) únicamente para
            generar respuestas y transcribir notas de voz solicitadas por el
            usuario.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-slate-300">
          <h2 className="text-base font-bold text-white">
            4. Solicitud de eliminación de datos
          </h2>
          <p>
            Cualquier usuario puede solicitar la eliminación inmediata de su
            historial de mensajes o datos de contacto enviando un mensaje al
            WhatsApp oficial de <strong>Andino</strong> (+54 9 388 465-6513) o
            escribiendo a <strong>cultura.agraria1@gmail.com</strong> con el
            asunto &quot;Eliminación de datos&quot;. La solicitud se procesa en
            un plazo máximo de 72 horas hábiles.
          </p>
        </section>

        <footer className="border-t border-white/10 pt-5">
          <Link
            href="/"
            className="text-xs font-semibold text-cyan-300 hover:underline"
          >
            ← Volver a Andino
          </Link>
        </footer>
      </article>
    </main>
  );
}
