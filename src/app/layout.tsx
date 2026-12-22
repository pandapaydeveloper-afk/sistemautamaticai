import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Andino — Asistente Inteligente de Ventas",
  description:
    "Panel de control y asistente conversacional de Andino (sombreros artesanales hechos a mano 100% lana de oveja y pelo de conejo).",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" className="dark">
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
