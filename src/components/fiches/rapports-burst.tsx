"use client";

import { ChartColumn } from "lucide-react";
import { useOptimistic, useState, useTransition } from "react";
import { FREQUENCES_BURST, texteBurst, type FrequenceBurst, type RapportsBurst } from "@/lib/metier/libelles";

function Choix({ actif, bloque, choisir, children }: { actif: boolean; bloque: boolean; choisir: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={actif} disabled={bloque} onClick={choisir}
      className={`h-9 rounded-lg px-3 text-sm font-semibold transition disabled:cursor-wait ${actif ? "bg-encre text-white" : "text-encre-70 hover:bg-surface hover:text-encre"}`}>
      {children}
    </button>
  );
}

/** Haut de la fiche d'un site : rapports automatiques Burst Statistics (fréquence, client en copie). Enregistré au clic ; recliquer efface. */
export function RapportsBurstSite({ valeur, modifiable, enregistrer }: {
  valeur: RapportsBurst;
  modifiable: boolean;
  enregistrer: (v: RapportsBurst) => Promise<{ erreur?: string }>;
}) {
  const [v, afficher] = useOptimistic(valeur);
  const [enCours, demarrer] = useTransition();
  const [retour, setRetour] = useState<{ erreur?: string } | null>(null);
  const changer = (n: RapportsBurst) => {
    setRetour(null);
    demarrer(async () => {
      afficher(n);
      try {
        setRetour(await enregistrer(n));
      } catch {
        setRetour({ erreur: "Enregistrement impossible : rechargez la page et réessayez." });
      }
    });
  };
  const envoyes = v.frequence === "hebdomadaire" || v.frequence === "mensuel";
  return (
    <section aria-label="Rapports automatiques Burst" className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl border border-filet bg-surface px-5 py-3.5">
      <p className="flex items-center gap-2 text-[15px] font-semibold">
        <ChartColumn aria-hidden="true" className="size-5 text-encre-45" />Rapports automatiques Burst
      </p>
      {!modifiable ? (
        <p className="text-sm text-encre-70">{texteBurst(v)}</p>
      ) : (
        <>
          <div role="group" aria-label="Fréquence des rapports" className="flex flex-wrap gap-1 rounded-xl bg-fond p-1">
            {(Object.keys(FREQUENCES_BURST) as FrequenceBurst[]).map((f) => (
              <Choix key={f} actif={v.frequence === f} bloque={enCours}
                choisir={() => changer(v.frequence === f ? { frequence: null, copieClient: null } : { frequence: f, copieClient: f === "aucun" ? null : v.copieClient })}>
                {FREQUENCES_BURST[f]}
              </Choix>
            ))}
          </div>
          {envoyes && (
            <div className="flex flex-wrap items-center gap-2">
              <span id="burst-copie" className="text-sm font-medium text-encre-70">Client en copie ?</span>
              <div role="group" aria-labelledby="burst-copie" className="flex gap-1 rounded-xl bg-fond p-1">
                {[true, false].map((c) => (
                  <Choix key={String(c)} actif={v.copieClient === c} bloque={enCours} choisir={() => changer({ ...v, copieClient: v.copieClient === c ? null : c })}>
                    {c ? "Oui" : "Non"}
                  </Choix>
                ))}
              </div>
            </div>
          )}
          <p role="status" className={`text-[13px] ${retour?.erreur ? "font-medium text-signal" : "text-encre-45"}`}>
            {enCours ? "Enregistrement…" : retour ? (retour.erreur ?? "Enregistré.") : !v.frequence ? "Non renseigné" : envoyes && v.copieClient === null ? "Copie au client à préciser" : ""}
          </p>
        </>
      )}
    </section>
  );
}
