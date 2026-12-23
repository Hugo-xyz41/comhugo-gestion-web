import { randomUUID } from "node:crypto";
import { journaliser } from "@/lib/auth/commun";
import { executer, lignes, type Requetable } from "@/lib/db";
import type { DonneesSearchConsole } from "@/lib/google/search-console";
import type { Niveau } from "@/lib/seo/controles";
import { ajouterJours, ajouterMois, aujourdhuiParis, debutJourParis } from "./dates";
import { TYPES_PRESTATION, type TypePrestation } from "./libelles";
import { comparerVersions } from "@/lib/technique/alertes";
import { lireAudit, type ResumeAudit } from "./seo";
import { searchConsoleDuSite } from "./search-console";
import { sitePrincipal } from "./reseau";
import { lireFicheTechnique } from "./technique";
import { echec, estUuid, type Auteur, type ResultatMetier } from "./validation";

/**
 * Rapport de maintenance d'un site, en PDF pour le client (demande de Hugo du 15/12/2026), sur un mois, un trimestre ou
 * une année au choix : mises à jour faites (et nombre sur les 3 derniers mois), disponibilité et sécurité (surveillance),
 * état technique, audit SEO et recherches Google. Généré à la demande ; jamais envoyé par l'application.
 */

export type GenrePeriode = "mois" | "trimestre" | "annee";
export type PeriodeRapport = { code: string; genre: GenrePeriode; debut: string; fin: string; libelle: string; enCours: boolean };

/** Lancement de la surveillance des sites (v0.7.0, 14/12/2026) : rien n'était mesuré avant. */
export const DEBUT_SURVEILLANCE = "2026-12-14";

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const pad = (n: number) => String(n).padStart(2, "0");
const finDuMois = (annee: number, mois: number) => ajouterJours(ajouterMois(`${annee}-${pad(mois)}-01`, 1), -1);

/** Lit un code de période (« m-2026-12 », « t-2026-4 », « a-2026 ») ; null s'il est invalide ou dans le futur. */
export function lirePeriode(code: unknown, aujourdhui = aujourdhuiParis()): PeriodeRapport | null {
  if (typeof code !== "string") return null;
  let genre: GenrePeriode, debut: string, fin: string, libelle: string;
  const m = /^m-(\d{4})-(\d{2})$/.exec(code);
  const t = /^t-(\d{4})-([1-4])$/.exec(code);
  const a = /^a-(\d{4})$/.exec(code);
  if (m) {
    const [annee, mois] = [Number(m[1]), Number(m[2])];
    if (mois < 1 || mois > 12) return null;
    genre = "mois"; debut = `${annee}-${pad(mois)}-01`; fin = finDuMois(annee, mois); libelle = `${MOIS[mois - 1]} ${annee}`;
  } else if (t) {
    const [annee, trimestre] = [Number(t[1]), Number(t[2])];
    genre = "trimestre"; debut = `${annee}-${pad(trimestre * 3 - 2)}-01`; fin = finDuMois(annee, trimestre * 3);
    libelle = `${trimestre === 1 ? "1er" : `${trimestre}e`} trimestre ${annee}`;
  } else if (a) {
    const annee = Number(a[1]);
    genre = "annee"; debut = `${annee}-01-01`; fin = `${annee}-12-31`; libelle = `année ${annee}`;
  } else return null;
  if (debut > aujourdhui || Number(debut.slice(0, 4)) < 2000) return null;
  return { code, genre, debut, fin, libelle, enCours: fin >= aujourdhui };
}

/** Périodes proposées : les 12 derniers mois, les 6 derniers trimestres, les 3 dernières années (en cours compris). */
export function periodesProposees(aujourdhui = aujourdhuiParis()): Record<GenrePeriode, PeriodeRapport[]> {
  const [annee, mois] = aujourdhui.split("-").map(Number);
  const liste = (codes: string[]) => codes.map((c) => lirePeriode(c, aujourdhui)).filter((p): p is PeriodeRapport => p !== null);
  const moisCodes = Array.from({ length: 12 }, (_, i) => { const d = ajouterMois(`${annee}-${pad(mois)}-01`, -i); return `m-${d.slice(0, 7)}`; });
  const trimestre = Math.ceil(mois / 3);
  const trimCodes = Array.from({ length: 6 }, (_, i) => { const n = annee * 4 + (trimestre - 1) - i; return `t-${Math.floor(n / 4)}-${(n % 4) + 1}`; });
  return { mois: liste(moisCodes), trimestre: liste(trimCodes), annee: liste([0, 1, 2].map((i) => `a-${annee - i}`)) };
}

export type DonneesRapport = {
  site: { id: string; nom: string; url: string; clientNom: string };
  periode: PeriodeRapport;
  /** Fin effective des mesures (aujourd'hui pour une période en cours). */
  arrete: string;
  misesAJour: string[];
  misesAJour3Mois: { debut: string; fin: string; nombre: number };
  surveillance: { depuis: string; pannes: number; minutesPanne: number; disponibilite: number | null; securite: number; securiteOuverte: number } | null;
  technique: { wordpress: string | null; php: string | null; sslJusquau: string | null; sauvegardesAuto: boolean | null; sauvegardeVerifiee: string | null; extensions: number; extensionsVerifiees: number; extensionsAJour: number } | null;
  seo: {
    audit: { fin: string; notes: ResumeAudit["notes"]; pages: number; comptes: Record<Niveau, number>; pistes: string[] } | null;
    precedent: { fin: string; notes: ResumeAudit["notes"] } | null;
    auditsPeriode: number;
  };
  searchConsole: DonneesSearchConsole | null;
  contrat: { libelle: string; formule: string | null; debut: string; echeance: string; /** Plus de 1 : contrat commun à un réseau multisite. */ sitesCouverts?: number } | null;
  /** Note de sécurité Mozilla Observatory : seulement si Hugo coche « Ajouter la note de sécurité » (absent sinon). */
  securite?: { note: string; score: number; reussis: number; total: number; points: string[]; analyseLe: string } | null;
};

const jourParis = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(d);
const iso = (v: string | Date) => (typeof v === "string" ? v.slice(0, 10) : v.toISOString().slice(0, 10));

/** Disponibilité en % (une décimale) sur une durée surveillée, d'après les minutes de panne. */
export function disponibilite(minutesSurveillees: number, minutesPanne: number): number | null {
  if (minutesSurveillees <= 0) return null;
  return Math.max(0, Math.round((1 - Math.min(minutesPanne, minutesSurveillees) / minutesSurveillees) * 1000) / 10);
}

export async function donneesRapport(base: Requetable, siteId: string, periode: PeriodeRapport, maintenant = new Date()): Promise<DonneesRapport | null> {
  if (!estUuid(siteId)) return null;
  const [site] = await lignes<{ id: string; name: string; url: string; client_name: string; created_at: Date }>(
    base, "SELECT s.id, s.name, s.url, c.name AS client_name, s.created_at FROM sites s JOIN clients c ON c.id = s.client_id WHERE s.id = ?", [siteId]);
  if (!site) return null;
  // Réseau multisite : mises à jour et contrat sont ceux du site principal ; le reste du rapport est propre au site.
  const principal = await sitePrincipal(base, siteId);
  const aujourdhui = aujourdhuiParis(maintenant);
  const arrete = periode.fin < aujourdhui ? periode.fin : aujourdhui;
  const finInstant = debutJourParis(ajouterJours(arrete, 1));
  const debutInstant = debutJourParis(periode.debut);

  // Mises à jour : celles de la période, et le nombre sur les 3 mois qui se terminent à la fin du rapport.
  const debut3 = ajouterJours(ajouterMois(arrete, -3), 1);
  const majs = await lignes<{ done_on: string | Date }>(
    base, "SELECT done_on FROM site_updates WHERE site_id IN (?, ?) AND done_on BETWEEN ? AND ? ORDER BY done_on", [siteId, principal, periode.debut < debut3 ? periode.debut : debut3, arrete]);
  const dates = majs.map((m) => iso(m.done_on));
  const misesAJour = dates.filter((d) => d >= periode.debut && d <= arrete);
  const misesAJour3Mois = { debut: debut3, fin: arrete, nombre: dates.filter((d) => d >= debut3).length };

  // Surveillance : pannes (incidents) qui chevauchent la période, depuis le lancement de la surveillance.
  const depuis = [periode.debut, DEBUT_SURVEILLANCE, jourParis(site.created_at)].sort().at(-1)!;
  let surveillance: DonneesRapport["surveillance"] = null;
  if (depuis <= arrete) {
    const debutMesure = debutJourParis(depuis);
    const incidents = await lignes<{ kind: "panne" | "securite"; started_at: Date; ended_at: Date | null }>(
      base,
      `SELECT kind, started_at, ended_at FROM monitoring_incidents
        WHERE site_id = ? AND started_at < ? AND (ended_at IS NULL OR ended_at >= ?)`,
      [siteId, finInstant, debutMesure],
    );
    const borne = Math.min(finInstant.getTime(), maintenant.getTime());
    let minutesPanne = 0;
    for (const i of incidents.filter((x) => x.kind === "panne")) {
      const a = Math.max(i.started_at.getTime(), debutMesure.getTime());
      const b = Math.min(i.ended_at?.getTime() ?? borne, borne);
      if (b > a) minutesPanne += (b - a) / 60_000;
    }
    const securite = incidents.filter((x) => x.kind === "securite");
    surveillance = {
      depuis,
      pannes: incidents.filter((x) => x.kind === "panne").length,
      minutesPanne: Math.round(minutesPanne),
      disponibilite: disponibilite((borne - debutMesure.getTime()) / 60_000, minutesPanne),
      securite: securite.length,
      securiteOuverte: securite.filter((x) => x.ended_at === null).length,
    };
  }

  // État technique actuel (fiche technique).
  const fiche = await lireFicheTechnique(base, siteId);
  const p = fiche.profil;
  const technique = p || fiche.extensions.length
    ? {
        wordpress: p?.wpVersion ?? null,
        php: p?.phpVersion ?? null,
        sslJusquau: fiche.controle?.sslExpireLe ?? p?.sslExpireLe ?? null,
        sauvegardesAuto: p?.sauvegardesAuto ?? null,
        sauvegardeVerifiee: p?.derniereSauvegardeVerifiee ?? null,
        extensions: fiche.extensions.length,
        extensionsVerifiees: fiche.extensions.filter((e) => e.annuaire === "present").length,
        extensionsAJour: fiche.extensions.filter((e) => e.annuaire === "present" && comparerVersions(e.version, e.derniereVersion) !== -1).length,
      }
    : null;

  // SEO : dernier audit terminé avant la fin de la période ; l'audit de référence est le dernier d'avant la période.
  const audits = await lignes<{ id: string; finished_at: Date }>(
    base, "SELECT id, finished_at FROM seo_audits WHERE site_id = ? AND status = 'termine' AND finished_at < ? ORDER BY finished_at DESC", [siteId, finInstant]);
  const auditsPeriode = audits.filter((x) => x.finished_at >= debutInstant).length;
  let seo: DonneesRapport["seo"] = { audit: null, precedent: null, auditsPeriode };
  if (audits[0]) {
    const a = await lireAudit(base, audits[0].id);
    if (a) {
      const comptes: Record<Niveau, number> = { critique: 0, a_ameliorer: 0, correct: 0, non_verifie: 0 };
      for (const k of a.constats) comptes[k.niveau] += 1;
      const pistes = a.constats.filter((k) => k.niveau === "critique").concat(a.constats.filter((k) => k.niveau === "a_ameliorer")).slice(0, 6).map((k) => k.titre);
      const reference = audits.find((x) => x.finished_at < debutInstant && x.id !== a.id) ?? audits[1];
      const ref = reference ? await lignes<{ finished_at: Date; score_global: number | null; score_technical: number | null; score_editorial: number | null; score_performance: number | null }>(
        base, "SELECT finished_at, score_global, score_technical, score_editorial, score_performance FROM seo_audits WHERE id = ?", [reference.id]) : [];
      const n = (v: number | null) => (v === null ? null : Number(v));
      seo = {
        audit: { fin: jourParis(a.fin ?? a.demandeLe), notes: a.notes, pages: a.pages, comptes, pistes },
        precedent: ref[0] ? { fin: jourParis(ref[0].finished_at), notes: { globale: n(ref[0].score_global), technique: n(ref[0].score_technical), editorial: n(ref[0].score_editorial), performance: n(ref[0].score_performance) } } : null,
        auditsPeriode,
      };
    }
  }

  const gsc = await searchConsoleDuSite(base, siteId);

  // Contrat de maintenance en cours (le plus proche de la fin de la période).
  const [contrat] = await lignes<{ kind: string; label: string | null; plan_name: string | null; starts_on: string | Date; ends_on: string | Date }>(
    base,
    `SELECT sv.kind, sv.label, mp.name AS plan_name, p.starts_on, p.ends_on
       FROM services sv
       JOIN service_periods p ON p.service_id = sv.id
       LEFT JOIN maintenance_plans mp ON mp.id = sv.plan_id
      WHERE sv.site_id IN (?, ?) AND sv.archived_at IS NULL AND sv.kind IN ('maintenance', 'hebergement_domaine_maintenance')
        AND p.starts_on <= ? AND p.stage <> 'resilie'
      ORDER BY p.starts_on DESC LIMIT 1`,
    [siteId, principal, arrete],
  );
  const [reseau] = await lignes<{ n: number }>(base, "SELECT COUNT(*) AS n FROM sites WHERE (id = ? OR network_id = ?) AND archived_at IS NULL", [principal, principal]);

  return {
    site: { id: site.id, nom: site.name, url: site.url, clientNom: site.client_name },
    periode,
    arrete,
    misesAJour,
    misesAJour3Mois,
    surveillance,
    technique,
    seo,
    searchConsole: gsc?.donnees ?? null,
    contrat: contrat
      ? { libelle: contrat.label || TYPES_PRESTATION[contrat.kind as TypePrestation], formule: contrat.plan_name, debut: iso(contrat.starts_on), echeance: iso(contrat.ends_on), sitesCouverts: Number(reseau?.n ?? 1) }
      : null,
  };
}

// ── Générations (date du dernier rapport) ───────────────────────────────────

export type Generation = { genre: GenrePeriode; debut: string; fin: string; le: Date };

export async function noterGeneration(base: Requetable, siteId: string, periode: PeriodeRapport, auteur: Auteur): Promise<ResultatMetier> {
  if (!estUuid(siteId)) return echec("Site introuvable.");
  await executer(
    base,
    `INSERT INTO maintenance_reports (id, site_id, period_kind, period_start, period_end, generated_by, generated_at) VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))`,
    [randomUUID(), siteId, periode.genre, periode.debut, periode.fin, auteur.userId],
  );
  await journaliser(base, { ...auteur, action: "rapport_maintenance", entite: { type: "site", id: siteId }, details: { periode: periode.libelle } });
  return { ok: true };
}

export async function generationsDuSite(base: Requetable, siteId: string, nombre = 5): Promise<Generation[]> {
  if (!estUuid(siteId)) return [];
  const l = await lignes<{ period_kind: GenrePeriode; period_start: string | Date; period_end: string | Date; generated_at: Date }>(
    base, `SELECT period_kind, period_start, period_end, generated_at FROM maintenance_reports WHERE site_id = ? ORDER BY generated_at DESC LIMIT ${Math.max(1, Math.min(50, Math.trunc(nombre)))}`, [siteId]);
  return l.map((x) => ({ genre: x.period_kind, debut: iso(x.period_start), fin: iso(x.period_end), le: x.generated_at }));
}

/** Libellé d'une période enregistrée (« novembre 2026 », « 4e trimestre 2026 », « année 2026 »). */
export function libelleGeneration(g: Pick<Generation, "genre" | "debut">): string {
  const [a, m] = g.debut.split("-").map(Number);
  const code = g.genre === "mois" ? `m-${a}-${pad(m)}` : g.genre === "trimestre" ? `t-${a}-${Math.ceil(m / 3)}` : `a-${a}`;
  return lirePeriode(code, "9999-12-31")?.libelle ?? g.debut;
}
