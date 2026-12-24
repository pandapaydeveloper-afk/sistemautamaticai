import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { PageTransitionShell } from "@/components/PageTransitionShell";
import { ReactiveAmbientBackground } from "@/components/ReactiveAmbientBackground";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700", "800"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Andino — Asistente Inteligente de Ventas",
  description:
    "Panel de control, tienda artesanal y asistente conversacional de Andino (sombreros artesanales hechos a mano 100% lana de oveja y pelo de conejo).",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" className="dark">
      <body
        className={`${plusJakarta.className} relative min-h-screen bg-[#07151C] antialiased`}
      >
        <ReactiveAmbientBackground />
        <PageTransitionShell>{children}</PageTransitionShell>
      </body>
    </html>
  );
}
