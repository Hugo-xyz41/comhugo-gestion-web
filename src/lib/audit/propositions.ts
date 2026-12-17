import type { AnalysePage } from "@/lib/seo/html";
import { SEUILS } from "@/lib/seo/controles";
import { couper, suggererDescription, suggererTitre, sujet } from "@/lib/seo/suggestions";
import type { PageCollectee } from "./collecte";
import { telephoneInternational, type Coordonnees } from "./coherence";
import type { BlocDonnees, Optimisation, Positif, PropositionTitre } from "./contenu";
import { chemin } from "./controles";

/**
 * Propositions d'optimisation calculées à partir du contenu réel : titres et descriptions pour Google (avec la ville
 * pour le référencement local), et bloc de données structurées « établissement » rempli uniquement avec ce que dit le site.
 */

const TITRES_MAX = 20;
const sansAccents = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export type PageAnalysee = { adresse: string; analyse: AnalysePage };

const SEPARATEURS = /\s+[-|–—·:»]\s+/;
const GENERIQUE = /^(accueil|home|bienvenue|page d['’]accueil)\b/i;
const contient = (texte: string, mot: string) => sansAccents(texte).includes(sansAccents(mot));

/**
 * Titre proposé pour la page d'accueil : son sujet réel (le H1, ou à défaut la partie la plus parlante du titre
 * actuel plutôt que « Accueil »), la ville si aucun lieu n'est cité, puis le nom du site.
 * Renvoie null si le titre actuel convient déjà.
 */
export function titreAccueil(a: AnalysePage, adresse: string, nom: string | null, ville: string | null, aReprendre: boolean): string | null {
  let s = sujet(a, adresse, nom);
  if (!s || GENERIQUE.test(s)) {
    const morceaux = (a.titre ?? "").split(SEPARATEURS).map((x) => x.trim()).filter((x) => x && !GENERIQUE.test(x) && !(nom && sansAccents(x) === sansAccents(nom)));
    s = morceaux.sort((x, y) => y.length - x.length)[0] ?? s;
  }
  if (!s || GENERIQUE.test(s)) return null;
  const lieuCite = /\b(en|à|au|aux|sur|près de)\s+\p{Lu}/u.test(s) || (ville !== null && contient(s, ville));
  const sansLieu = ville !== null && !lieuCite && !contient(a.titre ?? "", ville);
  const generique = GENERIQUE.test(a.titre ?? "");
  if (!aReprendre && !sansLieu && !generique) return null;
  const base = sansLieu ? `${s} à ${ville}` : s;
  if (!nom || contient(base, nom)) return couper(base, 60);
  return `${couper(base, Math.max(30, 57 - nom.length))} | ${nom}`;
}

export function proposerTitres(pages: PageAnalysee[], nom: string | null, ville: string | null, accueil: string | null): PropositionTitre[] {
  const compter = (f: (a: AnalysePage) => string | null) => {
    const n = new Map<string, number>();
    for (const p of pages) {
      const v = f(p.analyse)?.toLowerCase();
      if (v) n.set(v, (n.get(v) ?? 0) + 1);
    }
    return n;
  };
  const titres = compter((a) => a.titre);
  const descriptions = compter((a) => a.description);
  const res: PropositionTitre[] = [];
  for (const p of pages) {
    const a = p.analyse;
    const t = a.titre;
    const d = a.description;
    const titreAReprendre = !t || t.length < SEUILS.titreMin || t.length > SEUILS.titreMax || (titres.get(t.toLowerCase()) ?? 0) > 1;
    const descAReprendre = !d || d.length < SEUILS.descriptionMin || d.length > SEUILS.descriptionMax || (descriptions.get(d.toLowerCase()) ?? 0) > 1;
    const nouveauTitre = p.adresse === accueil ? titreAccueil(a, p.adresse, nom, ville, titreAReprendre) : titreAReprendre ? suggererTitre(a, p.adresse, nom) : null;
    const nouvelleDesc = descAReprendre ? suggererDescription(a) : null;
    if (!nouveauTitre && !nouvelleDesc) continue;
    res.push({ page: chemin(p.adresse), cur: t ?? "", new: nouveauTitre ?? "", curd: d ?? "", newd: nouvelleDesc ?? "" });
    if (res.length >= TITRES_MAX) break;
  }
  return res;
}

const TYPES_LOCAUX = /LocalBusiness|Restaurant|Store|Hotel|Dentist|Physician|Attorney|AutoRepair|BeautySalon|HomeAndConstructionBusiness|ProfessionalService|FoodEstablishment|LodgingBusiness|MedicalBusiness|SportsActivityLocation|Bakery|CafeOrCoffeeShop|Plumber|Electrician|RoofingContractor|GeneralContractor|HairSalon|RealEstateAgent|TravelAgency|Winery|BarOrPub/;

/** Carte « données structurées » et bloc à coller, ou un point positif si l'établissement est déjà déclaré. */
export function proposerDonnees(e: { pages: PageCollectee[]; nom: string; origine: string; coord: Coordonnees; accueil: PageCollectee | null }): { seo: Optimisation[]; donnees: BlocDonnees[]; good: Positif[] } {
  const types = new Set(e.pages.flatMap((p) => p.donneesStructurees));
  if ([...types].some((t) => TYPES_LOCAUX.test(t)))
    return { seo: [], donnees: [], good: [{ title: "Établissement déclaré à Google", detail: `Données structurées présentes (${[...types].slice(0, 5).join(", ")}).` }] };

  const { coord } = e;
  const tel = coord.telephones[0]?.valeur;
  const adresse = coord.adresses[0];
  const email = coord.emails.find((x) => x.valeur.split("@")[1] === new URL(e.origine).hostname.replace(/^www\./, ""))?.valeur ?? coord.emails[0]?.valeur;
  const bloc: Record<string, unknown> = { "@context": "https://schema.org", "@type": "LocalBusiness", name: e.nom, url: `${new URL(e.origine).origin}/` };
  if (e.accueil?.ogImage) bloc.image = e.accueil.ogImage;
  if (tel) bloc.telephone = telephoneInternational(tel);
  if (email) bloc.email = email;
  if (adresse) bloc.address = { "@type": "PostalAddress", streetAddress: `${adresse.numero} ${adresse.rue}`, postalCode: adresse.codePostal, addressLocality: adresse.ville, addressCountry: "FR" };
  if (coord.reseaux.length) bloc.sameAs = coord.reseaux;

  const aVerifier: string[] = [];
  if (coord.telephones.length > 1) aVerifier.push(`plusieurs numéros sur le site, ${tel} retenu`);
  if (coord.adresses.length > 1) aVerifier.push(`plusieurs adresses sur le site, ${adresse.texte} retenue`);
  const utilisable = Boolean(tel || adresse);
  return {
    seo: [{
      id: "", impact: 3, effort: 1, titres: false, donnees: utilisable, blocks: [],
      title: "Déclarer l'entreprise à Google (données structurées)",
      why: types.size
        ? `Types déclarés aujourd'hui : ${[...types].slice(0, 6).join(", ")}, mais aucun « établissement » avec adresse et téléphone. Ces informations aident Google, les GPS et les assistants IA à présenter l'entreprise correctement.`
        : "Aucune donnée structurée sur le site. Un bloc « établissement » donne à Google, aux GPS et aux assistants IA le nom, l'adresse, le téléphone et les réseaux sociaux.",
      how: utilisable
        ? "Le bloc ci-dessous est rempli **uniquement avec les informations lues sur le site**. Remplacer `LocalBusiness` par le type exact si possible (`Restaurant`, `Bakery`, `Plumber`, `HairSalon`…), ajouter les horaires, puis le coller dans un module **Code** en bas de la page d'accueil et le tester sur **search.google.com/test/rich-results**."
        : "Le site n'affiche ni adresse ni téléphone lisibles : renseigner ces informations (extension SEO › réglages « Organisation / entreprise locale », ou bloc JSON-LD rédigé à la main), puis tester sur **search.google.com/test/rich-results**.",
    }],
    donnees: utilisable ? [{ label: e.nom.slice(0, 100), page: "/", code: `<script type="application/ld+json">\n${JSON.stringify(bloc, null, 2).replace(/</g, "\\u003c")}\n</script>`, note: aVerifier.join(" ; ") }] : [],
    good: [],
  };
}
