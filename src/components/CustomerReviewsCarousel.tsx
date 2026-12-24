"use client";

import { useEffect, useState } from "react";

interface CustomerQuote {
  quote: string;
  author: string;
  tag: string;
}

const VIDEO_CUSTOMER_QUOTES: CustomerQuote[] = [
  {
    quote:
      "“Llegaron!!!! Están bellísimos 😍😍😍 Espectacular trabajo Simón!! 👏👏👏 Seguramente volveremos a comprarles”",
    author: "Pedido recibido en mesa completa",
    tag: "WhatsApp real",
  },
  {
    quote: "“Sí, ya retiré los sombreros. En total 44 sombreros”",
    author: "Pedido mayorista de 44 unidades",
    tag: "Uno a uno",
  },
  {
    quote:
      "“Buenas tardes amigo, quedaron perfectos los sombreros muchísimas gracias”",
    author: "Escuela de Folklore y Malambo de Añelo",
    tag: "Escuelas de Folklore",
  },
  {
    quote:
      "“Gracias @andino.jujuy por los sombreros 💙 En Ballet Bombo Legüero de Dolores”",
    author: "Ballet Bombo Legüero de Dolores",
    tag: "Ballets & Talleres",
  },
  {
    quote: "“Buenas.. ya recibí los fieltros!!! Gracias 🙌”",
    author: "Taller de sombrerería artesanal",
    tag: "Fieltros & Campanas",
  },
  {
    quote:
      "“Hola buenos días. Me acaban de llegar los fieltros. Seguramente voy a seguir pidiendo fieltros.!!”",
    author: "Cliente mayorista recurrente",
    tag: "Envío confirmado",
  },
  {
    quote: "“Listo 👌 llegaron”",
    author: "Entrega con embalaje reforzado en destino",
    tag: "Envíos a todo el país",
  },
];

/**
 * Carrusel rotativo con todos los comentarios reales que aparecen en el video de clientes.
 */
export function CustomerReviewsCarousel() {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % VIDEO_CUSTOMER_QUOTES.length);
    }, 3600);
    return () => window.clearInterval(timer);
  }, [paused]);

  const current = VIDEO_CUSTOMER_QUOTES[index]!;
  const nextIdx = (index + 1) % VIDEO_CUSTOMER_QUOTES.length;
  const secondary = VIDEO_CUSTOMER_QUOTES[nextIdx]!;

  function goPrev() {
    setIndex(
      (prev) =>
        (prev - 1 + VIDEO_CUSTOMER_QUOTES.length) % VIDEO_CUSTOMER_QUOTES.length,
    );
  }

  function goNext() {
    setIndex((prev) => (prev + 1) % VIDEO_CUSTOMER_QUOTES.length);
  }

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="space-y-3"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {[current, secondary].map((item, pos) => (
          <div
            key={`${index}-${pos}-${item.tag}`}
            className="store-mode-swap flex flex-col justify-between rounded-2xl border border-white/12 bg-[#0B1F28]/80 p-4 text-xs"
          >
            <div className="space-y-1.5">
              <span className="inline-block rounded-full border border-[#F08A60]/35 bg-[#F08A60]/12 px-2 py-0.5 text-[10px] font-bold text-[#F5A07C]">
                {item.tag}
              </span>
              <p className="leading-relaxed font-semibold text-[#FAF4EE]">
                {item.quote}
              </p>
            </div>
            <p className="mt-2.5 text-[11px] font-medium text-cyan-200/90">
              — {item.author}
            </p>
          </div>
        ))}
      </div>

      {/* Controles e indicadores de rotación */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          {VIDEO_CUSTOMER_QUOTES.map((q, i) => (
            <button
              key={q.tag}
              type="button"
              aria-label={`Ver comentario ${i + 1}`}
              onClick={() => setIndex(i)}
              className={`h-1.5 cursor-pointer rounded-full transition-all duration-300 ${
                i === index
                  ? "w-6 bg-[#F08A60]"
                  : "w-1.5 bg-white/25 hover:bg-white/50"
              }`}
            />
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={goPrev}
            aria-label="Comentario anterior"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-[#0B1F28]/80 text-xs text-[#FAF4EE] transition hover:border-[#F08A60]/60"
          >
            ‹
          </button>
          <button
            type="button"
            onClick={goNext}
            aria-label="Siguiente comentario"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-[#0B1F28]/80 text-xs text-[#FAF4EE] transition hover:border-[#F08A60]/60"
          >
            ›
          </button>
        </div>
      </div>
    </div>
  );
}
