"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/**
 * Envuelve cada ruta con una transición cinematográfica fluida al navegar entre páginas.
 */
export function PageTransitionShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <div key={pathname} className="page-cinema-enter relative z-10 min-h-screen">
      {children}
    </div>
  );
}
