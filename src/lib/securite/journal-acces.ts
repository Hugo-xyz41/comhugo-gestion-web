import { createHash } from "node:crypto";
import { open, readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";
import { executer, lignes, type Requetable, type ValeurSql } from "@/lib/db";

/**
 * Lecture du journal des visites du serveur (Apache, format « combined » d'o2switch) pour repérer les requêtes suspectes :
 * recherche de pages PHP ou de fichiers sensibles, tentatives d'injection SQL ou de code, outils d'attaque automatisés.
 * Seules ces requêtes sont gardées en base (table security_events), 90 jours au plus. Aucune requête normale n'est conservée.
 */

export const TYPES_SUSPECTS = {
  injection_sql: { libelle: "Tentative d'injection SQL", explication: "Du code de base de données glissé dans l'adresse, pour lire ou modifier vos données." },
  injection_code: { libelle: "Tentative d'injection de code", explication: "Du code PHP, JavaScript ou une commande système glissé dans l'adresse." },
  traversee: { libelle: "Tentative de lecture des fichiers du serveur", explication: "Des « ../ » ou /etc/passwd dans l'adresse, pour sortir du dossier de l'application." },
  fichier_sensible: { libelle: "Recherche de fichiers sensibles", explication: "Recherche de .env, .git, sauvegardes .sql ou .zip, phpMyAdmin… pour voler des mots de passe." },
  php: { libelle: "Recherche de pages PHP", explication: "L'application n'a aucune page PHP : ce sont des robots qui cherchent une faille connue." },
  wordpress: { libelle: "Recherche d'un WordPress", explication: "wp-login, xmlrpc… : des robots qui croient trouver un WordPress à pirater." },
  outil: { libelle: "Outil d'attaque automatisé", explication: "Un programme d'analyse de failles (sqlmap, nikto, nuclei…) ou un robot sans identité." },
} as const;
export type TypeSuspect = keyof typeof TYPES_SUSPECTS;
export const estTypeSuspect = (v: string): v is TypeSuspect => Object.hasOwn(TYPES_SUSPECTS, v);

export type LigneJournal = { ip: string; date: Date; methode: string; chemin: string; statut: number; agent: string | null };

const MOIS: Record<string, number> = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
const FORMAT = /^(\S+) \S+ \S+ \[(\d{2})\/(\w{3})\/(\d{4}):(\d{2}):(\d{2}):(\d{2}) ([+-])(\d{2})(\d{2})\] "(\S+) (\S+)(?: [^"]*)?" (\d{3}) \S+(?: "(?:[^"\\]|\\.)*" "((?:[^"\\]|\\.)*)")?/;

/** Une ligne du journal Apache (format « combined »), ou null si elle n'a pas ce format. */
export function lireLigne(ligne: string): LigneJournal | null {
  const m = FORMAT.exec(ligne);
  if (!m) return null;
  const [, ip, j, mois, a, h, mi, s, signe, dh, dm, methode, chemin, statut, agent] = m;
  if (!(mois in MOIS)) return null;
  const decalage = (signe === "+" ? 1 : -1) * (Number(dh) * 60 + Number(dm));
  const date = new Date(Date.UTC(Number(a), MOIS[mois], Number(j), Number(h), Number(mi), Number(s)) - decalage * 60_000);
  if (Number.isNaN(date.getTime())) return null;
  return { ip, date, methode: methode.slice(0, 10), chemin, statut: Number(statut), agent: agent && agent !== "-" ? agent : null };
}

/** Adresse décodée (%27 → ', + → espace), deux fois au plus pour déjouer le double encodage. */
function decoder(chemin: string): string {
  let texte = chemin.replace(/\+/g, " ");
  for (let i = 0; i < 2; i++) {
    try {
      const suivant = decodeURIComponent(texte);
      if (suivant === texte) break;
      texte = suivant;
    } catch {
      break;
    }
  }
  return texte;
}

const MOTIFS: [TypeSuspect, RegExp][] = [
  ["injection_sql", /\bunion\b[\s\S]{0,40}\bselect\b|\bselect\b[\s\S]{1,80}\bfrom\b|information_schema|\b(sleep|benchmark|extractvalue|updatexml)\s*\(|\bwaitfor\s+delay\b|['"]\s*(or|and)\s+['"]?\w+['"]?\s*=\s*['"]?\w+|\b(or|and)\s+\d+\s*=\s*\d+|;\s*(drop|insert|update|delete|truncate)\s/i],
  ["injection_code", /<\?php|<script|javascript:|\bon(error|load|mouseover)\s*=|\$\{jndi:|\b(base64_decode|eval|system|exec|passthru|shell_exec|assert|phpinfo)\s*\(|\b(php|expect|data|zip|phar):\/\/|[;|]\s*(cat|wget|curl|bash|sh|nc|id|uname)\b/i],
  ["traversee", /\.\.[/\\]|\/etc\/(passwd|shadow|hosts)|\/proc\/self|c:\\windows|win\.ini|boot\.ini|file:\/\//i],
  ["fichier_sensible", /(^|\/)\.(env|git|svn|hg|htaccess|htpasswd|ds_store|aws|ssh|docker|vscode|idea)\b|wp-config|(\.|\/)(sql|bak|old|backup|swp|sav|tar|tgz|rar|7z|zip)(\?|$)|phpmyadmin|adminer|\/vendor\/|\/cgi-bin\/|server-status|server-info|id_rsa|\/config\.(json|ya?ml|inc)|\/(etc|var)\//i],
  ["php", /\.(php\d?|phtml|phar|asp|aspx|ashx|jsp|cgi|pl)(\?|$|\/)/i],
  ["wordpress", /\/wp-(login|admin|content|includes|json|cron)|xmlrpc|\/wordpress\b/i],
];
const OUTILS = /sqlmap|nikto|nmap|masscan|zgrab|nuclei|wpscan|acunetix|dirbuster|gobuster|ffuf|feroxbuster|hydra|wfuzz|openvas|nessus|netsparker|burp|commix|whatweb|httpx|python-requests|python-urllib|aiohttp|go-http-client|libwww-perl|java\/|okhttp|scrapy|curl\/|wget\//i;
/** Adresses appelées par le serveur lui-même (tâches planifiées, contrôle de santé) : jamais suspectes. */
const INTERNES = /^\/api\/(sante|taches)(\?|$)/;

/** Type de la requête si elle est suspecte, sinon null. */
export function classer(l: LigneJournal): TypeSuspect | null {
  if (INTERNES.test(l.chemin)) return null;
  const texte = decoder(l.chemin);
  for (const [type, motif] of MOTIFS) if (motif.test(texte) || motif.test(l.chemin)) return type;
  if (!l.agent || OUTILS.test(l.agent)) return "outil";
  return null;
}

// ── Lecture des fichiers du journal (o2switch / cPanel) ─────────────────────

const LIMITE_OCTETS = 30 * 1024 * 1024;
const JOURS_LUS = 8;
const NOMS_MOIS = Object.keys(MOIS);

async function lireFin(chemin: string): Promise<string | null> {
  try {
    const infos = await stat(chemin);
    if (infos.size <= LIMITE_OCTETS) return await readFile(chemin, "utf8");
    const fichier = await open(chemin, "r");
    try {
      const tampon = Buffer.alloc(LIMITE_OCTETS);
      await fichier.read(tampon, 0, LIMITE_OCTETS, infos.size - LIMITE_OCTETS);
      return tampon.toString("utf8");
    } finally {
      await fichier.close();
    }
  } catch {
    return null;
  }
}

async function lireArchive(chemin: string): Promise<string | null> {
  try {
    const brut = await readFile(chemin);
    if (brut.length > LIMITE_OCTETS) return null;
    return (await promisify(gunzip)(brut, { maxOutputLength: 8 * LIMITE_OCTETS })).toString("utf8");
  } catch {
    return null;
  }
}

/**
 * Fichiers du journal de ce domaine : celui du jour (~/access-logs, https puis http) et, une fois par heure,
 * les archives mensuelles de cPanel (~/logs, mois en cours et précédent).
 */
export function fichiersJournal(hote: string, maintenant: Date, avecArchives: boolean, dossiers = { jour: join(homedir(), "access-logs"), archives: join(homedir(), "logs") }) {
  const fichiers: { chemin: string; archive: boolean }[] = [
    { chemin: join(dossiers.jour, `${hote}-ssl_log`), archive: false },
    { chemin: join(dossiers.jour, hote), archive: false },
  ];
  if (avecArchives) {
    for (const decalage of [0, 1]) {
      const d = new Date(Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth() - decalage, 1));
      const suffixe = `${NOMS_MOIS[d.getUTCMonth()]}-${d.getUTCFullYear()}.gz`;
      fichiers.push({ chemin: join(dossiers.archives, `${hote}-ssl_log-${suffixe}`), archive: true }, { chemin: join(dossiers.archives, `${hote}-${suffixe}`), archive: true });
    }
  }
  return fichiers;
}

let derniereLectureArchives = 0;

export type BilanAnalyse = { lignes: number; suspectes: number; nouvelles: number; sources: string[]; erreur: string | null };

/** Lit le journal du serveur et enregistre les requêtes suspectes des 8 derniers jours (sans doublon). */
export async function analyserJournalServeur(
  base: Requetable,
  options: { hote?: string; maintenant?: Date; dossiers?: { jour: string; archives: string }; forcerArchives?: boolean } = {},
): Promise<BilanAnalyse> {
  const maintenant = options.maintenant ?? new Date();
  const hote = options.hote ?? new URL(process.env.APP_URL ?? "http://localhost").hostname;
  const avecArchives = options.forcerArchives || maintenant.getTime() - derniereLectureArchives > 3_600_000;
  if (avecArchives) derniereLectureArchives = maintenant.getTime();
  const depuis = maintenant.getTime() - JOURS_LUS * 86_400_000;
  const bilan: BilanAnalyse = { lignes: 0, suspectes: 0, nouvelles: 0, sources: [], erreur: null };
  const aEnregistrer: ValeurSql[][] = [];
  for (const f of fichiersJournal(hote, maintenant, avecArchives, options.dossiers)) {
    const texte = f.archive ? await lireArchive(f.chemin) : await lireFin(f.chemin);
    if (texte === null) continue;
    bilan.sources.push(f.chemin.split("/").slice(-2).join("/"));
    for (const brute of texte.split("\n")) {
      if (!brute) continue;
      const l = lireLigne(brute);
      if (!l) continue;
      bilan.lignes += 1;
      if (l.date.getTime() < depuis) continue;
      const type = classer(l);
      if (!type) continue;
      bilan.suspectes += 1;
      aEnregistrer.push([l.date, l.ip.slice(0, 45), type, l.methode, l.chemin.slice(0, 500), l.statut, l.agent?.slice(0, 300) ?? null, createHash("sha256").update(brute).digest("hex")]);
    }
  }
  if (bilan.sources.length === 0) bilan.erreur = `Journal du serveur introuvable ou illisible pour ${hote}.`;
  for (let i = 0; i < aEnregistrer.length; i += 200) {
    const lot = aEnregistrer.slice(i, i + 200);
    const r = await executer(
      base,
      `INSERT IGNORE INTO security_events (occurred_at, ip, kind, method, path, status, user_agent, line_hash, created_at) VALUES ${lot.map(() => "(?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))").join(", ")}`,
      lot.flat(),
    );
    bilan.nouvelles += r.affectedRows;
  }
  await executer(base, "DELETE FROM security_events WHERE occurred_at < UTC_TIMESTAMP(3) - INTERVAL 90 DAY");
  await executer(base, "INSERT INTO security_scans (ran_at, lines_read, events_found, sources, error) VALUES (UTC_TIMESTAMP(3), ?, ?, ?, ?)", [
    bilan.lignes, bilan.nouvelles, bilan.sources.join(", ").slice(0, 1000), bilan.erreur,
  ]);
  await executer(base, "DELETE FROM security_scans WHERE ran_at < UTC_TIMESTAMP(3) - INTERVAL 30 DAY");
  return bilan;
}

/** Pour les tests : la prochaine analyse relira les archives. */
export function oublierLectureArchives() {
  derniereLectureArchives = 0;
}

// ── Rapport ─────────────────────────────────────────────────────────────────

/** Actions sensibles du journal de l'application (compte, secrets, exports, suppressions, réglages). */
export const ACTIONS_SENSIBLES: Record<string, string> = {
  mot_de_passe_modifie: "Mot de passe modifié",
  codes_secours_regeneres: "Codes de secours régénérés",
  autres_sessions_fermees: "Autres sessions fermées",
  smtp_modifie: "Réglages d'envoi d'e-mails (SMTP) modifiés",
  cle_pagespeed_modifiee: "Clé PageSpeed modifiée",
  cle_pagespeed_retiree: "Clé PageSpeed retirée",
  search_console_reliee: "Google Search Console reliée",
  search_console_retiree: "Google Search Console retirée",
  export_clients: "Export des clients et contacts",
  prospect_supprime: "Prospect supprimé définitivement",
  reglages_modifies: "Règles modifiées",
  signature_modifiee: "Signature des e-mails modifiée",
};

export type Rapport = Awaited<ReturnType<typeof rapportSecurite>>;

/** Fenêtre glissante de 15 minutes : vrai si l'adresse a atteint la limite de 5 échecs (elle a alors été bloquée). */
export function aEteBloquee(dates: Date[], limite = 5, fenetreMs = 15 * 60_000): boolean {
  const t = dates.map((d) => d.getTime()).sort((a, b) => a - b);
  for (let i = limite - 1; i < t.length; i++) if (t[i] - t[i - limite + 1] <= fenetreMs) return true;
  return false;
}

export async function rapportSecurite(base: Requetable, jours: number, typeFiltre: TypeSuspect | null = null) {
  const j = Math.max(1, Math.min(90, Math.trunc(jours)));
  const depuis = `UTC_TIMESTAMP(3) - INTERVAL ${j} DAY`;
  const [parType, parIp, derniers, refus, connexions, actions, sessions, [scan]] = await Promise.all([
    lignes<{ kind: string; n: number; ips: number; repondues: number }>(
      base,
      `SELECT kind, COUNT(*) AS n, COUNT(DISTINCT ip) AS ips, SUM(status < 400) AS repondues FROM security_events WHERE occurred_at >= ${depuis} GROUP BY kind ORDER BY n DESC`,
    ),
    lignes<{ ip: string; n: number; types: string; premiere: Date; derniere: Date }>(
      base,
      `SELECT ip, COUNT(*) AS n, GROUP_CONCAT(DISTINCT kind ORDER BY kind) AS types, MIN(occurred_at) AS premiere, MAX(occurred_at) AS derniere
         FROM security_events WHERE occurred_at >= ${depuis} GROUP BY ip ORDER BY n DESC LIMIT 15`,
    ),
    lignes<{ id: number; occurred_at: Date; ip: string; kind: string; method: string; path: string; status: number; user_agent: string | null }>(
      base,
      `SELECT id, occurred_at, ip, kind, method, path, status, user_agent FROM security_events
        WHERE occurred_at >= ${depuis} ${typeFiltre ? "AND kind = ?" : ""} ORDER BY occurred_at DESC, id DESC LIMIT 60`,
      typeFiltre ? [typeFiltre] : [],
    ),
    lignes<{ ip: string; email: string | null; step: string; created_at: Date }>(
      base,
      `SELECT ip, email, step, created_at FROM login_attempts WHERE succeeded = 0 AND created_at >= ${depuis} ORDER BY created_at DESC LIMIT 2000`,
    ),
    lignes<{ id: number; ip: string | null; created_at: Date; details: unknown }>(base, "SELECT id, ip, created_at, details FROM activity_log WHERE action = 'connexion' ORDER BY created_at, id"),
    lignes<{ action: string; ip: string | null; created_at: Date }>(
      base,
      `SELECT action, ip, created_at FROM activity_log WHERE created_at >= ${depuis} AND action IN (${Object.keys(ACTIONS_SENSIBLES).map(() => "?").join(", ")}) ORDER BY created_at DESC LIMIT 40`,
      Object.keys(ACTIONS_SENSIBLES),
    ),
    lignes<{ ip: string | null; user_agent: string | null; created_at: Date; last_seen_at: Date }>(
      base,
      "SELECT ip, user_agent, created_at, last_seen_at FROM sessions WHERE stage = 'complete' AND expires_at > UTC_TIMESTAMP(3) ORDER BY last_seen_at DESC",
    ),
    lignes<{ ran_at: Date; lines_read: number; events_found: number; sources: string; error: string | null }>(base, "SELECT ran_at, lines_read, events_found, sources, error FROM security_scans ORDER BY ran_at DESC, id DESC LIMIT 1"),
  ]);

  // Connexions refusées, regroupées par adresse IP.
  const parIpRefus = new Map<string, { n: number; etapes: Set<string>; dates: Date[]; derniere: Date; emails: Set<string> }>();
  for (const r of refus) {
    const e = parIpRefus.get(r.ip) ?? { n: 0, etapes: new Set(), dates: [], derniere: r.created_at, emails: new Set() };
    e.n += 1;
    e.etapes.add(r.step);
    e.dates.push(r.created_at);
    if (r.email) e.emails.add(r.email);
    parIpRefus.set(r.ip, e);
  }
  const refusParIp = [...parIpRefus.entries()]
    .map(([ip, e]) => ({ ip, n: e.n, etapes: [...e.etapes], derniere: e.derniere, bloquee: aEteBloquee(e.dates), emails: e.emails.size }))
    .sort((a, b) => b.n - a.n);

  // Connexions réussies : une adresse IP jamais vue auparavant est signalée.
  const vues = new Set<string>();
  const debut = Date.now() - j * 86_400_000;
  const connexionsPeriode: { ip: string | null; date: Date; nouvelleIp: boolean; methode: string | null }[] = [];
  for (const c of connexions) {
    const nouvelle = Boolean(c.ip) && !vues.has(c.ip as string) && vues.size > 0;
    if (c.ip) vues.add(c.ip);
    if (c.created_at.getTime() >= debut) {
      const d = (typeof c.details === "string" ? JSON.parse(c.details) : c.details) as { methode?: string } | null;
      connexionsPeriode.push({ ip: c.ip, date: c.created_at, nouvelleIp: nouvelle, methode: d?.methode ?? null });
    }
  }
  connexionsPeriode.reverse();

  const total = parType.reduce((s, t) => s + Number(t.n), 0);
  const graves = parType.filter((t) => ["injection_sql", "injection_code", "traversee", "fichier_sensible"].includes(t.kind)).reduce((s, t) => s + Number(t.repondues), 0);
  const nouvellesIp = connexionsPeriode.filter((c) => c.nouvelleIp).length;
  const bloquees = refusParIp.filter((r) => r.bloquee).length;
  const niveau: "vert" | "orange" | "rouge" = nouvellesIp > 0 || graves > 0 ? "rouge" : bloquees > 0 || refus.length > 0 || total > 0 ? "orange" : "vert";

  return {
    jours: j,
    niveau,
    total,
    graves,
    nouvellesIp,
    bloquees,
    parType: parType.map((t) => ({ type: t.kind, n: Number(t.n), ips: Number(t.ips), repondues: Number(t.repondues) })),
    parIp: parIp.map((p) => ({ ip: p.ip, n: Number(p.n), types: p.types.split(","), premiere: p.premiere, derniere: p.derniere, refus: parIpRefus.get(p.ip)?.n ?? 0 })),
    derniers: derniers.map((d) => ({ id: d.id, date: d.occurred_at, ip: d.ip, type: d.kind, methode: d.method, chemin: d.path, statut: d.status, agent: d.user_agent })),
    refus: refusParIp,
    totalRefus: refus.length,
    connexions: connexionsPeriode.slice(0, 30),
    actions: actions.map((a) => ({ libelle: ACTIONS_SENSIBLES[a.action] ?? a.action, ip: a.ip, date: a.created_at })),
    sessions,
    analyse: scan ? { date: scan.ran_at, lignes: Number(scan.lines_read), nouvelles: Number(scan.events_found), sources: scan.sources, erreur: scan.error } : null,
  };
}

// ── Contrôles de configuration (en direct) ──────────────────────────────────

export type Controle = { libelle: string; ok: boolean | null; detail: string };

/** HTTPS forcé : une visite en http:// doit être renvoyée vers https://. */
export async function controlerHttps(adresse: string, chercher: typeof fetch = fetch): Promise<Controle> {
  const libelle = "Accès en http:// renvoyé vers https://";
  try {
    const url = new URL(adresse);
    url.protocol = "http:";
    url.pathname = "/connexion";
    const r = await chercher(url, { redirect: "manual", signal: AbortSignal.timeout(6000), cache: "no-store" });
    const cible = r.headers.get("location") ?? "";
    const ok = [301, 302, 307, 308].includes(r.status) && cible.startsWith("https://");
    return { libelle, ok, detail: ok ? `Oui (${r.status} vers https://)` : `Non : réponse ${r.status}${cible ? ` vers ${cible}` : ""}` };
  } catch {
    return { libelle, ok: null, detail: "Vérification impossible pour le moment (serveur injoignable en http)." };
  }
}

/** Fichier des secrets (.env) lisible par le seul compte du serveur. */
export async function controlerEnv(chemin = join(homedir(), "comhugo-gestion", "shared", ".env")): Promise<Controle> {
  const libelle = "Fichier des secrets (.env) protégé";
  try {
    const mode = (await stat(chemin)).mode & 0o777;
    const ok = (mode & 0o077) === 0;
    return { libelle, ok, detail: ok ? `Oui (droits ${mode.toString(8)} : lisible par le seul compte du serveur)` : `Non : droits ${mode.toString(8)}, à remettre à 600` };
  } catch {
    return { libelle, ok: null, detail: "Fichier non trouvé à l'emplacement habituel (environnement de test ?)." };
  }
}
