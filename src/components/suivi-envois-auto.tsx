"use client";

import { nomPalier } from "@/lib/metier/libelles";
import Link from "next/link";
import { CalendarClock, CircleCheck, CircleSlash, Loader2, Search, TriangleAlert, X } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import type { EtatPalier, SuiviSite } from "@/lib/metier/relances-auto";

/**
 * Suivi des e-mails de fin de contrat, site par site : recherche instantanée (sans recharger la page),
 * et pour chaque contrat la frise des paliers J-90 → J-7 (envoyé, prévu ou non envoyé).
 */

const DATE = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const date = (iso: string) => DATE.format(new Date(`${iso}T00:00:00Z`));

const STYLES: Record<EtatPalier["etat"], { classe: string; libelle: string; icone: typeof CircleCheck }> = {
  envoye: { classe: "bg-heberge text-white", libelle: "Envoyé le", icone: CircleCheck },
  erreur: { classe: "bg-signal text-white", libelle: "En erreur le", icone: TriangleAlert },
  a_verifier: { classe: "bg-amber-300 text-encre", libelle: "À vérifier, le", icone: TriangleAlert },
  envoi_en_cours: { classe: "bg-amber-300 text-encre", libelle: "Envoi en cours", icone: Loader2 },
  brouillon: { classe: "bg-amber-300 text-encre", libelle: "Préparé le", icone: CalendarClock },
  prevu: { classe: "bg-surface text-encre border-2 border-dashed border-encre/30", libelle: "Prévu le", icone: CalendarClock },
  non_envoye: { classe: "bg-fond text-encre-45", libelle: "Non envoyé", icone: CircleSlash },
};

function Palier({ p }: { p: EtatPalier }) {
  const s = STYLES[p.etat];
  const contenu = (
    <>
      <span className="text-[15px] font-bold leading-none">{nomPalier(p.palier)}</span>
      <span className="mt-1 flex items-center gap-1 text-[11px] font-semibold leading-tight">
        <s.icone aria-hidden="true" className="size-3 shrink-0" />
        {p.etat === "non_envoye" ? s.libelle : `${s.libelle} ${date(p.date)}`}
      </span>
    </>
  );
  const classe = `flex min-w-[7.5rem] flex-col rounded-xl px-3 py-2 ${s.classe}`;
  if ("emailId" in p)
    return (
      <Link href={`/emails/${p.emailId}`} className={`${classe} transition hover:-translate-y-0.5 hover:shadow-md`}
        title={`À ${p.destinataire}${p.copie ? `, copie à ${p.copie}` : ""} — ouvrir l'e-mail`}>
        {contenu}
      </Link>
    );
  return <div className={classe} title={p.etat === "non_envoye" ? "Aucun e-mail automatique à ce palier (envoi désactivé, devis déjà signé…)" : undefined}>{contenu}</div>;
}

export function SuiviEnvoisAuto({ initial, chercher }: { initial: SuiviSite[]; chercher: (q: string) => Promise<SuiviSite[]> }) {
  const [q, setQ] = useState("");
  const [sites, setSites] = useState(initial);
  const [enCours, demarrer] = useTransition();
  const derniere = useRef(0);
  const premier = useRef(true);

  useEffect(() => {
    // Premier affichage : la liste vient déjà du serveur.
    if (premier.current) {
      premier.current = false;
      return;
    }
    const numero = ++derniere.current;
    const minuteur = setTimeout(() => {
      demarrer(async () => {
        const resultat = await chercher(q);
        if (numero === derniere.current) setSites(resultat); // ignore une réponse arrivée après une frappe plus récente
      });
    }, q ? 250 : 0);
    return () => clearTimeout(minuteur);
  }, [q, chercher]);

  return (
    <div className="space-y-5">
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-encre-45" />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} autoFocus
          placeholder="Rechercher un site, une adresse ou un client…" aria-label="Rechercher un site ou un client"
          className="h-14 w-full rounded-2xl border-2 border-encre/20 bg-surface pl-12 pr-12 text-[17px] shadow-[0_1px_3px_rgb(17_0_32/0.08)] outline-none focus:border-encre" />
        {enCours ? <Loader2 aria-label="Recherche en cours" className="absolute right-4 top-1/2 size-5 -translate-y-1/2 animate-spin text-encre-45" />
          : q && (
            <button type="button" onClick={() => setQ("")} aria-label="Effacer la recherche" className="absolute right-4 top-1/2 -translate-y-1/2 text-encre-45 hover:text-encre">
              <X className="size-5" />
            </button>
          )}
      </div>

      <p className="text-sm text-encre-70" role="status">
        {q ? `${sites.length} site${sites.length > 1 ? "s" : ""} pour « ${q} »` : "Les sites des derniers e-mails automatiques envoyés"}
      </p>

      {sites.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-filet bg-surface p-8 text-center text-encre-70">
          {q ? "Aucun e-mail automatique ni envoi prévu pour cette recherche." : "Aucun e-mail automatique envoyé pour l'instant."}
        </p>
      ) : (
        <ul className="space-y-4">
          {sites.map((s) => (
            <li key={s.siteId} className="overflow-hidden rounded-2xl border border-filet bg-surface shadow-[0_1px_3px_rgb(17_0_32/0.08)]">
              <div className="flex flex-wrap items-center gap-3 border-b border-filet bg-encre px-4 py-3 text-white">
                {s.logo ? (
                  // eslint-disable-next-line @next/next/no-img-element -- logo servi par l'application
                  <img src={`/logos/${s.siteId}?v=${encodeURIComponent(s.logo)}`} alt="" width={40} height={40} className="size-10 rounded-lg bg-white object-contain" />
                ) : (
                  <span aria-hidden="true" className="inline-flex size-10 items-center justify-center rounded-lg bg-white/15 text-lg font-bold">{s.siteNom.charAt(0).toUpperCase()}</span>
                )}
                <div className="min-w-0 flex-1">
                  <Link href={`/sites/${s.siteId}#maintenance`} className="block truncate text-[17px] font-bold hover:underline">{s.siteNom}</Link>
                  <Link href={`/clients/${s.clientId}`} className="block truncate text-[13px] text-white/75 hover:text-white hover:underline">{s.clientNom}</Link>
                </div>
                {s.dernier && <span className="text-[13px] text-white/75">Dernier envoi : {date(s.dernier)}</span>}
              </div>
              <div className="space-y-4 p-4">
                {s.contrats.map((k) => (
                  <div key={k.periodeId}>
                    <p className="mb-2 text-sm font-semibold">
                      {k.prestation} · <span className="text-encre-70">fin du contrat le</span> {date(k.echeance)}
                    </p>
                    <ol className="flex flex-wrap gap-2">
                      {k.paliers.map((p) => <li key={p.palier}><Palier p={p} /></li>)}
                    </ol>
                  </div>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
