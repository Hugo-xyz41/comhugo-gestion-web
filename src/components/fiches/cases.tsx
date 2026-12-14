"use client";

import type { LucideIcon } from "lucide-react";
import { useState } from "react";
import { TEINTES_CASE, type Teinte } from "@/components/teintes";

/**
 * Cases de couleur avec pictogramme pour les formulaires de prestation : chaque information importante
 * (prix, dates, devis…) a sa couleur, la même partout (formulaire et fiche du site).
 */


export function CaseCouleur({ icone: I, titre, teinte, children }: { icone: LucideIcon; titre: string; teinte: Teinte; children: React.ReactNode }) {
  const t = TEINTES_CASE[teinte];
  return (
    <div className={`rounded-2xl border-2 p-4 ${t.fond}`}>
      <p className={`mb-3 flex items-center gap-2.5 text-[15px] font-semibold ${t.texte}`}>
        <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${t.pastille}`}>
          <I aria-hidden="true" className="size-5" />
        </span>
        {titre}
      </p>
      <div className="space-y-3">{children}</div>
    </div>
  );
}

/** « 480,00 » ou « 480.5 » → nombre ; vide ou invalide → null. */
function nombre(v: string): number | null {
  const n = Number(v.replace(/\s/g, "").replace(",", "."));
  return v.trim() && Number.isFinite(n) ? n : null;
}

/** Affiche le TTC en direct pendant la saisie du tarif HT et de la TVA (les champs restent des champs normaux du formulaire). */
export function CalculTtc({ ht, tva, children }: { ht: string; tva: string; children: React.ReactNode }) {
  const [valeurs, setValeurs] = useState({ ht, tva });
  const h = nombre(valeurs.ht);
  const t = nombre(valeurs.tva);
  const ttc = h !== null && t !== null ? h * (1 + t / 100) : null;
  return (
    <div
      onInput={(e) => {
        const cible = e.target as HTMLInputElement;
        if (cible.name === "ht" || cible.name === "tva") setValeurs((v) => ({ ...v, [cible.name]: cible.value }));
      }}
      className="space-y-3"
    >
      {children}
      <p className="rounded-xl bg-white/80 px-3 py-2 text-sm" aria-live="polite">
        {ttc !== null ? (
          <>Soit <strong className="text-lg text-violet-900">{ttc.toLocaleString("fr-FR", { style: "currency", currency: "EUR" })}</strong> TTC par an</>
        ) : (
          <span className="text-encre-45">Le TTC s&apos;affiche ici pendant la saisie.</span>
        )}
      </p>
    </div>
  );
}
