import {
  Route,
  Activity,
  Archive,
  ArchiveRestore,
  BadgeCheck,
  Ban,
  BellRing,
  CalendarDays,
  CalendarPlus,
  ChartNoAxesColumn,
  Check,
  CircleCheckBig,
  ClipboardPaste,
  Clock,
  Contact,
  Copy,
  Download,
  Euro,
  Eye,
  FilePen,
  FileText,
  Forward,
  Globe,
  History,
  House,
  ImagePlus,
  KeyRound,
  LayoutGrid,
  Layers,
  ListChecks,
  LogOut,
  Mail,
  MailPlus,
  Package,
  Pencil,
  PenLine,
  Plus,
  Puzzle,
  Radar,
  RefreshCw,
  RotateCcw,
  Save,
  Scale,
  ScanSearch,
  Search,
  Send,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Target,
  Trash2,
  TriangleAlert,
  Undo2,
  Upload,
  UserPlus,
  UserRoundX,
  Users,
  Wrench,
  X,
  type LucideIcon,
} from "lucide-react";

/**
 * Pictogrammes de l'application (jeu d'icônes libre « Lucide », licence ISC).
 * Les boutons et les cartes reçoivent automatiquement une icône d'après leur texte ; on peut aussi en imposer une.
 */

export type Icone = LucideIcon;

export const ICONES = {
  accueil: House, clients: Users, sites: Globe, technique: Wrench, prestations: Layers, rappels: BellRing, emails: Mail,
  prospection: Target, calendrier: CalendarDays, formules: Package, regles: Scale, signature: PenLine, securite: ShieldCheck,
  deconnexion: LogOut, fiches: LayoutGrid, horloge: Clock, euro: Euro, alerte: TriangleAlert, extension: Puzzle, logo: ImagePlus,
  recherche: Search, statistiques: ChartNoAxesColumn, seo: ScanSearch, rapports: ListChecks, surveillance: Activity, tournee: Route,
} as const;

/** Règles « début du texte → icône », de la plus précise à la plus générale. */
const BOUTONS: [RegExp, LucideIcon][] = [
  [/^(se )?d[ée]connect/i, LogOut],
  [/^(filtrer|rechercher)/i, Search],
  [/^(lancer|relancer) (l.)?audit|^auditer/i, ScanSearch],
  [/^t[ée]l[ée]charger le (rapport|pdf)/i, FileText],
  [/^(nouveau|nouvelle) (client|contact)|^ajouter un contact/i, UserPlus],
  [/^(nouveau prospect)/i, Target],
  [/^(écrire|nouvel?) (un )?e-mail|^r[ée]diger/i, MailPlus],
  [/^renvoyer/i, Forward],
  [/^(oui, )?envoyer|^envoyer un essai|^m.envoyer/i, Send],
  [/^(oui, )?(supprimer|retirer|effacer)|^retirer/i, Trash2],
  [/^(oui, )?archiver/i, Archive],
  [/^restaurer/i, ArchiveRestore],
  [/^r[ée]tablir/i, RotateCcw],
  [/^(oui, )?renouveler/i, RefreshCw],
  [/^contr[ôo]ler|^actualiser|^recalculer|^lancer|^calculer/i, RefreshCw],
  [/^voir les changements|^coller/i, ClipboardPaste],
  [/^appliquer/i, CircleCheckBig],
  [/^j.ai (tout )?v[ée]rifi|^marquer|^valider|^confirmer|^oui/i, BadgeCheck],
  [/^ajouter|^nouveau|^nouvelle|^cr[ée]er/i, Plus],
  [/^pr[ée]parer/i, FilePen],
  [/^modifier|^compl[ée]ter|^remplir|^changer/i, Pencil],
  [/^enregistrer|^sauvegarder/i, Save],
  [/^t[ée]l[ée]charger/i, Download],
  [/^importer|^choisir|^d[ée]poser/i, Upload],
  [/^copier/i, Copy],
  [/^voir|^ouvrir|^aper[çc]u/i, Eye],
  [/^annuler|^fermer/i, X],
  [/^ignorer|^refuse|^opposition/i, Ban],
  [/^traiter|^marquer trait/i, Check],
  [/^revenir|^retour/i, Undo2],
  [/^fiche technique|^fiche du site/i, Wrench],
  [/^r[ée]gl|^param/i, SlidersHorizontal],
  [/^codes? de secours|^g[ée]n[ée]rer/i, KeyRound],
  [/^appareil|^application d.authentification/i, Smartphone],
  [/^ouvrir le calendrier|^calendrier/i, CalendarDays],
  [/^planifier/i, CalendarPlus],
];

/** Titres de cartes et de sections : un mot-clé suffit. */
const TITRES: [RegExp, LucideIcon][] = [
  [/rapport quotidien|actions prioritaires|^rapports?\b/i, ListChecks],
  [/surveillance|incidents?/i, Activity],
  [/alerte|urgent|interventions?/i, TriangleAlert],
  [/extension/i, Puzzle],
  [/logo/i, ImagePlus],
  [/search console/i, ScanSearch],
  [/audit|seo|r[ée]f[ée]rencement/i, ScanSearch],
  [/contr[ôo]le/i, Radar],
  [/mettre à jour depuis wordpress|sant[ée] du site/i, ClipboardPaste],
  [/mises? à jour du site/i, RefreshCw],
  [/^maintenance/i, Wrench],
  [/informations techniques|fiche technique|environnement/i, Server],
  [/technique/i, Wrench],
  [/s[ée]curit[ée]|double authentification|mot de passe|connexion/i, ShieldCheck],
  [/contact/i, Contact],
  [/sites?\b/i, Globe],
  [/prestation|p[ée]riode/i, Layers],
  [/devis|pi[èe]ce|fichier|document/i, FileText],
  [/rappel|relance/i, BellRing],
  [/signature/i, PenLine],
  [/e-?mail|message|mod[èe]le|messagerie|smtp/i, Mail],
  [/prospect|opposition/i, Target],
  [/formule|tarif/i, Package],
  [/renouvellement|[ée]ch[ée]ance|calendrier/i, CalendarDays],
  [/historique|journal|derni[èe]res modifications|activit/i, History],
  [/r[èe]gle/i, Scale],
  [/r[ée]glage|param[èe]tre/i, SlidersHorizontal],
  [/client/i, Users],
  [/statistique|chiffre/i, ChartNoAxesColumn],
  [/note|notes/i, ListChecks],
];

/** Texte brut d'un contenu React simple (« Enregistrer », « J'ai vérifié », [« Préparer », …]). */
export function texteDe(contenu: React.ReactNode): string {
  if (typeof contenu === "string" || typeof contenu === "number") return String(contenu);
  if (Array.isArray(contenu)) return contenu.map(texteDe).join("");
  return "";
}

export const iconeBouton = (contenu: React.ReactNode): LucideIcon | null => {
  const texte = texteDe(contenu).trim();
  return texte ? (BOUTONS.find(([motif]) => motif.test(texte))?.[1] ?? null) : null;
};

export const iconeTitre = (titre: string | undefined): LucideIcon => (titre && TITRES.find(([motif]) => motif.test(titre))?.[1]) || Sparkles;

/** Icône décorative (le texte voisin suffit aux lecteurs d'écran). */
export function Picto({ icone: I, className = "size-4" }: { icone: LucideIcon | null | undefined; className?: string }) {
  if (!I) return null;
  return <I aria-hidden="true" className={`shrink-0 ${className}`} strokeWidth={2} />;
}
