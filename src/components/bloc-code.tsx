"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";

/** Lignes de code à coller ailleurs, avec un bouton « Copier ». */
export function BlocCode({ code }: { code: string }) {
  const [etat, setEtat] = useState<"pret" | "copie" | "echec">("pret");
  async function copier() {
    try {
      await navigator.clipboard.writeText(code);
      setEtat("copie");
    } catch {
      setEtat("echec");
    }
    setTimeout(() => setEtat("pret"), 2500);
  }
  return (
    <div className="rounded-xl border border-filet bg-white">
      <div className="flex justify-end border-b border-filet px-2 py-1.5">
        <button type="button" onClick={copier} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[13px] font-semibold hover:bg-fond" aria-live="polite">
          {etat === "copie" ? <Check aria-hidden="true" className="size-4 text-emerald-700" /> : <Copy aria-hidden="true" className="size-4" />}
          {etat === "copie" ? "Copié" : etat === "echec" ? "Sélectionnez le texte et copiez-le" : "Copier"}
        </button>
      </div>
      <pre className="overflow-x-auto px-3 py-2.5 text-[12.5px] leading-relaxed"><code>{code}</code></pre>
    </div>
  );
}
