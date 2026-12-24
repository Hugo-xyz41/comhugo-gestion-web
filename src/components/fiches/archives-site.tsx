"use client";

import { Archive } from "lucide-react";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { joursEntre } from "@/lib/metier/dates";
import { LIEUX_ARCHIVE, type LieuArchive } from "@/lib/metier/libelles";

type Enregistrer = (lieu: LieuArchive, date: string | null) => Promise<{ erreur?: string }>;

const francaise = (d: string) => d.split("-").reverse().join("/");
function depuis(date: string, aujourdhui: string) {
  const n = joursEntre(date, aujourdhui);
  return n <= 0 ? "aujourd'hui" : n === 1 ? "hier" : `il y a ${n} jours`;
}

function Ligne({ lieu, valeur, aujourdhui, modifiable, enregistrer }: { lieu: LieuArchive; valeur: string | null; aujourdhui: string; modifiable: boolean; enregistrer: Enregistrer }) {
  const [date, afficher] = useOptimistic(valeur);
  const [saisie, setSaisie] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  const [retour, setRetour] = useState<{ erreur?: string; message?: string } | null>(null);
  const attente = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(attente.current), []);

  const noter = (d: string | null) => {
    clearTimeout(attente.current);
    setSaisie(null);
    setRetour(null);
    if (d === date) return;
    const ancienne = date;
    demarrer(async () => {
      afficher(d);
      try {
        const r = await enregistrer(lieu, d);
        setRetour(r.erreur ? r : { message: d ? "Enregistré." : `Date effacée (c'était le ${francaise(ancienne!)}).` });
      } catch {
        setRetour({ erreur: "Enregistrement impossible : rechargez la page et réessayez." });
      }
    });
  };
  /** Saisie au clavier : on attend une date complète, puis un court instant, avant d'enregistrer. */
  const saisir = (d: string) => {
    clearTimeout(attente.current);
    setSaisie(d);
    if (d < "2000-01-01") return;
    if (d > aujourdhui) return setRetour({ erreur: "La date ne peut pas être dans le futur." });
    setRetour(null);
    attente.current = setTimeout(() => noter(d), 900);
  };

  if (!modifiable)
    return <p className="text-sm text-encre-70"><span className="font-medium text-encre">{LIEUX_ARCHIVE[lieu]} :</span> {date ? `${francaise(date)} (${depuis(date, aujourdhui)})` : "aucune date"}</p>;
  return (
    <div className="flex min-h-9 flex-wrap items-center gap-x-3 gap-y-2">
      <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
        <input type="checkbox" checked={date !== null} disabled={enCours} onChange={(e) => noter(e.target.checked ? aujourdhui : null)} className="size-5 accent-encre" />
        {LIEUX_ARCHIVE[lieu]}
      </label>
      {date !== null && (
        <>
          <input type="date" aria-label={`Date de la dernière archive : ${LIEUX_ARCHIVE[lieu]}`} value={saisie ?? date} max={aujourdhui}
            onChange={(e) => saisir(e.target.value)}
            onBlur={() => {
              if (saisie === null) return;
              if (saisie >= "2000-01-01" && saisie <= aujourdhui) noter(saisie);
              else setSaisie(null);
            }}
            className="h-9 rounded-lg border border-filet bg-surface px-2.5 text-sm outline-none focus:border-encre focus:ring-2 focus:ring-encre/10" />
          <span className="text-[13px] text-encre-45">{depuis(date, aujourdhui)}</span>
          {date !== aujourdhui && (
            <button type="button" disabled={enCours} onClick={() => noter(aujourdhui)} className="h-9 rounded-lg px-2.5 text-sm font-semibold underline decoration-filet underline-offset-4 hover:bg-fond">
              Refaite aujourd&apos;hui
            </button>
          )}
        </>
      )}
      <span role="status" className={`text-[13px] ${retour?.erreur ? "font-medium text-signal" : "text-encre-45"}`}>
        {enCours ? "Enregistrement…" : (retour?.erreur ?? retour?.message ?? "")}
      </span>
    </div>
  );
}

/** Haut de la fiche d'un site : dates de la dernière archive sur le serveur et sur l'ordinateur. Cocher = faite aujourd'hui, date modifiable. */
export function ArchivesSite({ valeurs, aujourdhui, modifiable, reseau, enregistrer }: {
  valeurs: Record<LieuArchive, string | null>;
  aujourdhui: string;
  modifiable: boolean;
  /** Site d'un multisite : les dates valent pour tout le réseau. */
  reseau: boolean;
  enregistrer: Enregistrer;
}) {
  return (
    <section aria-label="Dernière archive du site" className="rounded-2xl border border-filet bg-surface px-5 py-3.5">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-2">
        <p className="flex items-center gap-2 text-[15px] font-semibold">
          <Archive aria-hidden="true" className="size-5 text-encre-45" />Dernière archive du site
        </p>
        {(Object.keys(LIEUX_ARCHIVE) as LieuArchive[]).map((l) => (
          <Ligne key={l} lieu={l} valeur={valeurs[l]} aujourdhui={aujourdhui} modifiable={modifiable} enregistrer={enregistrer} />
        ))}
      </div>
      {reseau && <p className="mt-2 text-[13px] text-encre-45">Multisite : une archive contient tous les sites du réseau, ces dates sont donc communes.</p>}
    </section>
  );
}
