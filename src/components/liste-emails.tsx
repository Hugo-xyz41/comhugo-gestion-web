import Link from "next/link";
import { Bot, PenLine } from "lucide-react";
import { natureEmail, type TonEtiquette } from "@/lib/emails/nature";
import { BadgeStatutEmail, Vide } from "@/components/page";
import type { Email } from "@/lib/metier/emails";
import { formaterHorodatage } from "@/lib/metier/validation";

const TONS: Record<TonEtiquette, string> = {
  prochaine: "bg-amber-100 text-amber-900 ring-amber-500/40",
  arrivee: "bg-signal text-white ring-signal",
  maj: "bg-emerald-100 text-emerald-800 ring-emerald-600/30",
  rappel: "bg-violet-100 text-violet-800 ring-violet-500/30",
  prospection: "bg-sky-100 text-sky-800 ring-sky-500/30",
  interne: "bg-fond text-encre-70 ring-filet",
  neutre: "bg-fond text-encre-70 ring-filet",
};

/** Liste d'e-mails : date d'envoi, destinataire, objet, client, statut. Utilisée sur la page « E-mails » et sur les fiches client. */
export function ListeEmails({ emails, avecClient = true, vide }: { emails: Email[]; avecClient?: boolean; vide: string }) {
  if (emails.length === 0) return <Vide>{vide}</Vide>;
  return (
    <ul className="divide-y divide-filet overflow-hidden rounded-3xl border border-filet bg-surface shadow-[0_2px_8px_rgb(17_0_32/0.06)]">
      {emails.map((e) => {
        const date = e.envoyeLe ?? e.tenteLe ?? e.creeLe;
        const redirige = e.envoyeA && e.envoyeA !== e.destinataire;
        const nature = natureEmail(e);
        return (
          <li key={e.id}>
            <Link href={`/emails/${e.id}`} className="grid gap-x-6 gap-y-1 px-5 py-4 transition hover:bg-fond/60 sm:px-7 md:grid-cols-[2.5rem_11rem_1fr_auto] md:items-center">
              <span title={nature.auto ? "Envoyé automatiquement" : "Envoyé par vous (clic)"} aria-label={nature.auto ? "Automatique" : "Manuel"}
                className={`hidden size-10 items-center justify-center rounded-xl md:inline-flex ${nature.auto ? "bg-encre text-white" : "bg-fond text-encre ring-1 ring-filet"}`}>
                {nature.auto ? <Bot aria-hidden="true" className="size-5" /> : <PenLine aria-hidden="true" className="size-5" />}
              </span>
              <span className="text-sm text-encre-70">
                <span className="block font-medium text-encre">{formaterHorodatage(date)}</span>
                <span className="text-[13px] text-encre-45">{e.envoyeLe ? "envoyé" : e.tenteLe ? "tentative" : "créé"}</span>
              </span>
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-2">
                  <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-bold md:hidden ${nature.auto ? "bg-encre text-white" : "bg-fond ring-1 ring-filet"}`}>
                    {nature.auto ? <Bot aria-hidden="true" className="size-3.5" /> : <PenLine aria-hidden="true" className="size-3.5" />}{nature.auto ? "Auto" : "Manuel"}
                  </span>
                  {nature.etiquette && <span className={`rounded-full px-2 py-0.5 text-[11.5px] font-bold ring-1 ${TONS[nature.ton]}`}>{nature.etiquette}</span>}
                </span>
                <span className="block truncate font-semibold">{e.objet}</span>
                <span className="block truncate text-sm text-encre-70">
                  À {e.nomDestinataire ? `${e.nomDestinataire} <${e.destinataire}>` : e.destinataire}
                  {redirige && <span className="text-encre-45"> · redirigé vers {e.envoyeA}</span>}
                  {avecClient && (e.clientNom || e.prospectNom) && <span className="text-encre-45"> · {e.clientNom ?? `${e.prospectNom} (prospect)`}</span>}
                </span>
              </span>
              <BadgeStatutEmail statut={e.statut} />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
