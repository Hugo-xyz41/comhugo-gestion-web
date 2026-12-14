import { createElement, type ReactElement, type ReactNode } from "react";
import { Document, Image, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import { LOGO_PDF } from "@/lib/marque/logo-pdf";
import { COORDONNEES_DEFAUT, ligneCoordonnees, type Coordonnees } from "@/lib/metier/entreprise";
import { PRIORITES, RUBRIQUES, SANS_INTERVENTION, type CleSansIntervention, type ContenuRapport, type Priorite, type Rubrique } from "@/lib/metier/rapport";
import { formaterDate } from "@/lib/metier/validation";
import { texteSur } from "@/lib/seo/rapport-pdf";

/** Rapport quotidien en PDF, aux couleurs de Com'Hugo (document de travail, pour Hugo). */

const ENCRE = "#110020";
const SIGNAL = "#e5293a";
const ORANGE = "#d97706";
const VERT = "#008a20";
const GRIS = "#6f6679";

const COULEUR: Record<Priorite, string> = { urgent: SIGNAL, a_prevoir: ORANGE };

const s = StyleSheet.create({
  page: { paddingTop: 32, paddingBottom: 58, paddingHorizontal: 40, fontFamily: "Helvetica", fontSize: 9.5, color: ENCRE, lineHeight: 1.45 },
  bandeau: { backgroundColor: "#000000", color: "#ffffff", marginHorizontal: -40, marginTop: -32, paddingHorizontal: 40, paddingVertical: 20, marginBottom: 18, flexDirection: "row", alignItems: "center" },
  logo: { width: 70, height: 70, marginRight: 20 },
  filet: { width: 36, height: 3, backgroundColor: SIGNAL, marginTop: 6, marginBottom: 8 },
  surTitre: { fontFamily: "Helvetica-Bold", fontSize: 8.5, letterSpacing: 1.5, color: "#ffffff", lineHeight: 1.3 },
  titre: { fontFamily: "Helvetica-Bold", fontSize: 19, lineHeight: 1.25, color: "#ffffff" },
  sousTitre: { fontSize: 9, color: "#d9d2e3", marginTop: 3, lineHeight: 1.35 },
  chiffres: { flexDirection: "row", justifyContent: "space-between", marginBottom: 6 },
  chiffre: { width: "23.5%", borderRadius: 6, paddingVertical: 9, paddingHorizontal: 4, alignItems: "center", color: "#ffffff" },
  valeur: { fontFamily: "Helvetica-Bold", fontSize: 22, lineHeight: 1.15 },
  libelle: { fontSize: 8.5, marginTop: 3, lineHeight: 1.3, textAlign: "center" },
  h2: { fontFamily: "Helvetica-Bold", fontSize: 13, lineHeight: 1.3, marginTop: 16, marginBottom: 6, paddingBottom: 4, borderBottomWidth: 1.5, borderBottomColor: SIGNAL },
  h3: { fontFamily: "Helvetica-Bold", fontSize: 10, lineHeight: 1.35, marginTop: 8, marginBottom: 4 },
  element: { marginBottom: 5, paddingLeft: 8, borderLeftWidth: 2 },
  gras: { fontFamily: "Helvetica-Bold" },
  detail: { fontSize: 8.5, lineHeight: 1.35, color: GRIS },
  discret: { color: GRIS, lineHeight: 1.4 },
  pied: { position: "absolute", bottom: 18, left: 40, right: 40, flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", fontSize: 7.5, lineHeight: 1.35, color: GRIS, borderTopWidth: 0.5, borderTopColor: "#ddd8e4", paddingTop: 5 },
});

const h = createElement as unknown as (type: unknown, props: Record<string, unknown> | null, ...enfants: ReactNode[]) => ReactElement;
const T = (style: object | object[] | undefined, ...enfants: ReactNode[]) =>
  h(Text, { style }, ...enfants.map((e) => (typeof e === "string" ? texteSur(e) : e)));
const V = (style: object | object[] | undefined, ...enfants: ReactNode[]) => h(View, { style }, ...enfants);
const H2 = (texte: string) => h(Text, { style: s.h2, minPresenceAhead: 70 }, texteSur(texte));
const H3 = (texte: string) => h(Text, { style: s.h3, minPresenceAhead: 40 }, texteSur(texte));

function Partie(c: ContenuRapport, priorite: Priorite): ReactNode[] {
  const liste = c.elements.filter((e) => e.priorite === priorite);
  const titre = priorite === "urgent" ? `Actions urgentes (${liste.length})` : `Actions à prévoir (${liste.length})`;
  if (!liste.length) return [H2(titre), T(s.discret, "Rien pour le moment.")];
  const blocs: ReactNode[] = [H2(titre)];
  for (const r of Object.keys(RUBRIQUES) as Rubrique[]) {
    const deLaRubrique = liste.filter((e) => e.rubrique === r);
    if (!deLaRubrique.length) continue;
    blocs.push(H3(`${RUBRIQUES[r]} (${deLaRubrique.length})`));
    for (const e of deLaRubrique)
      blocs.push(h(View, { style: [s.element, { borderLeftColor: COULEUR[priorite] }], wrap: false },
        T(s.gras, e.titre),
        T(s.detail, `${e.clientNom && !e.titre.includes(e.clientNom) ? `${e.clientNom} - ` : ""}${e.detail}`)));
  }
  return blocs;
}

export function documentRapportQuotidien(c: ContenuRapport, co: Coordonnees = COORDONNEES_DEFAUT): ReactElement {
  const genere = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Paris" }).format(new Date(c.genereLe));
  const cases: [string, number, string][] = [
    ["urgentes", c.chiffres.urgents, c.chiffres.urgents ? SIGNAL : VERT],
    ["à prévoir", c.chiffres.aPrevoir, c.chiffres.aPrevoir ? ORANGE : VERT],
    ["échéances sous 60 jours", c.chiffres.echeances60, ENCRE],
    ["rappels à valider", c.chiffres.aValider, c.chiffres.aValider ? SIGNAL : VERT],
  ];
  const sans = (Object.keys(SANS_INTERVENTION) as CleSansIntervention[]).filter((k) => c.sansIntervention[k].nombre > 0);
  return h(Document, { title: texteSur(`Rapport du ${formaterDate(c.jour)}`), author: co.nom, creator: "COM'HUGO GESTION WEB", language: "fr" },
    h(Page, { size: "A4", style: s.page },
      V(s.bandeau,
        h(Image, { src: LOGO_PDF, style: s.logo }),
        V({ flex: 1 },
          T(s.surTitre, `${co.nom.toUpperCase()}  ·  RAPPORT QUOTIDIEN`),
          V(s.filet),
          T(s.titre, `Rapport du ${formaterDate(c.jour)}`),
          T(s.sousTitre, `Calculé le ${genere}  ·  document de travail interne`),
        ),
      ),
      V(s.chiffres, ...cases.map(([libelle, n, couleur]) =>
        V([s.chiffre, { backgroundColor: couleur }], T(s.valeur, String(n)), T(s.libelle, libelle)))),
      ...Partie(c, "urgent"),
      ...Partie(c, "a_prevoir"),
      H2("Aucune intervention nécessaire"),
      ...(sans.length
        ? sans.map((k) => V({ marginBottom: 4 },
            T(s.gras, `${SANS_INTERVENTION[k]} : ${c.sansIntervention[k].nombre}`),
            c.sansIntervention[k].exemples.length
              ? T(s.detail, `${c.sansIntervention[k].exemples.join("  ·  ")}${c.sansIntervention[k].nombre > c.sansIntervention[k].exemples.length ? "  ·  …" : ""}`)
              : null))
        : [T(s.discret, "Rien à signaler.")]),
      T([s.discret, { marginTop: 12, fontSize: 8 }], `${PRIORITES.urgent} : rappels du jour, e-mails en erreur, échéances dépassées, dates limites dans 7 jours ou moins, renouvellements à confirmer dans 15 jours ou moins, relances en retard d'une semaine, alertes techniques urgentes. Ce rapport n'envoie aucun e-mail aux clients.`),
      h(View, { style: s.pied, fixed: true },
        V({ flex: 1, paddingRight: 12 },
          T(s.gras, `Rapport du ${formaterDate(c.jour)} - document interne`),
          T(undefined, ligneCoordonnees(co)),
        ),
        h(Text, { render: ({ pageNumber, totalPages }: { pageNumber: number; totalPages: number }) => `Page ${pageNumber} / ${totalPages}` }),
      ),
    ),
  );
}

export async function genererRapportQuotidien(c: ContenuRapport, co: Coordonnees = COORDONNEES_DEFAUT): Promise<Buffer> {
  return renderToBuffer(documentRapportQuotidien(c, co) as Parameters<typeof renderToBuffer>[0]);
}
