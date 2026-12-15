import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BoutonRapport } from "@/components/fiches/formulaire-rapport";
import { Bandeau, Carte, LienBouton, TitrePage } from "@/components/page";
import { ChiffresRapport, FiltresElements, ListeElements, lireFiltres, SansIntervention, TitrePriorite } from "@/components/rapport";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { aujourdhuiParis } from "@/lib/metier/dates";
import { STATUTS_EMAIL } from "@/lib/metier/libelles";
import { filtrerElements, lireRapport, rapportsVoisins } from "@/lib/metier/rapport";
import { formaterDate, formaterHorodatage } from "@/lib/metier/validation";
import { actionActualiserRapport, actionEnvoyerResume } from "../actions";

type Proprietes = { params: Promise<{ jour: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Proprietes): Promise<Metadata> {
  const { jour } = await params;
  return { title: `Rapport du ${formaterDate(jour) || jour}` };
}

export default async function PageRapport({ params, searchParams }: Proprietes) {
  await exigerSession();
  const { jour } = await params;
  const rapport = await lireRapport(db(), jour);
  if (!rapport) notFound();
  const [voisins, parametres] = await Promise.all([rapportsVoisins(db(), jour), searchParams]);
  const filtres = lireFiltres(parametres);
  const c = rapport.contenu;
  const elements = filtrerElements(c.elements, filtres);
  const urgents = elements.filter((e) => e.priorite === "urgent");
  const aPrevoir = elements.filter((e) => e.priorite === "a_prevoir");
  const estDuJour = jour === aujourdhuiParis();
  const filtre = Object.values(filtres).some(Boolean);

  return (
    <>
      <TitrePage
        titre={`Rapport du ${formaterDate(jour)}`}
        fil={[{ href: "/rapports", libelle: "Rapports" }]}
        actions={
          <>
            <LienBouton href={`/rapports/${jour}/pdf`} variante="secondaire">Télécharger le PDF</LienBouton>
            {estDuJour && <BoutonRapport action={actionActualiserRapport} enCours="Calcul…">Actualiser</BoutonRapport>}
          </>
        }
      >
        Calculé le {formaterHorodatage(new Date(c.genereLe))}
        {rapport.planifie ? "" : " (à la main)"}. {estDuJour ? "" : "Rapport figé tel qu'il était ce jour-là ; les liens mènent aux fiches telles qu'elles sont aujourd'hui."}
      </TitrePage>

      <Bandeau ton="teinte" className="-mt-8 sm:-mt-10">
      <nav className="mb-5 flex flex-wrap items-center justify-between gap-3 text-sm" aria-label="Autres rapports">
        {voisins.precedent ? <Link href={`/rapports/${voisins.precedent}`} className="text-encre-70 underline decoration-filet underline-offset-4 hover:text-encre">← {formaterDate(voisins.precedent)}</Link> : <span />}
        {voisins.suivant ? <Link href={`/rapports/${voisins.suivant}`} className="text-encre-70 underline decoration-filet underline-offset-4 hover:text-encre">{formaterDate(voisins.suivant)} →</Link> : <span />}
      </nav>

        <div className="space-y-5">
          <ChiffresRapport c={c} />
          <FiltresElements elements={c.elements} valeurs={filtres} action={`/rapports/${jour}`} />
          {filtre && <p className="text-sm text-encre-70">{elements.length} action{elements.length > 1 ? "s" : ""} sur {c.elements.length} correspondent aux filtres.</p>}
        </div>
      </Bandeau>

      <div className="mt-8 space-y-8">
        <div className="grid items-start gap-8 2xl:grid-cols-2">

        <section>
          <TitrePriorite priorite="urgent" nombre={urgents.length} />
          <ListeElements elements={urgents} vide={filtre ? "Aucune action urgente pour ces filtres." : "Aucune action urgente."} />
        </section>
        <section>
          <TitrePriorite priorite="a_prevoir" nombre={aPrevoir.length} />
          <ListeElements elements={aPrevoir} vide={filtre ? "Aucune action à prévoir pour ces filtres." : "Aucune action à prévoir."} />
        </section>
        </div>

        <div className="grid items-start gap-8 xl:grid-cols-2">

        <Carte titre="Aucune intervention nécessaire">
          <SansIntervention c={c} />
        </Carte>

        <Carte titre="Résumé par e-mail">
          <div className="space-y-4 text-sm leading-relaxed text-encre-70">
            <p>
              {rapport.emailId && rapport.emailStatut ? (
                <>
                  Résumé : <strong className="text-encre">{STATUTS_EMAIL[rapport.emailStatut].toLowerCase()}</strong>
                  {rapport.emailEnvoyeA ? ` à ${rapport.emailEnvoyeA}` : ""}.{" "}
                  <Link href={`/emails/${rapport.emailId}`} className="font-semibold text-encre underline decoration-signal underline-offset-4">Voir l&apos;e-mail</Link>
                </>
              ) : (
                rapport.emailNote ?? "Aucun résumé envoyé pour ce rapport."
              )}
            </p>
            {rapport.emailNote && rapport.emailId && <p className="text-signal">{rapport.emailNote}</p>}
            <BoutonRapport action={actionEnvoyerResume.bind(null, jour)} enCours="Envoi…" variante="discret">M&apos;envoyer ce résumé</BoutonRapport>
            <p className="text-[13px] text-encre-45">Le résumé part uniquement à votre adresse (réglée dans Règles). En préproduction, il part à l&apos;adresse de test.</p>
          </div>
        </Carte>
        </div>
      </div>
    </>
  );
}
