import Link from "next/link";
import { CalendarX2, Globe, Mail, Phone, RefreshCw, User } from "lucide-react";
import type { ApercuClient } from "@/lib/metier/apercu-client";
import { formaterMontant } from "@/lib/metier/montants";
import { delaiTexte } from "@/lib/metier/renouvellements";
import { formaterDate } from "@/lib/metier/validation";

/**
 * Aperçu flottant du client à côté de l'e-mail en cours d'écriture : il suit le défilement sur grand écran.
 * Le contrat d'où vient l'e-mail (fiche du site) est mis en avant.
 */

const SURVEILLANCE: Record<string, { texte: string; classe: string }> = {
  en_ligne: { texte: "En ligne", classe: "bg-heberge-fond text-heberge" },
  lent: { texte: "Lent", classe: "bg-amber-100 text-amber-900" },
  hors_ligne: { texte: "Hors ligne", classe: "bg-signal text-white" },
};

export function ApercuClientFlottant({ apercu, periodeId, aujourdhui }: { apercu: ApercuClient; periodeId?: string | null; aujourdhui: string }) {
  const sites = [...apercu.sites].sort((a, b) => Number(b.contrats.some((c) => c.periodeId === periodeId)) - Number(a.contrats.some((c) => c.periodeId === periodeId)));
  return (
    <aside aria-label={`Aperçu du client ${apercu.nom}`}
      className="rounded-3xl bg-encre p-4 text-white shadow-[0_14px_40px_rgb(17_0_32/0.35)] ring-1 ring-black/30 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto">
      <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-white/60">Aperçu du client</p>
      <Link href={`/clients/${apercu.id}`} className="text-lg font-bold hover:underline">{apercu.nom}</Link>

      <ul className="mt-3 space-y-3">
        {sites.length === 0 && <li className="text-sm text-white/70">Aucun site enregistré.</li>}
        {sites.map((s) => {
          const surv = s.surveillance ? SURVEILLANCE[s.surveillance] : null;
          return (
            <li key={s.id} className="rounded-2xl bg-white p-3 text-encre">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <Link href={`/sites/${s.id}#maintenance`} className="block truncate font-bold hover:underline">{s.nom}</Link>
                  <a href={s.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 truncate text-[12.5px] text-encre-70 hover:underline">
                    <Globe aria-hidden="true" className="size-3 shrink-0" />{s.url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
                  </a>
                </div>
                {surv && <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${surv.classe}`}>{surv.texte}</span>}
              </div>
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-[12.5px]">
                {s.debut && (<><dt className="text-encre-45">{s.typeDebut === "reprise" ? "Repris le" : "Créé le"}</dt><dd>{formaterDate(s.debut)}</dd></>)}
                <dt className="flex items-center gap-1 text-encre-45"><RefreshCw aria-hidden="true" className="size-3" />Mise à jour</dt>
                <dd>{s.derniereMaj ? formaterDate(s.derniereMaj) : "aucune notée"}</dd>
              </dl>
              {s.contrats.length === 0 ? (
                <p className="mt-2 text-[12.5px] text-encre-45">{s.reseauNom ? `Maintenance commune avec ${s.reseauNom} (multisite).` : "Aucun contrat en cours."}</p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {s.contrats.map((c) => {
                    const actuel = c.periodeId === periodeId;
                    const urgent = !c.regle && (c.alerte || c.joursAvantEcheance <= 30);
                    return (
                      <li key={c.periodeId} className={`rounded-xl px-2.5 py-2 text-[12.5px] ${actuel ? "bg-signal/10 ring-2 ring-signal" : "bg-fond"}`}>
                        <p className="font-semibold">{c.libelle}{c.formule ? ` · ${c.formule}` : ""}</p>
                        <p className={`flex items-center gap-1 font-semibold ${c.regle ? "text-heberge" : urgent ? "text-signal" : "text-encre"}`}>
                          <CalendarX2 aria-hidden="true" className="size-3.5" />
                          Fin le {formaterDate(c.echeance)} · {delaiTexte(c.joursAvantEcheance)}
                        </p>
                        <p className="text-encre-70">{c.etape} · {formaterMontant(c.ttc)} TTC/an</p>
                        {actuel && <p className="mt-0.5 text-[11.5px] font-semibold text-signal">Contrat de cet e-mail</p>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ul>

      {apercu.contacts.length > 0 && (
        <div className="mt-3 space-y-1.5 text-[12.5px]">
          <p className="font-semibold text-white/80">Contacts</p>
          {apercu.contacts.map((c, i) => (
            <div key={i} className="rounded-xl bg-white/10 px-2.5 py-1.5">
              <p className="flex items-center gap-1 font-semibold"><User aria-hidden="true" className="size-3" />{c.nom}</p>
              {c.email && <p className="flex items-center gap-1 truncate text-white/80"><Mail aria-hidden="true" className="size-3 shrink-0" />{c.email}</p>}
              {c.telephone && <a href={`tel:${c.telephone.replace(/\s/g, "")}`} className="flex items-center gap-1 text-white/80 hover:underline"><Phone aria-hidden="true" className="size-3" />{c.telephone}</a>}
            </div>
          ))}
        </div>
      )}
      <p className="mt-3 text-[11.5px] text-white/50">Au {formaterDate(aujourdhui)}.</p>
    </aside>
  );
}
