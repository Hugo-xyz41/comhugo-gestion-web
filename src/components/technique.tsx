import type { Alerte, NiveauAlerte } from "@/lib/technique/alertes";

/** Affichage des alertes techniques (fiche site, liste des interventions, accueil). */

const STYLES: Record<NiveauAlerte, { boite: string; pastille: string; libelle: string }> = {
  urgent: { boite: "border-signal bg-signal/5", pastille: "bg-signal text-white", libelle: "Urgent" },
  attention: { boite: "border-amber-500 bg-amber-50", pastille: "border border-amber-600 text-amber-800", libelle: "À prévoir" },
  info: { boite: "border-encre/30 bg-fond", pastille: "border border-filet text-encre-70", libelle: "À compléter" },
};

export function PastilleNiveau({ niveau }: { niveau: NiveauAlerte }) {
  const s = STYLES[niveau];
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${s.pastille}`}>{s.libelle}</span>;
}

export function ListeAlertes({ alertes }: { alertes: Alerte[] }) {
  if (!alertes.length) return null;
  return (
    <ul className="space-y-2">
      {alertes.map((a, i) => (
        <li key={`${a.code}-${i}`} className={`flex flex-wrap items-start gap-3 rounded-lg border-l-4 px-4 py-3 text-sm ${STYLES[a.niveau].boite}`}>
          <PastilleNiveau niveau={a.niveau} />
          <span className="min-w-0 flex-1">{a.message}</span>
        </li>
      ))}
    </ul>
  );
}
