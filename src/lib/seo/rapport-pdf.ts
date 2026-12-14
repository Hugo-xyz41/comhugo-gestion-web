import { createElement, type ReactElement, type ReactNode } from "react";
import type { DonneesSearchConsole } from "@/lib/google/search-console";
import { Document, Image, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import { COORDONNEES_DEFAUT, ligneCoordonnees, type Coordonnees } from "@/lib/metier/entreprise";
import type { AuditComplet } from "@/lib/metier/seo";
import { LOGO_PDF } from "@/lib/marque/logo-pdf";
import { astuce } from "./astuces";
import { cheminCourt } from "./suggestions";
import { LIBELLES_CATEGORIE, LIBELLES_NIVEAU, type Categorie, type Niveau } from "./controles";

/**
 * Rapport d'audit SEO en PDF, aux couleurs de Com'Hugo (document de travail, pour Hugo).
 * Polices standard du PDF (Helvetica) : les quelques caractères qu'elles ne savent pas afficher sont remplacés.
 */

const ENCRE = "#110020";
const SIGNAL = "#e5293a";
const VERT = "#008a20";
const ORANGE = "#d97706";
const GRIS = "#6f6679";
const FOND = "#f1eff5";

const COULEURS_NIVEAU: Record<Niveau, string> = { critique: SIGNAL, a_ameliorer: ORANGE, correct: VERT, non_verifie: GRIS };
const ORDRE: Niveau[] = ["critique", "a_ameliorer", "non_verifie", "correct"];

/** Caractères hors de l'alphabet des polices standard du PDF → équivalents sûrs. */
export function texteSur(t: string): string {
  return t
    .replace(/[→⇒]/g, "->")
    .replace(/[≥]/g, ">=")
    .replace(/[≤]/g, "<=")
    .replace(/[  ]/g, " ")
    .replace(/[^\u0000-ÿ€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]/g, "");
}

const couleurNote = (n: number | null) => (n === null ? GRIS : n >= 80 ? VERT : n >= 50 ? ORANGE : SIGNAL);
const date = (d: Date | null) => (d ? new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Paris" }).format(d) : "");

const s = StyleSheet.create({
  // Interlignage fixé en points sur chaque style : la valeur héritée de la page provoquait des chevauchements sur les grands textes.
  page: { paddingTop: 32, paddingBottom: 58, paddingHorizontal: 40, fontFamily: "Helvetica", fontSize: 9.5, color: ENCRE, lineHeight: 1.45 },
  bandeau: { backgroundColor: "#000000", color: "#ffffff", marginHorizontal: -40, marginTop: -32, paddingHorizontal: 40, paddingVertical: 20, marginBottom: 20, flexDirection: "row", alignItems: "center" },
  logo: { width: 78, height: 78, marginRight: 20 },
  filet: { width: 36, height: 3, backgroundColor: SIGNAL, marginTop: 6, marginBottom: 8 },
  surTitre: { fontFamily: "Helvetica-Bold", fontSize: 8.5, letterSpacing: 1.5, color: "#ffffff", lineHeight: 1.3 },
  titre: { fontFamily: "Helvetica-Bold", fontSize: 19, lineHeight: 1.25, color: "#ffffff" },
  sousTitre: { fontSize: 9, color: "#d9d2e3", marginTop: 3, lineHeight: 1.35 },
  h2: { fontFamily: "Helvetica-Bold", fontSize: 13, lineHeight: 1.3, marginTop: 16, marginBottom: 8, paddingBottom: 4, borderBottomWidth: 1.5, borderBottomColor: SIGNAL },
  notes: { flexDirection: "row", justifyContent: "space-between", marginBottom: 10 },
  note: { width: "23.5%", borderRadius: 6, paddingVertical: 10, paddingHorizontal: 4, alignItems: "center", color: "#ffffff" },
  noteValeur: { fontFamily: "Helvetica-Bold", fontSize: 24, lineHeight: 1.15 },
  noteLibelle: { fontSize: 8.5, marginTop: 3, lineHeight: 1.3, textAlign: "center" },
  ligne: { flexDirection: "row", marginBottom: 3 },
  pastille: { fontFamily: "Helvetica-Bold", fontSize: 7.5, color: "#ffffff", paddingHorizontal: 5, paddingVertical: 1.5, borderRadius: 3, marginRight: 6 },
  constat: { marginBottom: 9, paddingBottom: 7, borderBottomWidth: 0.5, borderBottomColor: "#ddd8e4" },
  gras: { fontFamily: "Helvetica-Bold" },
  discret: { color: GRIS },
  encadre: { backgroundColor: FOND, borderRadius: 6, padding: 10, marginBottom: 8 },
  pied: { position: "absolute", bottom: 18, left: 40, right: 40, flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", fontSize: 7.5, lineHeight: 1.35, color: GRIS, borderTopWidth: 0.5, borderTopColor: "#ddd8e4", paddingTop: 5 },
  cellule: { paddingVertical: 2.5, paddingRight: 4 },
});

/** createElement sans contrôle des propriétés (les types de @react-pdf ne se prêtent pas aux appels génériques). */
const h = createElement as unknown as (type: unknown, props: Record<string, unknown> | null, ...enfants: ReactNode[]) => ReactElement;

const T = (style: object | object[] | undefined, ...enfants: ReactNode[]) =>
  h(Text, { style }, ...enfants.map((e) => (typeof e === "string" ? texteSur(e) : e)));
/** Titre de section : jamais seul en bas de page (au moins 90 points de contenu à sa suite). */
const H2 = (extra: object | undefined, texte: string) => h(Text, { style: [s.h2, extra ?? {}], minPresenceAhead: 90 }, texteSur(texte));
const V = (style: object | object[] | undefined, ...enfants: ReactNode[]) => h(View, { style }, ...enfants);

function Pastille(niveau: Niveau) {
  return T([s.pastille, { backgroundColor: COULEURS_NIVEAU[niveau] }], LIBELLES_NIVEAU[niveau].toUpperCase());
}

function Notes(a: AuditComplet) {
  const cases = [["Note globale", a.notes.globale], ["Technique", a.notes.technique], ["Éditorial", a.notes.editorial], ["Performance", a.notes.performance]] as const;
  const p = a.precedent?.notes;
  const avant = [p?.globale, p?.technique, p?.editorial, p?.performance];
  return V(s.notes, ...cases.map(([libelle, n], i) =>
    V([s.note, { backgroundColor: couleurNote(n) }],
      T(s.noteValeur, n === null ? "N. V." : String(n)),
      T(s.noteLibelle, `${libelle}${n === null ? " (non vérifiée)" : " /100"}`),
      avant[i] !== null && avant[i] !== undefined && n !== null ? T(s.noteLibelle, `précédent : ${avant[i]}`) : null,
    )));
}

function Pagespeed(a: AuditComplet) {
  const m = a.pagespeed;
  if (!m) return T(s.discret, `Non vérifié : ${a.erreur?.replace(/^Google PageSpeed : /, "") ?? "aucune clé Google PageSpeed lors de l'audit"}.`);
  const sec = (ms: number | null) => (ms === null ? "-" : `${(ms / 1000).toFixed(1).replace(".", ",")} s`);
  const t = m.terrain;
  return h(View, { style: s.encadre, wrap: false },
    T(undefined, T(s.gras, "Laboratoire (mobile) : "), `note ${m.note ?? "-"}/100 · premier affichage ${sec(m.labo.fcpMs)} · LCP ${sec(m.labo.lcpMs)} · TBT ${m.labo.tbtMs === null ? "-" : `${Math.round(m.labo.tbtMs)} ms`} · CLS ${m.labo.cls === null ? "-" : m.labo.cls.toFixed(2).replace(".", ",")}`),
    T(undefined, T(s.gras, "Vrais visiteurs (28 jours) : "), t
      ? `LCP ${t.lcpMs ? `${sec(t.lcpMs.valeur)} (${t.lcpMs.categorie ?? "-"})` : "-"} · INP ${t.inpMs ? `${Math.round(t.inpMs.valeur)} ms (${t.inpMs.categorie ?? "-"})` : "-"} · CLS ${t.cls ? `${t.cls.valeur.toFixed(2).replace(".", ",")} (${t.cls.categorie ?? "-"})` : "-"} · ${t.source === "page" ? "cette page" : "tout le site"}`
      : "non vérifié (pas assez de visites réelles connues de Google)"),
  );
}

/** Google Search Console : recherches sur 28 jours (et évolution), principales requêtes, sitemaps. */
function SearchConsole(g: DonneesSearchConsole) {
  const entier = (n: number) => Math.round(n).toLocaleString("fr-FR").replace(/\u202f|\u00a0/g, " ");
  const pct = (v: number | null) => (v === null ? "-" : `${(v * 100).toFixed(1).replace(".", ",")} %`);
  const pos = (v: number | null) => (v === null ? "-" : v.toFixed(1).replace(".", ","));
  const evol = (avant: number, apres: number) => (avant === 0 ? "" : ` (${apres >= avant ? "+" : "-"}${Math.abs(Math.round(((apres - avant) / avant) * 100))} %)`);
  const jour = (iso: string) => iso.split("-").reverse().join("/");
  const t = g.totaux;
  const p = g.totauxPrecedents;
  return [
    V(s.encadre,
      T(undefined, T(s.gras, `Du ${jour(g.periode.debut)} au ${jour(g.periode.fin)} : `),
        `${entier(t.clics)} clics${evol(p.clics, t.clics)} · ${entier(t.impressions)} impressions${evol(p.impressions, t.impressions)} · taux de clic ${pct(t.ctr)} · position moyenne ${pos(t.position)}${p.position !== null && t.position !== null ? ` (avant : ${pos(p.position)})` : ""}`),
      T(s.discret, `Évolutions par rapport aux 28 jours précédents. Propriété : ${g.propriete}.`),
    ),
    g.requetes.length
      ? V({ marginBottom: 6 },
          T(s.gras, "Principales requêtes"),
          ...g.requetes.slice(0, 10).map((r, i) => T({ fontSize: 8.5, lineHeight: 1.4 }, `${i + 1}. ${r.cle} - ${entier(r.clics)} clics, ${entier(r.impressions)} impressions, position ${pos(r.position)}`)))
      : T(s.discret, "Aucune requête sur la période."),
    V({ marginBottom: 6 },
      T(s.gras, "Sitemaps"),
      g.sitemaps.length
        ? V(undefined, ...g.sitemaps.map((m) => T({ fontSize: 8.5, lineHeight: 1.4 },
            `${m.adresse} - ${m.erreurs ? `${m.erreurs} erreur(s), ` : ""}${m.avertissements ? `${m.avertissements} avertissement(s), ` : ""}${m.luLe ? `lu par Google le ${jour(m.luLe)}` : m.enAttente ? "en attente de lecture" : "jamais lu"}`)))
        : T({ fontSize: 8.5, color: COULEURS_NIVEAU.a_ameliorer }, "Aucun sitemap déclaré dans la Search Console."),
    ),
  ];
}

function Constats(a: AuditComplet, cat: Categorie) {
  const liste = a.constats.filter((k) => k.categorie === cat).sort((x, y) => ORDRE.indexOf(x.niveau) - ORDRE.indexOf(y.niveau));
  return [
    H2(undefined, `${LIBELLES_CATEGORIE[cat]} - ${a.notes[cat] === null ? "non vérifié" : `${a.notes[cat]}/100`}`),
    ...liste.map((k) => {
      const avant = a.niveauxPrecedents[k.code];
      return V({ ...s.constat },
        V([s.ligne, { alignItems: "center" }], Pastille(k.niveau), T(s.gras, k.titre),
          avant && avant !== k.niveau ? T([s.discret, { marginLeft: 6 }], `(avant : ${LIBELLES_NIVEAU[avant].toLowerCase()})`) : null),
        T(undefined, k.detail),
        k.recommandation ? T(undefined, T(s.gras, "À faire : "), k.recommandation) : null,
        k.niveau !== "correct" && k.niveau !== "non_verifie" && astuce(k.code, a.constructeur)
          ? T(undefined, T(s.gras, `Avec ${a.constructeur} : `), astuce(k.code, a.constructeur)!) : null,
        k.elements.length
          ? V({ marginTop: 4, paddingLeft: 8, borderLeftWidth: 2, borderLeftColor: COULEURS_NIVEAU[k.niveau] },
              ...k.elements.slice(0, 30).map((x) => V({ marginBottom: 3.5 },
                T([s.gras, { fontSize: 8, lineHeight: 1.35 }], cheminCourt(x.page)),
                T({ fontSize: 8, lineHeight: 1.35, color: GRIS }, x.constat),
                x.correctif ? T({ fontSize: 8, lineHeight: 1.35 }, T(s.gras, "Correctif : "), x.correctif) : null,
              )),
              k.elements.length > 30 ? T([s.discret, { fontSize: 8 }], `… et ${k.elements.length - 30} autre(s) : voir l'audit dans l'application.`) : null)
          : k.pages.length ? T([s.discret, { fontSize: 8 }], `${k.pages.slice(0, 8).join("  ·  ")}${k.pages.length > 8 ? `  ·  et ${k.pages.length - 8} autre(s)` : ""}`) : null,
      );
    }),
  ];
}

function TableauPages(a: AuditComplet) {
  const col = [{ w: "52%", t: "Adresse" }, { w: "8%", t: "Code" }, { w: "10%", t: "Réponse" }, { w: "8%", t: "Mots" }, { w: "6%", t: "H1" }, { w: "10%", t: "Img sans ALT" }, { w: "6%", t: "Index" }];
  const ligne = (valeurs: string[], entete = false) =>
    V({ flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#ddd8e4" }, ...valeurs.map((v, i) => T([s.cellule, { width: col[i].w, fontSize: 7.5, lineHeight: 1.3 }, entete ? s.gras : {}], v)));
  return [
    ligne(col.map((c) => c.t), true),
    ...a.pagesLues.map((p) => ligne([
      p.url.length > 95 ? `${p.url.slice(0, 92)}...` : p.url, String(p.statut ?? "-"), p.dureeMs === null ? "-" : `${p.dureeMs} ms`, String(p.mots ?? "-"),
      String(p.h1 ?? "-"), p.images === null ? "-" : `${p.imagesSansAlt}/${p.images}`, p.indexable === null ? "-" : p.indexable ? "oui" : "non",
    ])),
  ];
}

export function documentRapport(a: AuditComplet, c: Coordonnees = COORDONNEES_DEFAUT, gsc: DonneesSearchConsole | null = null): ReactElement {
  const corrections = a.constats.filter((k) => k.niveau === "critique" || k.niveau === "a_ameliorer").sort((x, y) => ORDRE.indexOf(x.niveau) - ORDRE.indexOf(y.niveau));
  const compte = (n: Niveau) => a.constats.filter((k) => k.niveau === n).length;
  return h(Document, { title: texteSur(`Audit SEO - ${a.site.nom}`), author: "Com'Hugo", creator: "COM'HUGO GESTION WEB", language: "fr" },
    h(Page, { size: "A4", style: s.page },
      V(s.bandeau,
        h(Image, { src: LOGO_PDF, style: s.logo }),
        V({ flex: 1 },
        T(s.surTitre, `${c.nom.toUpperCase()}  ·  AUDIT SEO`),
        V(s.filet),
        T(s.titre, a.site.nom),
        T(s.sousTitre, `${a.adresse}  ·  ${a.site.clientNom}`),
        T(s.sousTitre, `Audit du ${date(a.fin)}  ·  ${a.pages} adresse(s) lue(s)  ·  ${a.declenchement === "campagne" ? "campagne automatique" : "lancé à la main"}${a.constructeur ? `  ·  site ${a.constructeur}` : ""}  ·  document de travail interne`),
        ),
      ),
      Notes(a),
      T([s.discret, { textAlign: "center", marginBottom: 6 }], ORDRE.map((n) => `${LIBELLES_NIVEAU[n]} : ${compte(n)}`).join("   ·   ")),
      a.precedent ? T([s.discret, { textAlign: "center" }], `Comparaison avec l'audit du ${date(a.precedent.fin ?? a.precedent.demandeLe)}.`) : null,

      H2(undefined, `Corrections à effectuer (${corrections.length})`),
      corrections.length === 0
        ? T(undefined, "Aucune correction : tous les points vérifiés sont corrects.")
        : V(undefined, ...corrections.map((k, i) =>
            V([s.ligne, { marginBottom: 5 }],
              T([s.gras, { width: 18, color: COULEURS_NIVEAU[k.niveau] }], `${i + 1}.`),
              V({ flex: 1 },
                T(s.gras, `${k.titre}  `, T([s.discret, { fontFamily: "Helvetica" }], `${LIBELLES_CATEGORIE[k.categorie]} · ${LIBELLES_NIVEAU[k.niveau]}`)),
                T(undefined, k.recommandation ?? ""),
                astuce(k.code, a.constructeur) ? T(s.discret, `Avec ${a.constructeur} : ${astuce(k.code, a.constructeur)}`) : null,
              )))),

      H2(undefined, "Mesures Google PageSpeed"),
      Pagespeed(a),

      ...(gsc ? [H2(undefined, "Recherches Google (Search Console, 28 jours)"), ...SearchConsole(gsc)] : []),

      ...Constats(a, "technique"),
      ...Constats(a, "editorial"),
      ...Constats(a, "performance"),

      H2({ marginTop: 18 }, `Annexe : adresses lues (${a.pagesLues.length})`),
      ...TableauPages(a),

      T([s.discret, { marginTop: 12, fontSize: 8 }],
        "Méthode : pages lues une par une (une par seconde au plus), en respectant robots.txt ; un point qui n'a pas pu être contrôlé est « non vérifié » et n'entre pas dans les notes. Notes : correct = 1, à améliorer = 1/2, critique = 0, pondérés ; note globale = technique 40 %, éditorial 35 %, performance 25 %."),

      h(View, { style: s.pied, fixed: true },
        V({ flex: 1, paddingRight: 12 },
          T(s.gras, texteSur(`Audit SEO ${a.site.nom} - document interne`)),
          T(undefined, texteSur(ligneCoordonnees(c))),
        ),
        h(Text, { render: ({ pageNumber, totalPages }: { pageNumber: number; totalPages: number }) => `Page ${pageNumber} / ${totalPages}` }),
      ),
    ),
  );
}

export async function genererRapport(a: AuditComplet, c: Coordonnees = COORDONNEES_DEFAUT, gsc: DonneesSearchConsole | null = null): Promise<Buffer> {
  return renderToBuffer(documentRapport(a, c, gsc) as Parameters<typeof renderToBuffer>[0]);
}
