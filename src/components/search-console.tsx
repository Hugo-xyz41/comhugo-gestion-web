import type { DonneesSearchConsole, LigneRecherche, Totaux } from "@/lib/google/search-console";
import { formaterDate } from "@/lib/metier/validation";

/** Affichage des données Google Search Console d'un site (fiche du site). */

const entier = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 0 });
const pourcent = (v: number | null) => (v === null ? "—" : `${(v * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`);
const position = (v: number | null) => (v === null ? "—" : v.toLocaleString("fr-FR", { maximumFractionDigits: 1 }));

/** Variation par rapport à la période précédente ; pour la position, plus petit = mieux. */
function Variation({ avant, apres, inverse = false, format }: { avant: number | null; apres: number | null; inverse?: boolean; format: (n: number) => string }) {
  if (avant === null || apres === null || avant === apres) return <span className="text-[12px] text-encre-45">=</span>;
  const mieux = inverse ? apres < avant : apres > avant;
  const diff = apres - avant;
  return <span className={`text-[12px] font-semibold ${mieux ? "text-emerald-700" : "text-red-700"}`}>{diff > 0 ? "+" : "−"}{format(Math.abs(diff))}</span>;
}

function Chiffre({ libelle, valeur, children }: { libelle: string; valeur: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-filet px-4 py-3">
      <div className="text-[12px] uppercase tracking-wider text-encre-45">{libelle}</div>
      <div className="flex items-baseline gap-2"><span className="text-2xl font-semibold">{valeur}</span>{children}</div>
    </div>
  );
}

export function TotauxSearchConsole({ t, avant }: { t: Totaux; avant: Totaux }) {
  return (
    <div className="grid gap-3 sm:grid-cols-4">
      <Chiffre libelle="Clics" valeur={entier(t.clics)}><Variation avant={avant.clics} apres={t.clics} format={entier} /></Chiffre>
      <Chiffre libelle="Impressions" valeur={entier(t.impressions)}><Variation avant={avant.impressions} apres={t.impressions} format={entier} /></Chiffre>
      <Chiffre libelle="Taux de clic" valeur={pourcent(t.ctr)}><Variation avant={avant.ctr} apres={t.ctr} format={(n) => pourcent(n).replace(" %", " pt")} /></Chiffre>
      <Chiffre libelle="Position moyenne" valeur={position(t.position)}><Variation avant={avant.position} apres={t.position} inverse format={position} /></Chiffre>
    </div>
  );
}

const chemin = (adresse: string) => {
  try {
    const u = new URL(adresse);
    return `${u.pathname}${u.search}` || "/";
  } catch {
    return adresse;
  }
};

function Tableau({ titre, lignes, page = false }: { titre: string; lignes: LigneRecherche[]; page?: boolean }) {
  return (
    <div>
      <h4 className="mb-2 text-sm font-semibold">{titre}</h4>
      {lignes.length === 0 ? (
        <p className="text-sm text-encre-45">Aucune donnée sur la période.</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-[12px] uppercase tracking-wider text-encre-45">
              <th className="py-1 font-medium">{page ? "Page" : "Requête"}</th>
              <th className="py-1 text-right font-medium">Clics</th>
              <th className="py-1 text-right font-medium">Impr.</th>
              <th className="py-1 text-right font-medium">Pos.</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-filet">
            {lignes.map((l) => (
              <tr key={l.cle}>
                <td className="max-w-0 truncate py-1.5 pr-3" title={l.cle}>{page ? chemin(l.cle) : l.cle}</td>
                <td className="py-1.5 text-right tabular-nums">{entier(l.clics)}</td>
                <td className="py-1.5 text-right tabular-nums">{entier(l.impressions)}</td>
                <td className="py-1.5 text-right tabular-nums">{position(l.position)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export function DetailSearchConsole({ d }: { d: DonneesSearchConsole }) {
  return (
    <div className="space-y-6">
      <p className="text-sm text-encre-70">
        Recherches Google du {formaterDate(d.periode.debut)} au {formaterDate(d.periode.fin)}, comparées aux 28 jours précédents
        (Google publie les chiffres avec 2 à 3 jours de retard). Propriété : <span className="font-medium text-encre">{d.propriete}</span>.
      </p>
      <TotauxSearchConsole t={d.totaux} avant={d.totauxPrecedents} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Tableau titre="Principales requêtes" lignes={d.requetes} />
        <Tableau titre="Principales pages" lignes={d.pages} page />
      </div>
      <div>
        <h4 className="mb-2 text-sm font-semibold">Sitemaps déclarés à Google</h4>
        {d.sitemaps.length === 0 ? (
          <p className="text-sm text-amber-800">Aucun sitemap déclaré dans la Search Console.</p>
        ) : (
          <ul className="divide-y divide-filet text-sm">
            {d.sitemaps.map((s) => (
              <li key={s.adresse} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                <span className="break-all font-medium">{s.adresse}</span>
                <span className={s.erreurs ? "font-semibold text-red-700" : s.avertissements ? "text-amber-800" : "text-encre-70"}>
                  {s.erreurs ? `${s.erreurs} erreur${s.erreurs > 1 ? "s" : ""} · ` : ""}
                  {s.avertissements ? `${s.avertissements} avertissement${s.avertissements > 1 ? "s" : ""} · ` : ""}
                  {s.urlsEnvoyees !== null ? `${entier(s.urlsEnvoyees)} adresse${s.urlsEnvoyees > 1 ? "s" : ""} · ` : ""}
                  {s.enAttente ? "en attente de lecture" : s.luLe ? `lu par Google le ${formaterDate(s.luLe)}` : "jamais lu"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
