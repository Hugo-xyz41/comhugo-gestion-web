import Link from "next/link";
import { BadgeStatutEmail, Vide } from "@/components/page";
import { TYPES_EMAIL } from "@/lib/metier/libelles";
import type { Email } from "@/lib/metier/emails";
import { formaterHorodatage } from "@/lib/metier/validation";

/** Liste d'e-mails : date d'envoi, destinataire, objet, client, statut. Utilisée sur la page « E-mails » et sur les fiches client. */
export function ListeEmails({ emails, avecClient = true, vide }: { emails: Email[]; avecClient?: boolean; vide: string }) {
  if (emails.length === 0) return <Vide>{vide}</Vide>;
  return (
    <ul className="divide-y divide-filet overflow-hidden rounded-3xl border border-filet bg-surface shadow-[0_2px_8px_rgb(17_0_32/0.06)]">
      {emails.map((e) => {
        const date = e.envoyeLe ?? e.tenteLe ?? e.creeLe;
        const redirige = e.envoyeA && e.envoyeA !== e.destinataire;
        return (
          <li key={e.id}>
            <Link href={`/emails/${e.id}`} className="grid gap-x-6 gap-y-1 px-5 py-4 transition hover:bg-fond/60 sm:px-7 md:grid-cols-[11rem_1fr_auto] md:items-center">
              <span className="text-sm text-encre-70">
                <span className="block font-medium text-encre">{formaterHorodatage(date)}</span>
                <span className="text-[13px] text-encre-45">{e.envoyeLe ? "envoyé" : e.tenteLe ? "tentative" : "créé"}</span>
              </span>
              <span className="min-w-0">
                <span className="block truncate font-semibold">{e.objet}</span>
                <span className="block truncate text-sm text-encre-70">
                  À {e.nomDestinataire ? `${e.nomDestinataire} <${e.destinataire}>` : e.destinataire}
                  {redirige && <span className="text-encre-45"> · redirigé vers {e.envoyeA}</span>}
                  {avecClient && (e.clientNom || e.prospectNom) && <span className="text-encre-45"> · {e.clientNom ?? `${e.prospectNom} (prospect)`}</span>}
                  {e.type !== "libre" && <span className="text-encre-45"> · {TYPES_EMAIL[e.type]}</span>}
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
