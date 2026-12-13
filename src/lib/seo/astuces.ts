/**
 * Pistes de correction propres au constructeur de pages du site (Divi ou Elementor), ajoutées sous la recommandation générale.
 * Les noms de menus peuvent varier un peu selon la version installée.
 */

export const CONSTRUCTEURS = ["Divi", "Elementor"] as const;
export type Constructeur = (typeof CONSTRUCTEURS)[number];

/** « Divi Builder », « divi », « Elementor Pro »… → constructeur reconnu, sinon null. */
export function reconnaitreConstructeur(texte: string | null | undefined): Constructeur | null {
  if (!texte) return null;
  if (/divi|extra\b/i.test(texte)) return "Divi";
  if (/elementor/i.test(texte)) return "Elementor";
  return null;
}

/** Repère Divi ou Elementor dans le code d'une page (classes et dossiers caractéristiques). */
export function detecterConstructeur(html: string): Constructeur | null {
  if (/\bet_pb_|\/themes\/Divi\/|\/plugins\/divi-builder\//i.test(html)) return "Divi";
  if (/\belementor-(?:element|section|widget|kit)|\/plugins\/elementor\//i.test(html)) return "Elementor";
  return null;
}

/** Réglages WordPress communs aux deux constructeurs. */
const WORDPRESS: Record<string, string> = {
  title: "Avec une extension SEO (Yoast, Rank Math ou SEOPress), le titre se règle dans le bloc SEO sous l'éditeur de chaque page ; un modèle par défaut se règle dans les réglages de l'extension.",
  meta_description: "Même endroit que le titre : champ « Méta description » de l'extension SEO, sous l'éditeur de chaque page.",
  sitemap: "Le sitemap est créé par l'extension SEO (ou par WordPress : /wp-sitemap.xml) ; l'activer dans ses réglages, puis le déclarer dans Google Search Console.",
  robots_txt: "Yoast, Rank Math et SEOPress permettent de modifier robots.txt depuis WordPress (outils de l'extension), sans FTP.",
  indexabilite: "Vérifier Réglages › Lecture : « Demander aux moteurs de recherche de ne pas indexer ce site » doit être décoché ; puis le réglage « noindex » de chaque page dans l'extension SEO.",
  canonical: "Les extensions SEO ajoutent la balise canonical automatiquement : en activer une suffit.",
  redirections: "Mettre à jour les liens dans les modules et le menu (Apparence › Menus) pour pointer directement vers la bonne adresse.",
  erreurs_http: "Créer une redirection 301 vers la bonne page avec l'extension « Redirection » (ou le module Redirections de Rank Math).",
  liens_casses: "Corriger le lien dans le module concerné, ou créer une redirection 301 avec l'extension « Redirection ».",
  structure_url: "Réglages › Permaliens › « Titre de la publication » ; l'identifiant d'une page se modifie dans ses réglages (champ « Slug »).",
  duplication: "Mettre les étiquettes, archives d'auteur et pages de pagination en « noindex » dans l'extension SEO ; supprimer ou réécrire les pages dupliquées par erreur.",
  temps_reponse: "Sur o2switch : activer l'extension LiteSpeed Cache (cache de page) et vérifier la version de PHP (8.2 ou plus) dans cPanel.",
  https: "cPanel › certificats Let's Encrypt (AutoSSL), puis Réglages › Général : les deux adresses en https.",
  images_optimisees: "LiteSpeed Cache › Optimisation d'images (WebP) ; exporter les visuels à la taille d'affichage (2 000 px maximum en pleine largeur).",
};

const PAR_CONSTRUCTEUR: Record<Constructeur, Record<string, string>> = {
  Divi: {
    title: "Pour la page d'accueil sans extension SEO : Divi › Options du thème › onglet SEO.",
    meta_description: "Pour la page d'accueil sans extension SEO : Divi › Options du thème › onglet SEO › méta description de la page d'accueil.",
    h1: "Dans le module de titre (ou d'en-tête plein écran) : onglet Conception › Texte du titre › « Niveau du titre » = H1, une seule fois par page. Dans un module Texte, choisir « Titre 1 » dans la liste des styles.",
    hierarchie: "Même réglage « Niveau du titre » dans l'onglet Conception de chaque module : H2 pour les sections, H3 pour les sous-parties, sans sauter de niveau.",
    images_alt: "Remplir le « Texte alternatif » dans Médias (Divi le reprend), ou dans les réglages du module Image (texte alternatif de l'image).",
    contenu: "Ajouter un module Texte sous les visuels : quelques paragraphes qui décrivent le service, la ville et les points forts.",
    maillage: "Ajouter des modules Bouton ou des liens dans les modules Texte vers les pages orphelines ; les ajouter au menu ou au pied de page (Divi › Constructeur de thèmes).",
    performance_generale: "Divi › Options du thème › Général › Performance : activer les options dynamiques (CSS, modules, icônes), le CSS critique, le report de jQuery et l'amélioration des polices Google. Ne pas activer en double les mêmes options dans LiteSpeed Cache.",
    core_web_vitals: "Éviter les sliders et vidéos en arrière-plan dans la première section ; image du haut de page légère (WebP, moins de 200 Ko). Options de performance de Divi activées.",
    temps_chargement: "Options de performance de Divi + cache LiteSpeed ; retirer les modules lourds en haut de page (slider, vidéo, compteur animé).",
    ressources_bloquantes: "Divi › Options du thème › Général › Performance : « CSS critique » et « Différer jQuery » activés ; dans LiteSpeed Cache, « Chargement JS différé » à tester page par page.",
    poids_pages: "Supprimer les sections masquées sur mobile (elles restent chargées), les modules inutilisés et les extensions inactives.",
    images_optimisees: "Les images de fond de section Divi ne sont pas redimensionnées : les exporter à la bonne taille et en WebP.",
    responsive: "Utiliser les réglages adaptatifs (icône téléphone / tablette) de chaque module pour les tailles de texte et les marges.",
  },
  Elementor: {
    h1: "Widget Titre › Contenu › « Balise HTML » = H1, une seule fois par page (le titre de la page affiché par le thème peut déjà être un H1 : le masquer ou changer l'un des deux).",
    hierarchie: "Même réglage « Balise HTML » dans chaque widget Titre : H2 pour les sections, H3 pour les sous-parties, sans sauter de niveau.",
    images_alt: "Remplir le « Texte alternatif » dans Médias : le widget Image d'Elementor le reprend automatiquement.",
    contenu: "Ajouter un widget Éditeur de texte sous les visuels : quelques paragraphes qui décrivent le service, la ville et les points forts.",
    maillage: "Ajouter des widgets Bouton ou des liens dans les textes vers les pages orphelines ; les ajouter au menu ou au pied de page.",
    performance_generale: "Elementor › Réglages › onglet Performance (et Fonctionnalités) : chargement optimisé du CSS et des ressources, polices Google chargées localement, chargement différé des images de fond. Remplacer les anciennes sections et colonnes par des Conteneurs.",
    core_web_vitals: "Éviter les sliders et vidéos en arrière-plan dans la première section ; image du haut de page légère (WebP, moins de 200 Ko) et non chargée en différé.",
    temps_chargement: "Options de performance d'Elementor + cache LiteSpeed ; limiter les widgets animés et les extensions d'add-ons Elementor.",
    ressources_bloquantes: "Elementor › Réglages › Performance : chargement optimisé du CSS ; polices d'icônes en ligne ; dans LiteSpeed Cache, « Chargement JS différé » à tester page par page.",
    poids_pages: "Supprimer les éléments masqués sur mobile (ils restent chargés), les add-ons Elementor inutilisés et les polices en trop.",
    responsive: "Utiliser le mode adaptatif d'Elementor (icônes ordinateur / tablette / mobile) pour les tailles de texte, les marges et les colonnes.",
  },
};

/** Piste propre au constructeur (ou réglage WordPress commun) pour un contrôle, si le site est fait avec Divi ou Elementor. */
export function astuce(code: string, constructeur: Constructeur | null): string | null {
  if (!constructeur) return null;
  const pistes = [PAR_CONSTRUCTEUR[constructeur][code], WORDPRESS[code]].filter(Boolean);
  return pistes.length ? pistes.join(" ") : null;
}
