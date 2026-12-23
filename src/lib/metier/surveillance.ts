import { randomUUID } from "node:crypto";
import type { Pool } from "mysql2/promise";
import { journaliser } from "@/lib/auth/commun";
import { executer, lignes, type Requetable } from "@/lib/db";
import {
  analyserSecurite,
  ECHECS_AVANT_INCIDENT,
  evaluerDisponibilite,
  hotesScripts,
  marquerVerifies,
  MINUTES_AVANT_INCIDENT,
  MINUTES_ENTRE_VISITES,
  NIVEAUX_SECURITE,
  type Constat,
  type Controle,
  type EtatDisponibilite,
  type NiveauSecurite,
  type Reference,
} from "@/lib/surveillance/analyse";
import { gabaritInterne } from "@/lib/emails/gabarit-interne";
import { interventionPour, interventionTexte, PREMIERS_GESTES, themeWordpress } from "@/lib/surveillance/guide";
import { adresseEssai, LECTEUR_REEL, type Lecteur } from "@/lib/surveillance/lecture";
import { aujourdhuiParis } from "./dates";
import { envoyerAHugo, type OptionsMessage } from "./messages-hugo";
import { heureParis } from "./rappels";
import { lireReglages } from "./reglages";
import { echec, estUuid, formaterHorodatage, type Auteur, type ResultatMetier } from "./validation";

/**
 * Surveillance des sites actifs :
 *  - disponibilité toutes les 30 minutes : une visite légère de la page d'accueil ; un site en échec est revu toutes les 15 minutes ;
 *  - signes de piratage une fois par jour (la nuit) : page d'accueil vue par un visiteur et par Google, comparée à la référence.
 * Un incident s'ouvre après 4 échecs de suite étalés sur environ 45 minutes (ou dès un signe de piratage) ; Hugo reçoit UNE alerte par incident,
 * puis un message quand le site revient. Jamais aucun e-mail à un client.
 * Réseau multisite : ses sites sont visités ensemble et, s'ils tombent (ou reviennent) en même temps, une seule alerte les regroupe.
 */

export type OptionsSurveillance = OptionsMessage & { lecteur?: Lecteur; maintenant?: Date; pauseMs?: number };

type SiteSuivi = { id: string; nom: string; url: string; clientId: string; clientNom: string; /** Site principal du réseau multisite, sinon le site lui-même. */ groupe: string };

async function sitesSuivis(base: Requetable, siteId?: string): Promise<SiteSuivi[]> {
  const resultat = await lignes<{ id: string; name: string; url: string; client_id: string; client_name: string; groupe: string }>(
    base,
    `SELECT s.id, s.name, s.url, COALESCE(s.network_id, s.id) AS groupe, c.id AS client_id, c.name AS client_name FROM sites s JOIN clients c ON c.id = s.client_id
      WHERE s.archived_at IS NULL AND c.archived_at IS NULL ${siteId ? "AND s.id = ?" : ""} ORDER BY s.name`,
    siteId ? [siteId] : [],
  );
  return resultat.map((l) => ({ id: l.id, nom: l.name, url: l.url, clientId: l.client_id, clientNom: l.client_name, groupe: l.groupe })).filter((s) => !adresseEssai(s.url));
}

// ── Alertes ─────────────────────────────────────────────────────────────────

type Incident = { id: string; siteId: string; type: "panne" | "securite"; resume: string; debut: Date; alerteEnvoyee: boolean };

const lien = (options: OptionsMessage) => `${(options.adresseApp ?? process.env.APP_URL ?? "").replace(/\/+$/, "")}/surveillance`;

const PIED_ALERTE = "Ce message vous est destiné : **votre client n'a reçu aucun e-mail.**";

async function alerter(base: Requetable, incidents: Incident[], texte: { objet: string; corps: string; html?: string }, colonne: "alert_email_id" | "recovery_email_id", options: OptionsMessage) {
  const ids = incidents.map((i) => i.id);
  const marques = ids.map(() => "?").join(", ");
  const { alertesSurveillance } = await lireReglages(base);
  if (!alertesSurveillance) {
    if (colonne === "alert_email_id") await executer(base, `UPDATE monitoring_incidents SET alert_note = 'Alertes par e-mail désactivées dans Règles.' WHERE id IN (${marques})`, ids);
    return;
  }
  const r = await envoyerAHugo(base, { type: "alerte", ...texte }, null, {
    ...options,
    reserver: async (emailId) =>
      (await executer(base, `UPDATE monitoring_incidents SET ${colonne} = ?, alert_note = NULL, updated_at = UTC_TIMESTAMP(3) WHERE id IN (${marques}) AND ${colonne} IS NULL`, [emailId, ...ids])).affectedRows > 0,
  });
  if (!r.ok && r.erreur !== "déjà envoyé")
    await executer(base, `UPDATE monitoring_incidents SET alert_note = ? WHERE id IN (${marques})`, [`Alerte non envoyée : ${r.erreur}`.slice(0, 300), ...ids]);
}

/** Ouvre un incident s'il n'y en a pas déjà un du même type pour ce site (la base l'interdit). Renvoie l'incident créé, sinon null. */
async function ouvrirIncident(base: Requetable, site: SiteSuivi, type: "panne" | "securite", resume: string, details: unknown, debut = new Date()): Promise<Incident | null> {
  const id = randomUUID();
  const r = await executer(
    base,
    `INSERT IGNORE INTO monitoring_incidents (id, site_id, kind, summary, details, started_at, open_key, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
    [id, site.id, type, resume.slice(0, 500), details === undefined ? null : JSON.stringify(details), debut, `${site.id}:${type}`],
  );
  if (r.affectedRows !== 1) return null;
  await journaliser(base, { action: type === "panne" ? "site_hors_ligne" : "site_suspect", entite: { type: "site", id: site.id }, details: { libelle: `${site.nom} : ${resume}`.slice(0, 300), client_id: site.clientId } });
  return { id, siteId: site.id, type, resume, debut, alerteEnvoyee: false };
}

async function fermerIncident(base: Requetable, siteId: string, type: "panne" | "securite", parUtilisateur: string | null = null): Promise<(Incident & { fin: Date }) | null> {
  const [ouvert] = await lignes<{ id: string; summary: string; started_at: Date; alert_email_id: string | null }>(
    base,
    "SELECT id, summary, started_at, alert_email_id FROM monitoring_incidents WHERE site_id = ? AND kind = ? AND ended_at IS NULL",
    [siteId, type],
  );
  if (!ouvert) return null;
  const r = await executer(
    base,
    "UPDATE monitoring_incidents SET ended_at = UTC_TIMESTAMP(3), open_key = NULL, resolved_by = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ? AND ended_at IS NULL",
    [parUtilisateur, ouvert.id],
  );
  if (r.affectedRows !== 1) return null;
  return { id: ouvert.id, siteId, type, resume: ouvert.summary, debut: ouvert.started_at, alerteEnvoyee: Boolean(ouvert.alert_email_id), fin: new Date() };
}

/** « 2 h 15 min », « 35 min ». */
export function dureeLisible(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const heures = Math.floor(minutes / 60);
  if (heures < 48) return `${heures} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`;
  return `${Math.round(heures / 24)} jours`;
}

// ── Disponibilité ───────────────────────────────────────────────────────────

export type BilanSurveillance = { sites: number; enLigne: number; lents: number; horsLigne: number; nouveauxIncidents: number; retablis: number };

type Passage = { site: SiteSuivi; controle: Controle; ouvert: Incident | null; ferme: (Incident & { fin: Date }) | null };

async function controlerSite(base: Requetable, site: SiteSuivi, lecteur: Lecteur, maintenant: Date): Promise<Passage> {
  const controle = evaluerDisponibilite(await lecteur(site.url, { agent: "surveillance" }));
  await executer(
    base,
    `INSERT INTO site_monitoring (site_id, status, failures, failing_since, http_status, response_ms, error, final_url, checked_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))
     ON DUPLICATE KEY UPDATE status = VALUES(status), failures = IF(VALUES(failures) = 0, 0, failures + 1),
       failing_since = IF(VALUES(failing_since) IS NULL, NULL, COALESCE(failing_since, VALUES(failing_since))), http_status = VALUES(http_status),
       response_ms = VALUES(response_ms), error = VALUES(error), final_url = VALUES(final_url), checked_at = VALUES(checked_at), updated_at = VALUES(updated_at)`,
    [site.id, controle.etat, controle.ok ? 0 : 1, controle.ok ? null : maintenant, controle.statut, controle.duree, controle.erreur?.slice(0, 300) ?? null, controle.urlFinale.slice(0, 2048), maintenant],
  );
  await executer(base, "INSERT INTO monitoring_checks (site_id, checked_at, ok, http_status, response_ms) VALUES (?, ?, ?, ?, ?)", [
    site.id, maintenant, controle.ok ? 1 : 0, controle.statut, controle.duree,
  ]);
  if (!controle.ok) {
    const [etat] = await lignes<{ failures: number; failing_since: Date | null }>(base, "SELECT failures, failing_since FROM site_monitoring WHERE site_id = ?", [site.id]);
    const depuis = etat?.failing_since ?? maintenant;
    if (Number(etat?.failures ?? 0) < ECHECS_AVANT_INCIDENT || maintenant.getTime() - depuis.getTime() < MINUTES_AVANT_INCIDENT * 60_000) return { site, controle, ouvert: null, ferme: null };
    return { site, controle, ouvert: await ouvrirIncident(base, site, "panne", controle.erreur ?? "site injoignable", { statut: controle.statut, erreur: controle.erreur }, depuis), ferme: null };
  }
  const ferme = await fermerIncident(base, site.id, "panne");
  if (ferme) await journaliser(base, { action: "site_retabli", entite: { type: "site", id: site.id }, details: { libelle: `${site.nom} de nouveau en ligne`, client_id: site.clientId } });
  return { site, controle, ouvert: null, ferme };
}

const plusAncien = (incidents: Incident[]) => new Date(Math.min(...incidents.map((i) => i.debut.getTime())));
const uniques = (l: string[]) => [...new Set(l)].join(" ; ");

/** Comment nommer un site, ou plusieurs sites d'un même réseau multisite, dans une alerte. */
function sujet(sites: SiteSuivi[]) {
  if (sites.length === 1)
    return { nom: sites[0].nom, pluriel: false, faits: ["Site", `**${sites[0].nom}**\n${sites[0].url}`] as [string, string], texte: `Le site **${sites[0].nom}** (${sites[0].url})`, client: sites[0].clientNom };
  return {
    nom: `${sites.length} sites du même réseau`,
    pluriel: true,
    faits: ["Sites du réseau", sites.map((s) => `**${s.nom}**\n${s.url}`).join("\n")] as [string, string],
    texte: `${sites.length} sites du même réseau multisite (${sites.map((s) => `**${s.nom}** : ${s.url}`).join(" ; ")})`,
    client: sites[0].clientNom,
  };
}

async function alerterPanne(base: Requetable, passages: Passage[], options: OptionsMessage, maintenant: Date) {
  const incidents = passages.map((p) => p.ouvert!);
  const x = sujet(passages.map((p) => p.site));
  const debut = plusAncien(incidents);
  const duree = dureeLisible(maintenant.getTime() - debut.getTime());
  const probleme = uniques(incidents.map((i) => i.resume));
  const objet = `Alerte : ${x.nom} ${x.pluriel ? "sont" : "est"} hors ligne`;
  await alerter(base, incidents, {
    objet,
    html: gabaritInterne({
      objet,
      apercu: `Problème constaté : ${probleme}.`,
      bandeau: { emoji: "🚨", surtitre: "Alerte surveillance", titre: `${x.nom} ${x.pluriel ? "sont" : "est"} hors ligne`, soustitre: `${x.pluriel ? "Ces sites ne répondent" : "Le site ne répond"} plus normalement depuis ${duree}, malgré plusieurs vérifications.`, ton: "rouge" },
      blocs: [
        { type: "faits", lignes: [x.faits, ["Client", x.client], ["Problème constaté", probleme], ["Hors ligne depuis le", formaterHorodatage(debut)]] },
        { type: "texte", html: `🔔 Vous recevrez un message dès ${x.pluriel ? "qu'ils seront" : "qu'il sera"} de nouveau en ligne.` },
        ...(lien(options) ? [{ type: "bouton" as const, libelle: "Voir la surveillance", lien: lien(options), ton: "rouge" as const }] : []),
      ],
      pied: PIED_ALERTE,
    }),
    corps: [
      "Bonjour Hugo,",
      "",
      `${x.texte} ne ${x.pluriel ? "répondent" : "répond"} plus normalement depuis ${duree}, malgré plusieurs vérifications.`,
      "",
      `Problème constaté : ${probleme}.`,
      `Client : ${x.client}.`,
      "",
      `Vous recevrez un message dès ${x.pluriel ? "qu'ils seront" : "qu'il sera"} de nouveau en ligne.`,
      lien(options) ? `Surveillance : ${lien(options)}` : "",
      "",
      "Ce message vous est destiné : votre client n'a reçu aucun e-mail.",
    ].join("\n"),
  }, "alert_email_id", options);
}

async function alerterRetour(base: Requetable, passages: Passage[], options: OptionsMessage) {
  const incidents = passages.map((p) => p.ferme!);
  const x = sujet(passages.map((p) => p.site));
  const debut = plusAncien(incidents);
  const duree = dureeLisible(Math.max(...incidents.map((i) => i.fin.getTime())) - debut.getTime());
  const probleme = uniques(incidents.map((i) => i.resume));
  const titre = `${x.nom} ${x.pluriel ? "sont" : "est"} de nouveau en ligne`;
  await alerter(base, incidents, {
    objet: `Rétabli : ${titre}`,
    html: gabaritInterne({
      objet: `Rétabli : ${titre}`,
      apercu: `Incident terminé après environ ${duree}.`,
      bandeau: { emoji: "✅", surtitre: "Bonne nouvelle", titre, soustitre: `${x.pluriel ? "Ces sites répondent" : "Le site répond"} de nouveau normalement. Ouf !`, ton: "vert" },
      blocs: [
        { type: "faits", lignes: [x.faits, ["Durée de l'incident", `environ ${duree}`], ["Depuis le", formaterHorodatage(debut)], ["Problème constaté", probleme]] },
        ...(lien(options) ? [{ type: "bouton" as const, libelle: "Voir la surveillance", lien: lien(options), ton: "vert" as const }] : []),
      ],
      pied: PIED_ALERTE,
    }),
    corps: [
      "Bonjour Hugo,",
      "",
      `${x.texte} ${x.pluriel ? "répondent" : "répond"} de nouveau normalement.`,
      `Durée de l'incident : environ ${duree} (depuis le ${formaterHorodatage(debut)}).`,
      `Problème constaté : ${probleme}.`,
      "",
      "Ce message vous est destiné : votre client n'a reçu aucun e-mail.",
    ].join("\n"),
  }, "recovery_email_id", options);
}

/** Visite un site indépendant, ou tous les sites d'un même réseau (deux à la fois : ils sont sur le même serveur), puis alerte une seule fois. */
async function controlerGroupe(base: Requetable, sites: SiteSuivi[], lecteur: Lecteur, options: OptionsMessage, maintenant: Date): Promise<Passage[]> {
  const passages: Passage[] = [];
  for (let i = 0; i < sites.length; i += 2) passages.push(...(await Promise.all(sites.slice(i, i + 2).map((s) => controlerSite(base, s, lecteur, maintenant)))));
  const pannes = passages.filter((p) => p.ouvert);
  if (pannes.length) await alerterPanne(base, pannes, options, maintenant);
  const retours = passages.filter((p) => p.ferme?.alerteEnvoyee);
  if (retours.length) await alerterRetour(base, retours, options);
  return passages;
}

function parGroupe(sites: SiteSuivi[]): SiteSuivi[][] {
  const groupes = new Map<string, SiteSuivi[]>();
  for (const s of sites) groupes.set(s.groupe, [...(groupes.get(s.groupe) ?? []), s]);
  return [...groupes.values()];
}

const VERROU_DISPO = "comhugo_surveillance";
const VERROU_SECU = "comhugo_securite_sites";
const PARALLELE = 4;

async function avecVerrou<T>(base: Pool, verrou: string, travail: () => Promise<T>): Promise<T | null> {
  const connexion = await base.getConnection();
  try {
    const [v] = await lignes<{ ok: number | null }>(connexion, "SELECT GET_LOCK(CONCAT(DATABASE(), ':', ?), 0) AS ok", [verrou]);
    if (Number(v?.ok) !== 1) return null;
    try {
      return await travail();
    } finally {
      await lignes(connexion, "SELECT RELEASE_LOCK(CONCAT(DATABASE(), ':', ?))", [verrou]);
    }
  } finally {
    connexion.release();
  }
}

export type ResultatSurveillance = { lance: true; bilan: BilanSurveillance } | { lance: false; raison: string };

/** Sites à revoir à ce passage : jamais vus, en échec, ou vus il y a environ 30 minutes (5 minutes de marge : les passages ne sont pas à la seconde près). */
async function sitesAVoir(base: Requetable, maintenant: Date): Promise<SiteSuivi[]> {
  const recents = await lignes<{ site_id: string }>(
    base,
    "SELECT site_id FROM site_monitoring WHERE failures = 0 AND checked_at > ? - INTERVAL ? MINUTE",
    [maintenant, MINUTES_ENTRE_VISITES - 5],
  );
  const vus = new Set(recents.map((l) => l.site_id));
  // Un réseau multisite est revu en entier dès qu'un de ses sites doit l'être : une panne commune ne fait ainsi qu'une alerte.
  return parGroupe(await sitesSuivis(base)).filter((g) => g.some((s) => !vus.has(s.id))).flat();
}

/**
 * Vérifie la disponibilité des sites suivis (ou d'un seul). Bouton : tous les sites. Tâche planifiée : seulement ceux à revoir,
 * au plus une fois toutes les 10 minutes.
 */
export async function lancerSurveillance(
  base: Pool,
  options: OptionsSurveillance & { declenchement: "planifie" | "manuel"; siteId?: string } = { declenchement: "planifie" },
): Promise<ResultatSurveillance> {
  const maintenant = options.maintenant ?? new Date();
  if (options.declenchement === "planifie") {
    const [recent] = await lignes<{ id: number }>(
      base,
      "SELECT id FROM job_runs WHERE job = 'surveillance' AND started_at > ? - INTERVAL 10 MINUTE LIMIT 1",
      [maintenant],
    );
    if (recent) return { lance: false, raison: "déjà fait il y a moins de 10 minutes" };
  }
  const resultat = await avecVerrou(base, VERROU_DISPO, async () => {
    const execution = await executer(
      base,
      "INSERT INTO job_runs (job, trigger_kind, run_date, status, started_at) VALUES ('surveillance', ?, ?, 'en_cours', ?)",
      [options.declenchement, aujourdhuiParis(maintenant), maintenant],
    );
    const bilan: BilanSurveillance = { sites: 0, enLigne: 0, lents: 0, horsLigne: 0, nouveauxIncidents: 0, retablis: 0 };
    try {
      const sites = options.declenchement === "planifie" ? await sitesAVoir(base, maintenant) : await sitesSuivis(base, options.siteId);
      const lecteur = options.lecteur ?? LECTEUR_REEL;
      const groupes = parGroupe(sites);
      for (let i = 0; i < groupes.length; i += PARALLELE) {
        const lot = await Promise.all(groupes.slice(i, i + PARALLELE).map((g) => controlerGroupe(base, g, lecteur, options, maintenant)));
        for (const r of lot.flat()) {
          bilan.sites++;
          bilan[({ en_ligne: "enLigne", lent: "lents", hors_ligne: "horsLigne" } as const)[r.controle.etat]]++;
          if (r.ouvert) bilan.nouveauxIncidents++;
          if (r.ferme) bilan.retablis++;
        }
      }
      await executer(base, "UPDATE job_runs SET status = 'reussi', details = ?, finished_at = UTC_TIMESTAMP(3) WHERE id = ?", [JSON.stringify(bilan), execution.insertId]);
      return bilan;
    } catch (erreur) {
      await executer(base, "UPDATE job_runs SET status = 'echec', details = ?, finished_at = UTC_TIMESTAMP(3) WHERE id = ?", [
        JSON.stringify({ erreur: String((erreur as Error).message ?? erreur).slice(0, 500) }), execution.insertId,
      ]);
      throw erreur;
    }
  });
  return resultat ? { lance: true, bilan: resultat } : { lance: false, raison: "vérification déjà en cours" };
}

// ── Sécurité ────────────────────────────────────────────────────────────────

export type BilanSecurite = { sites: number; suspects: number; aVerifier: number; nouveauxIncidents: number };

type DonneesSecurite = { constats: Constat[]; scripts: string[]; comparaisonGoogle: boolean; theme?: string | null };

async function analyserSite(base: Requetable, site: SiteSuivi, lecteur: Lecteur, options: OptionsMessage): Promise<{ niveau: NiveauSecurite; nouveau: boolean }> {
  const visiteur = await lecteur(site.url, { agent: "surveillance" });
  const google = visiteur.ok ? await lecteur(site.url, { agent: "google" }) : null;
  const [ligne] = await lignes<{ baseline: string | Reference | null }>(base, "SELECT baseline FROM site_monitoring WHERE site_id = ?", [site.id]);
  const reference = ligne?.baseline ? (typeof ligne.baseline === "string" ? (JSON.parse(ligne.baseline) as Reference) : ligne.baseline) : null;
  if (!visiteur.ok) return { niveau: "ras", nouveau: false }; // site injoignable : c'est la surveillance de disponibilité qui le signale
  const analyse = analyserSecurite({ adresseSite: site.url, visiteur, google, reference });
  const theme = themeWordpress(visiteur.corps);
  const donnees: DonneesSecurite = { constats: analyse.constats, scripts: hotesScripts(visiteur.corps, visiteur.urlFinale), comparaisonGoogle: analyse.comparaisonGoogle, theme };
  await executer(
    base,
    `INSERT INTO site_monitoring (site_id, security_status, security_findings, security_checked_at, baseline, updated_at)
     VALUES (?, ?, ?, UTC_TIMESTAMP(3), ?, UTC_TIMESTAMP(3))
     ON DUPLICATE KEY UPDATE security_status = VALUES(security_status), security_findings = VALUES(security_findings),
       security_checked_at = VALUES(security_checked_at), baseline = VALUES(baseline), updated_at = VALUES(updated_at)`,
    [site.id, analyse.niveau, JSON.stringify(donnees), JSON.stringify(analyse.reference)],
  );
  if (analyse.niveau !== "suspect") {
    await fermerIncident(base, site.id, "securite");
    return { niveau: analyse.niveau, nouveau: false };
  }
  const suspects = analyse.constats.filter((c) => c.niveau === "suspect");
  const incident = await ouvrirIncident(base, site, "securite", suspects.map((c) => c.titre).join(" ; "), suspects);
  if (!incident) return { niveau: analyse.niveau, nouveau: false };
  const objetSecurite = `Alerte sécurité : signe de piratage possible sur ${site.nom}`;
  await alerter(base, [incident], {
    objet: objetSecurite,
    html: gabaritInterne({
      objet: objetSecurite,
      apercu: suspects.map((c) => c.titre).join(" ; "),
      bandeau: { emoji: "🛡️", surtitre: "Alerte sécurité", titre: `Piratage possible sur ${site.nom}`, soustitre: `L'analyse de la page d'accueil a repéré ${suspects.length > 1 ? `${suspects.length} signes` : "un signe"} de piratage possible.`, ton: "rouge" },
      blocs: [
        { type: "faits", lignes: [["Site", `**${site.nom}**\n${site.url}`], ["Client", site.clientNom]] },
        ...suspects.map((c) => {
          const i = interventionPour(c, theme);
          return {
            type: "etapes" as const, emoji: "🔎", titre: `${c.titre} — ${c.detail}`, ton: "orange" as const,
            etapes: [...i.etapes, ...(i.fichiers.length ? [`Fichiers à examiner : ${i.fichiers.join(" ; ")}.`] : [])],
          };
        }),
        { type: "etapes", emoji: "🧯", titre: "Premiers gestes", ton: "rouge", etapes: PREMIERS_GESTES },
        { type: "liste", emoji: "💡", titre: "Bon à savoir", lignes: [
          "DOSSIER_DU_SITE : le dossier du site dans cPanel (public_html, ou celui du nom de domaine).",
          "S'il s'agit d'un faux signal, cliquez sur « J'ai vérifié : faux signal » dans l'application.",
        ] },
        ...(lien(options) ? [{ type: "bouton" as const, libelle: "Ouvrir la surveillance", lien: lien(options), ton: "rouge" as const }] : []),
      ],
      pied: PIED_ALERTE,
    }),
    corps: [
      "Bonjour Hugo,",
      "",
      `L'analyse de la page d'accueil de **${site.nom}** (${site.url}) a repéré ${suspects.length > 1 ? "des signes" : "un signe"} de piratage possible :`,
      "",
      ...suspects.map((c) => interventionTexte(c, theme)),
      "",
      "Premiers gestes :",
      ...PREMIERS_GESTES.map((g, n) => `${n + 1}. ${g}`),
      "",
      "DOSSIER_DU_SITE : le dossier du site dans cPanel (public_html, ou celui du nom de domaine).",
      "S'il s'agit d'un faux signal, cliquez sur « J'ai vérifié : faux signal » dans l'application.",
      lien(options) ? `Surveillance : ${lien(options)}` : "",
      "",
      "Ce message vous est destiné : votre client n'a reçu aucun e-mail.",
    ].join("\n"),
  }, "alert_email_id", options);
  return { niveau: analyse.niveau, nouveau: true };
}

export type ResultatSecurite = { lance: true; bilan: BilanSecurite } | { lance: false; raison: string };

/** Heure de Paris à partir de laquelle l'analyse de la nuit se fait. */
export const HEURE_ANALYSE = 3;

/** Analyse de sécurité : tâche planifiée une fois par jour, à partir de 3 h ; ou à la demande (un site ou tous). */
export async function lancerAnalyseSecurite(
  base: Pool,
  options: OptionsSurveillance & { declenchement: "planifie" | "manuel"; siteId?: string } = { declenchement: "planifie" },
): Promise<ResultatSecurite> {
  const maintenant = options.maintenant ?? new Date();
  const jour = aujourdhuiParis(maintenant);
  if (options.declenchement === "planifie") {
    if (heureParis(maintenant) < HEURE_ANALYSE) return { lance: false, raison: `avant ${HEURE_ANALYSE} h` };
    const [deja] = await lignes<{ id: number }>(base, "SELECT id FROM job_runs WHERE job = 'securite' AND trigger_kind = 'planifie' AND run_date = ? AND status IN ('reussi', 'en_cours') LIMIT 1", [jour]);
    if (deja) return { lance: false, raison: "déjà fait aujourd'hui" };
  }
  const resultat = await avecVerrou(base, VERROU_SECU, async () => {
    const execution = await executer(base, "INSERT INTO job_runs (job, trigger_kind, run_date, status, started_at) VALUES ('securite', ?, ?, 'en_cours', UTC_TIMESTAMP(3))", [options.declenchement, jour]);
    const bilan: BilanSecurite = { sites: 0, suspects: 0, aVerifier: 0, nouveauxIncidents: 0 };
    try {
      const lecteur = options.lecteur ?? LECTEUR_REEL;
      const sites = await sitesSuivis(base, options.siteId);
      for (const [i, site] of sites.entries()) {
        if (i > 0) await new Promise((r) => setTimeout(r, options.pauseMs ?? 1_000));
        const r = await analyserSite(base, site, lecteur, options);
        bilan.sites++;
        if (r.niveau === "suspect") bilan.suspects++;
        if (r.niveau === "a_verifier") bilan.aVerifier++;
        if (r.nouveau) bilan.nouveauxIncidents++;
      }
      if (!options.siteId) {
        await executer(base, "DELETE FROM monitoring_checks WHERE checked_at < UTC_TIMESTAMP(3) - INTERVAL 35 DAY");
        await executer(base, "DELETE FROM job_runs WHERE job = 'surveillance' AND started_at < UTC_TIMESTAMP(3) - INTERVAL 35 DAY");
      }
      await executer(base, "UPDATE job_runs SET status = 'reussi', details = ?, finished_at = UTC_TIMESTAMP(3) WHERE id = ?", [JSON.stringify(bilan), execution.insertId]);
      return bilan;
    } catch (erreur) {
      await executer(base, "UPDATE job_runs SET status = 'echec', details = ?, finished_at = UTC_TIMESTAMP(3) WHERE id = ?", [
        JSON.stringify({ erreur: String((erreur as Error).message ?? erreur).slice(0, 500) }), execution.insertId,
      ]);
      throw erreur;
    }
  });
  return resultat ? { lance: true, bilan: resultat } : { lance: false, raison: "analyse déjà en cours" };
}

/** Hugo a vérifié le site : les signes actuels ne seront plus signalés, l'incident de sécurité est clos. */
export async function marquerSiteVerifie(base: Requetable, siteId: string, auteur: Auteur): Promise<ResultatMetier> {
  if (!estUuid(siteId)) return echec("Site introuvable.");
  const [l] = await lignes<{ name: string; client_id: string; security_findings: string | DonneesSecurite | null; baseline: string | Reference | null }>(
    base,
    "SELECT s.name, s.client_id, m.security_findings, m.baseline FROM site_monitoring m JOIN sites s ON s.id = m.site_id WHERE m.site_id = ?",
    [siteId],
  );
  if (!l) return echec("Ce site n'a pas encore été analysé.");
  const json = <T,>(v: string | T | null): T | null => (v === null ? null : typeof v === "string" ? (JSON.parse(v) as T) : v);
  const donnees = json<DonneesSecurite>(l.security_findings);
  const reference = marquerVerifies(json<Reference>(l.baseline), donnees?.constats ?? [], donnees?.scripts ?? null);
  await executer(
    base,
    "UPDATE site_monitoring SET security_status = 'ras', security_findings = ?, baseline = ?, updated_at = UTC_TIMESTAMP(3) WHERE site_id = ?",
    [JSON.stringify({ ...(donnees ?? { scripts: [], comparaisonGoogle: false }), constats: [] }), JSON.stringify(reference), siteId],
  );
  await fermerIncident(base, siteId, "securite", auteur.userId);
  await journaliser(base, { ...auteur, action: "site_verifie", entite: { type: "site", id: siteId }, details: { libelle: `${l.name} : signes vérifiés (faux signal)`, client_id: l.client_id, constats: (donnees?.constats ?? []).map((c) => c.signature) } });
  return { ok: true };
}

// ── Lecture ─────────────────────────────────────────────────────────────────

export type LigneSurveillance = {
  siteId: string;
  siteNom: string;
  url: string;
  clientId: string;
  clientNom: string;
  essai: boolean;
  etat: EtatDisponibilite | null;
  statut: number | null;
  dureeMs: number | null;
  erreur: string | null;
  verifieLe: Date | null;
  dispo24h: number | null;
  dispo30j: number | null;
  securite: NiveauSecurite | null;
  constats: Constat[];
  theme: string | null;
  comparaisonGoogle: boolean;
  analyseLe: Date | null;
  panneDepuis: Date | null;
};

export async function listerSurveillance(base: Requetable): Promise<LigneSurveillance[]> {
  const resultat = await lignes<{
    id: string; name: string; url: string; client_id: string; client_name: string;
    status: EtatDisponibilite | null; http_status: number | null; response_ms: number | null; error: string | null; checked_at: Date | null;
    security_status: NiveauSecurite | null; security_findings: string | DonneesSecurite | null; security_checked_at: Date | null;
    d24: number | null; d30: number | null; panne: Date | null;
  }>(
    base,
    `SELECT s.id, s.name, s.url, c.id AS client_id, c.name AS client_name,
            m.status, m.http_status, m.response_ms, m.error, m.checked_at, m.security_status, m.security_findings, m.security_checked_at,
            (SELECT AVG(k.ok) FROM monitoring_checks k WHERE k.site_id = s.id AND k.checked_at >= UTC_TIMESTAMP(3) - INTERVAL 1 DAY) AS d24,
            (SELECT AVG(k.ok) FROM monitoring_checks k WHERE k.site_id = s.id AND k.checked_at >= UTC_TIMESTAMP(3) - INTERVAL 30 DAY) AS d30,
            (SELECT i.started_at FROM monitoring_incidents i WHERE i.site_id = s.id AND i.kind = 'panne' AND i.ended_at IS NULL) AS panne
       FROM sites s JOIN clients c ON c.id = s.client_id LEFT JOIN site_monitoring m ON m.site_id = s.id
      WHERE s.archived_at IS NULL AND c.archived_at IS NULL
      ORDER BY s.name`,
  );
  const rang = (l: LigneSurveillance) => (l.essai ? 9 : l.panneDepuis || l.etat === "hors_ligne" ? 0 : l.securite === "suspect" ? 1 : l.securite === "a_verifier" ? 2 : l.etat === "lent" ? 3 : l.etat === null ? 4 : 5);
  return resultat
    .map((l) => {
      const donnees = l.security_findings ? (typeof l.security_findings === "string" ? (JSON.parse(l.security_findings) as DonneesSecurite) : l.security_findings) : null;
      return {
        siteId: l.id, siteNom: l.name, url: l.url, clientId: l.client_id, clientNom: l.client_name, essai: adresseEssai(l.url),
        etat: l.status, statut: l.http_status === null ? null : Number(l.http_status), dureeMs: l.response_ms === null ? null : Number(l.response_ms),
        erreur: l.error, verifieLe: l.checked_at,
        dispo24h: l.d24 === null ? null : Math.round(Number(l.d24) * 1000) / 10,
        dispo30j: l.d30 === null ? null : Math.round(Number(l.d30) * 1000) / 10,
        securite: l.security_status, constats: donnees?.constats ?? [], theme: donnees?.theme ?? null, comparaisonGoogle: donnees?.comparaisonGoogle ?? false,
        analyseLe: l.security_checked_at, panneDepuis: l.panne,
      };
    })
    .sort((a, b) => rang(a) - rang(b) || a.siteNom.localeCompare(b.siteNom, "fr"));
}

export type IncidentListe = {
  id: string; siteId: string; siteNom: string; clientId: string; clientNom: string; type: "panne" | "securite"; resume: string;
  debut: Date; fin: Date | null; alerte: boolean; noteAlerte: string | null; verifieParHugo: boolean;
};

export async function listerIncidents(base: Requetable, options: { ouverts?: boolean; limite?: number } = {}): Promise<IncidentListe[]> {
  const resultat = await lignes<{
    id: string; site_id: string; site_name: string; client_id: string; client_name: string; kind: "panne" | "securite"; summary: string;
    started_at: Date; ended_at: Date | null; alert_email_id: string | null; alert_note: string | null; resolved_by: string | null;
  }>(
    base,
    `SELECT i.*, s.name AS site_name, c.id AS client_id, c.name AS client_name FROM monitoring_incidents i
       JOIN sites s ON s.id = i.site_id JOIN clients c ON c.id = s.client_id
      ${options.ouverts ? "WHERE i.ended_at IS NULL AND s.archived_at IS NULL AND c.archived_at IS NULL" : ""}
      ORDER BY i.ended_at IS NULL DESC, i.started_at DESC LIMIT ${Math.max(1, Math.min(500, options.limite ?? 100))}`,
  );
  return resultat.map((l) => ({
    id: l.id, siteId: l.site_id, siteNom: l.site_name, clientId: l.client_id, clientNom: l.client_name, type: l.kind, resume: l.summary,
    debut: l.started_at, fin: l.ended_at, alerte: Boolean(l.alert_email_id), noteAlerte: l.alert_note, verifieParHugo: Boolean(l.resolved_by),
  }));
}

export async function compterSurveillance(base: Requetable): Promise<{ surveilles: number; horsLigne: number; suspects: number; aVerifier: number }> {
  const liste = (await listerSurveillance(base)).filter((l) => !l.essai);
  return {
    surveilles: liste.length,
    horsLigne: liste.filter((l) => l.panneDepuis).length,
    suspects: liste.filter((l) => l.securite === "suspect").length,
    aVerifier: liste.filter((l) => l.securite === "a_verifier").length,
  };
}

export { NIVEAUX_SECURITE };
