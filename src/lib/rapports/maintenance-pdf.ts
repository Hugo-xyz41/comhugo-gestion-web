import { createElement, type ReactElement, type ReactNode } from "react";
import { Document, Image, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import { LOGO_PDF } from "@/lib/marque/logo-pdf";
import { COORDONNEES_DEFAUT, ligneCoordonnees, type Coordonnees } from "@/lib/metier/entreprise";
import type { DonneesRapport } from "@/lib/metier/rapport-maintenance";
import { texteSur } from "@/lib/seo/rapport-pdf";

/**
 * Rapport de maintenance en PDF, destiné au client (aux couleurs de Com'Hugo) : ce qui a été fait sur la période choisie.
 * Généré à la demande de Hugo, qui l'envoie lui-même : l'application n'envoie rien.
 */

const ENCRE = "#110020";
const SIGNAL = "#e5293a";
const VERT = "#008a20";
const ORANGE = "#d97706";
const GRIS = "#6f6679";
const FOND = "#f1eff5";

const s = StyleSheet.create({
  page: { paddingTop: 32, paddingBottom: 58, paddingHorizontal: 40, fontFamily: "Helvetica", fontSize: 10, color: ENCRE, lineHeight: 1.45 },
  bandeau: { backgroundColor: "#000000", color: "#ffffff", marginHorizontal: -40, marginTop: -32, paddingHorizontal: 40, paddingVertical: 22, marginBottom: 20, flexDirection: "row", alignItems: "center" },
  logo: { width: 78, height: 78, marginRight: 20 },
  filet: { width: 36, height: 3, backgroundColor: SIGNAL, marginTop: 6, marginBottom: 8 },
  surTitre: { fontFamily: "Helvetica-Bold", fontSize: 8.5, letterSpacing: 1.5, color: "#ffffff", lineHeight: 1.3 },
  titre: { fontFamily: "Helvetica-Bold", fontSize: 20, lineHeight: 1.25, color: "#ffffff" },
  sousTitre: { fontSize: 9.5, color: "#d9d2e3", marginTop: 3, lineHeight: 1.35 },
  h2: { fontFamily: "Helvetica-Bold", fontSize: 13, lineHeight: 1.3, marginTop: 16, marginBottom: 8, paddingBottom: 4, borderBottomWidth: 1.5, borderBottomColor: SIGNAL },
  tuiles: { flexDirection: "row", justifyContent: "space-between", marginBottom: 6 },
  tuile: { width: "23.5%", borderRadius: 6, paddingVertical: 10, paddingHorizontal: 6, alignItems: "center", color: "#ffffff" },
  tuileValeur: { fontFamily: "Helvetica-Bold", fontSize: 22, lineHeight: 1.15 },
  tuileLibelle: { fontSize: 8.5, marginTop: 3, lineHeight: 1.3, textAlign: "center" },
  encadre: { backgroundColor: FOND, borderRadius: 6, padding: 10, marginBottom: 8 },
  gras: { fontFamily: "Helvetica-Bold" },
  discret: { color: GRIS },
  ligne: { flexDirection: "row", marginBottom: 3 },
  puce: { width: 12, color: SIGNAL, fontFamily: "Helvetica-Bold" },
  chips: { flexDirection: "row", flexWrap: "wrap", marginTop: 4 },
  chip: { fontSize: 8.5, backgroundColor: "#ffffff", borderWidth: 0.75, borderColor: "#d6d0de", borderRadius: 4, paddingHorizontal: 5, paddingVertical: 2, marginRight: 4, marginBottom: 4 },
  pied: { position: "absolute", bottom: 18, left: 40, right: 40, flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", fontSize: 7.5, lineHeight: 1.35, color: GRIS, borderTopWidth: 0.5, borderTopColor: "#ddd8e4", paddingTop: 5 },
});

const h = createElement as unknown as (type: unknown, props: Record<string, unknown> | null, ...enfants: ReactNode[]) => ReactElement;
const T = (style: object | object[] | undefined, ...enfants: ReactNode[]) => h(Text, { style }, ...enfants.map((e) => (typeof e === "string" ? texteSur(e) : e)));
const V = (style: object | object[] | undefined, ...enfants: ReactNode[]) => h(View, { style }, ...enfants);
const H2 = (texte: string) => h(Text, { style: s.h2, minPresenceAhead: 80 }, texteSur(texte));

const DATE = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const DATE_COURTE = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });
const date = (iso: string) => DATE.format(new Date(`${iso}T00:00:00Z`));
const courte = (iso: string) => DATE_COURTE.format(new Date(`${iso}T00:00:00Z`));
const pluriel = (n: number, mot: string, motPluriel = `${mot}s`) => `${n} ${n > 1 ? motPluriel : mot}`;
const couleurNote = (n: number | null) => (n === null ? GRIS : n >= 80 ? VERT : n >= 50 ? ORANGE : SIGNAL);
const virgule = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 1 }).replace(/ | /g, " ");

function duree(minutes: number): string {
  if (minutes < 60) return pluriel(minutes, "minute");
  const heures = Math.floor(minutes / 60);
  const reste = minutes % 60;
  return `${pluriel(heures, "heure")}${reste ? ` ${reste} min` : ""}`;
}

function Tuile(valeur: string, libelle: string, couleur: string) {
  return V([s.tuile, { backgroundColor: couleur }], T(s.tuileValeur, valeur), T(s.tuileLibelle, libelle));
}

const Puce = (...enfants: ReactNode[]) => V(s.ligne, T(s.puce, "•"), T({ flex: 1 }, ...enfants));

function MisesAJour(d: DonneesRapport) {
  const n = d.misesAJour.length;
  return [
    H2("Mises à jour du site"),
    V(s.encadre,
      T(undefined, n
        ? `Sur la période, le site a été entièrement mis à jour ${n === 1 ? "1 fois" : `${n} fois`} : WordPress, thème et extensions, avec contrôle du bon fonctionnement.`
        : "Aucune mise à jour complète n'a été nécessaire ou enregistrée sur la période."),
      T(s.discret, `Sur les 3 derniers mois (du ${courte(d.misesAJour3Mois.debut)} au ${courte(d.misesAJour3Mois.fin)}) : ${d.misesAJour3Mois.nombre === 1 ? "1 mise à jour" : `${d.misesAJour3Mois.nombre} mises à jour`}.`),
      n ? V(s.chips, ...d.misesAJour.map((x) => T(s.chip, courte(x)))) : null,
    ),
  ];
}

function Surveillance(d: DonneesRapport) {
  const sv = d.surveillance;
  if (!sv) return [H2("Disponibilité et sécurité"), T(s.discret, "La surveillance automatique n'était pas encore en place sur cette période.")];
  return [
    H2("Disponibilité et sécurité"),
    V(s.encadre,
      T(undefined, T(s.gras, "Surveillance : "), `le site est contrôlé automatiquement toutes les 30 minutes${sv.depuis > d.periode.debut ? ` (depuis le ${date(sv.depuis)})` : ""}.`),
      Puce(T(s.gras, "Disponibilité : "), sv.disponibilite === null ? "non mesurée" : `${virgule(sv.disponibilite)} %`,
        sv.pannes ? ` - ${pluriel(sv.pannes, "interruption")} détectée${sv.pannes > 1 ? "s" : ""}, ${duree(sv.minutesPanne)} au total.` : " - aucune interruption détectée."),
      Puce(T(s.gras, "Sécurité : "), sv.securite
        ? `${pluriel(sv.securite, "alerte")} de sécurité examinée${sv.securite > 1 ? "s" : ""}${sv.securiteOuverte ? ` (${sv.securiteOuverte} en cours d'examen)` : ", toutes traitées"}.`
        : "aucun signe de piratage détecté (analyse chaque nuit : contenus suspects, scripts cachés, redirections)."),
    ),
  ];
}

function Technique(d: DonneesRapport) {
  const t = d.technique;
  if (!t) return [];
  const lignes: ReactNode[] = [];
  if (t.wordpress) lignes.push(Puce(T(s.gras, "WordPress : "), `version ${t.wordpress}`));
  if (t.php) lignes.push(Puce(T(s.gras, "PHP : "), `version ${t.php}`));
  if (t.extensions) lignes.push(Puce(T(s.gras, "Extensions : "), `${pluriel(t.extensions, "extension")} suivie${t.extensions > 1 ? "s" : ""}`,
    t.extensionsVerifiees ? `, dont ${t.extensionsAJour} sur ${t.extensionsVerifiees} vérifiée${t.extensionsVerifiees > 1 ? "s" : ""} à jour d'après wordpress.org` : ""));
  if (t.sslJusquau) lignes.push(Puce(T(s.gras, "Certificat de sécurité (https) : "), `valide jusqu'au ${date(t.sslJusquau)}`));
  if (t.sauvegardesAuto !== null) lignes.push(Puce(T(s.gras, "Sauvegardes automatiques : "), t.sauvegardesAuto ? "en place" : "non",
    t.sauvegardeVerifiee ? ` - dernière sauvegarde vérifiée le ${date(t.sauvegardeVerifiee)}` : ""));
  if (!lignes.length) return [];
  return [H2("État technique"), V(s.encadre, ...lignes, T([s.discret, { marginTop: 3, fontSize: 8.5 }], "État relevé à la date du rapport."))];
}

function Securite(d: DonneesRapport) {
  const x = d.securite;
  if (!x) return [];
  const couleur = x.note.startsWith("A") ? VERT : /^[BC]/.test(x.note) ? ORANGE : SIGNAL;
  return [
    H2("Sécurité de la configuration"),
    V([s.encadre, { flexDirection: "row", alignItems: "center" }],
      V({ width: 58, height: 58, borderRadius: 8, backgroundColor: couleur, alignItems: "center", justifyContent: "center", marginRight: 12 },
        T({ fontFamily: "Helvetica-Bold", fontSize: 24, color: "#ffffff", lineHeight: 1.1 }, x.note)),
      V({ flex: 1 },
        T(undefined, T(s.gras, `Note ${x.note} - score ${x.score}/100 : `), `${x.reussis} point${x.reussis > 1 ? "s" : ""} de sécurité réussi${x.reussis > 1 ? "s" : ""} sur ${x.total}.`),
        T(s.discret, `Analyse du ${date(x.analyseLe)} par Mozilla Observatory, l'outil gratuit de la fondation Mozilla (Firefox) : protections envoyées par le serveur aux navigateurs, HTTPS et cookies.`),
      ),
    ),
    x.points.length
      ? V({ marginBottom: 4 }, T(s.gras, "Protections pouvant être renforcées"), ...x.points.map((p) => Puce(p)))
      : T(undefined, "Toutes les protections contrôlées sont en place."),
  ];
}

function Seo(d: DonneesRapport) {
  const a = d.seo.audit;
  if (!a) return [H2("Référencement (SEO)"), T(s.discret, "Aucun audit SEO n'a encore été réalisé pour ce site.")];
  const p = d.seo.precedent;
  const cases = [["Note globale", a.notes.globale, p?.notes.globale], ["Technique", a.notes.technique, p?.notes.technique], ["Contenus", a.notes.editorial, p?.notes.editorial], ["Rapidité", a.notes.performance, p?.notes.performance]] as const;
  return [
    H2("Référencement (SEO)"),
    T([s.discret, { marginBottom: 6 }], `Audit du ${date(a.fin)} : ${pluriel(a.pages, "page")} analysée${a.pages > 1 ? "s" : ""}${d.seo.auditsPeriode > 1 ? ` (${d.seo.auditsPeriode} audits sur la période)` : ""}.`),
    V(s.tuiles, ...cases.map(([libelle, n, avant]) =>
      V([s.tuile, { backgroundColor: couleurNote(n) }],
        T(s.tuileValeur, n === null ? "-" : String(n)),
        T(s.tuileLibelle, `${libelle}${n === null ? "" : " /100"}`),
        avant !== null && avant !== undefined && n !== null ? T(s.tuileLibelle, n === avant ? "stable" : `${n > avant ? "+" : ""}${n - avant} depuis le ${courte(p!.fin)}`) : null))),
    T([s.discret, { textAlign: "center", marginBottom: 6 }], `Points corrects : ${a.comptes.correct}   ·   à améliorer : ${a.comptes.a_ameliorer}   ·   prioritaires : ${a.comptes.critique}`),
    a.pistes.length
      ? V(s.encadre, T(s.gras, "Pistes d'amélioration"), ...a.pistes.map((x) => Puce(x)))
      : T(undefined, "Tous les points contrôlés sont corrects."),
  ];
}

function Recherches(d: DonneesRapport) {
  const g = d.searchConsole;
  if (!g) return [];
  const entier = (n: number) => Math.round(n).toLocaleString("fr-FR").replace(/ | /g, " ");
  const evol = (avant: number, apres: number) => (avant === 0 ? "" : ` (${apres >= avant ? "+" : "-"}${Math.abs(Math.round(((apres - avant) / avant) * 100))} %)`);
  const t = g.totaux;
  const p = g.totauxPrecedents;
  return [
    H2("Visibilité sur Google"),
    V(s.encadre,
      T(undefined, T(s.gras, `Du ${courte(g.periode.debut)} au ${courte(g.periode.fin)} : `),
        `${entier(t.clics)} visites depuis Google${evol(p.clics, t.clics)}, ${entier(t.impressions)} apparitions dans les résultats${evol(p.impressions, t.impressions)}${t.position !== null ? `, position moyenne ${virgule(t.position)}` : ""}.`),
      T(s.discret, "Source : Google Search Console (28 derniers jours connus, comparés aux 28 jours précédents)."),
      g.requetes.length ? V({ marginTop: 4 }, T(s.gras, "Recherches qui amènent le plus de visiteurs"), ...g.requetes.slice(0, 5).map((r) => Puce(`« ${r.cle} » - ${entier(r.clics)} visite${r.clics > 1 ? "s" : ""}`))) : null,
    ),
  ];
}

export function documentMaintenance(d: DonneesRapport, c: Coordonnees = COORDONNEES_DEFAUT, genereLe = new Date()): ReactElement {
  const sv = d.surveillance;
  const note = d.seo.audit?.notes.globale ?? null;
  const n = d.misesAJour.length;
  const le = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Europe/Paris" }).format(genereLe);
  return h(Document, { title: texteSur(`Rapport de maintenance - ${d.site.nom} - ${d.periode.libelle}`), author: c.nom, creator: "COM'HUGO GESTION WEB", language: "fr" },
    h(Page, { size: "A4", style: s.page },
      V(s.bandeau,
        h(Image, { src: LOGO_PDF, style: s.logo }),
        V({ flex: 1 },
          T(s.surTitre, `${c.nom.toUpperCase()}  ·  RAPPORT DE MAINTENANCE`),
          V(s.filet),
          T(s.titre, d.site.nom),
          T(s.sousTitre, `${d.site.url}  ·  ${d.site.clientNom}`),
          T(s.sousTitre, `Période : ${d.periode.libelle} (du ${date(d.periode.debut)} au ${date(d.periode.fin)})${d.periode.enCours ? `, arrêtée au ${date(d.arrete)}` : ""}`),
        ),
      ),
      V(s.tuiles,
        Tuile(String(n), n > 1 ? "mises à jour sur la période" : "mise à jour sur la période", n ? VERT : GRIS),
        Tuile(String(d.misesAJour3Mois.nombre), d.misesAJour3Mois.nombre > 1 ? "mises à jour sur 3 mois" : "mise à jour sur 3 mois", d.misesAJour3Mois.nombre ? VERT : ORANGE),
        Tuile(sv?.disponibilite != null ? `${virgule(sv.disponibilite)} %` : "-", "disponibilité du site", sv?.disponibilite == null ? GRIS : sv.disponibilite >= 99.5 ? VERT : sv.disponibilite >= 98 ? ORANGE : SIGNAL),
        Tuile(note === null ? "-" : String(note), "note SEO /100", couleurNote(note)),
      ),
      ...MisesAJour(d),
      ...Surveillance(d),
      ...Technique(d),
      ...Securite(d),
      ...Seo(d),
      ...Recherches(d),
      d.contrat
        ? V({ marginTop: 6 },
            H2("Votre contrat de maintenance"),
            T(undefined, `${d.contrat.libelle}${d.contrat.formule ? ` - formule ${d.contrat.formule}` : ""}, du ${date(d.contrat.debut)} au ${date(d.contrat.echeance)}.${(d.contrat.sitesCouverts ?? 1) > 1 ? ` Ce contrat est commun aux ${d.contrat.sitesCouverts} sites de votre réseau WordPress.` : ""}`))
        : null,
      T([s.discret, { marginTop: 14, fontSize: 8.5 }], `Une question sur ce rapport ? ${c.responsable ? `${c.responsable}, ` : ""}${[c.telephone, c.email].filter(Boolean).join(" - ")}`),
      h(View, { style: s.pied, fixed: true },
        V({ flex: 1, paddingRight: 12 },
          T(s.gras, texteSur(`Rapport de maintenance ${d.site.nom} - édité le ${le}`)),
          T(undefined, texteSur(ligneCoordonnees(c))),
        ),
        h(Text, { render: ({ pageNumber, totalPages }: { pageNumber: number; totalPages: number }) => `Page ${pageNumber} / ${totalPages}` }),
      ),
    ),
  );
}

export async function genererRapportMaintenance(d: DonneesRapport, c: Coordonnees = COORDONNEES_DEFAUT, genereLe = new Date()): Promise<Buffer> {
  return renderToBuffer(documentMaintenance(d, c, genereLe) as Parameters<typeof renderToBuffer>[0]);
}
