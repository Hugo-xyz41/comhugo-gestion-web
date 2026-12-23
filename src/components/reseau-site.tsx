import Link from "next/link";
import { PastilleNote } from "@/components/seo";
import type { Reseau, SiteReseau } from "@/lib/metier/reseau";
import { niveauNote } from "@/lib/securite/observatory";
import { formaterDate } from "@/lib/metier/validation";

const ETATS = {
  en_ligne: { texte: "En ligne", classe: "text-emerald-700" },
  lent: { texte: "Lent", classe: "text-amber-800" },
  hors_ligne: { texte: "Hors ligne", classe: "font-semibold text-signal" },
} as const;
const TEINTES = { bon: "bg-emerald-600", moyen: "bg-amber-500", mauvais: "bg-signal" } as const;

function Securite({ note }: { note: SiteReseau["securite"] }) {
  const niveau = niveauNote(note);
  return note
    ? <span className={`inline-flex min-w-11 items-center justify-center rounded-lg px-2 py-1 text-sm font-bold text-white ${niveau ? TEINTES[niveau] : "bg-encre-45"}`}>{note}</span>
    : <span className="text-encre-45">Pas encore</span>;
}

/** Tous les sites d'un réseau multisite, côte à côte : ce qui est propre à chacun (état, sécurité, SEO, certificat). */
export function TableauReseau({ reseau, siteId }: { reseau: Reseau; siteId: string }) {
  return (
    <div className="space-y-4">
      <p className="text-sm text-encre-70">
        <strong className="text-encre">Commun à tout le réseau :</strong> contrat de maintenance et échéance, mises à jour, WordPress, extensions, hébergement.{" "}
        <strong className="text-encre">Propre à chaque site :</strong> sécurité (Mozilla Observatory), SEO, Search Console, certificat et surveillance.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[40rem] text-left text-sm">
          <thead className="text-[13px] text-encre-45">
            <tr className="border-b border-filet">
              <th className="py-2 pr-4 font-medium">Site</th>
              <th className="py-2 pr-4 font-medium">État</th>
              <th className="py-2 pr-4 font-medium">Sécurité</th>
              <th className="py-2 pr-4 font-medium">SEO</th>
              <th className="py-2 font-medium">Certificat SSL</th>
            </tr>
          </thead>
          <tbody>
            {reseau.sites.map((s) => {
              const etat = s.surveillance ? ETATS[s.surveillance] : null;
              return (
                <tr key={s.id} className={`border-b border-filet/60 ${s.id === siteId ? "bg-fond" : ""}`}>
                  <td className="py-2.5 pr-4">
                    <Link href={`/sites/${s.id}`} aria-current={s.id === siteId ? "page" : undefined} className="font-semibold hover:underline">{s.nom}</Link>
                    {s.principal && <span className="ml-2 rounded-full bg-indigo-50 px-2 py-0.5 text-[12px] font-semibold text-indigo-900">Site principal</span>}
                    {s.id === siteId && <span className="ml-2 text-[12px] text-encre-45">cette fiche</span>}
                    <span className="block break-all text-[13px] text-encre-45">{s.url.replace(/^https?:\/\//, "")}</span>
                  </td>
                  <td className="py-2.5 pr-4">{etat ? <span className={etat.classe}>{etat.texte}</span> : <span className="text-encre-45">Pas encore</span>}</td>
                  <td className="py-2.5 pr-4"><Link href={`/sites/${s.id}#securite`} aria-label={`Sécurité de ${s.nom}`}><Securite note={s.securite} /></Link></td>
                  <td className="py-2.5 pr-4">
                    {s.auditId ? <Link href={`/seo/${s.auditId}`} aria-label={`Audit SEO de ${s.nom}`}><PastilleNote valeur={s.seo} titre="Note SEO" /></Link> : <span className="text-encre-45">Pas encore</span>}
                  </td>
                  <td className="py-2.5">
                    {s.sslErreur ? <span className="font-semibold text-signal">À vérifier</span> : s.sslExpireLe ? `Jusqu'au ${formaterDate(s.sslExpireLe)}` : <span className="text-encre-45">Pas encore</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
