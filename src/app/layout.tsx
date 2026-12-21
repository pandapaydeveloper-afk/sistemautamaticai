import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

export const metadata: Metadata = {
  title: "Sistema respuesta con IA Nahue",
  description:
    "Plataforma de respuestas automáticas multicanal con asistente Nahue, base de conocimiento y webhook WhatsApp.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" className="dark">
      <body className={`${plusJakarta.className} antialiased`}>
        {children}
      </body>
    </html>
  );
}
