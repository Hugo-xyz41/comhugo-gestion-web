"use client";

import { useEffect, useRef } from "react";

/** Zone de colonnes défilant horizontalement, positionnée à l'ouverture sur la colonne du mois en cours. */
export function DefilementColonnes({ cible, children }: { cible: string; children: React.ReactNode }) {
  const zone = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = zone.current;
    const colonne = el?.querySelector<HTMLElement>(`[data-colonne="${cible}"]`);
    if (el && colonne) el.scrollLeft = colonne.offsetLeft - el.offsetLeft - 16;
  }, [cible]);
  return (
    <div ref={zone} className="flex items-start gap-4 overflow-x-auto px-5 pb-6 pt-1 sm:px-8 [scrollbar-color:rgb(17_0_32/0.35)_transparent]">
      {children}
    </div>
  );
}
