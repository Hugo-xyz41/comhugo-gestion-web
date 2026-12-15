import { lignes, type Requetable } from "@/lib/db";
import { ajouterAns, ajouterJours, ajouterMois, aujourdhuiParis } from "./dates";
import { inclutMaintenance, TYPES_PRESTATION, type EtapePeriode, type TypePrestation } from "./libelles";

/**
 * Prévisionnel des renouvellements (demande de Hugo du 15/12/2026) : mois par mois, les contrats qui arrivent à échéance,
 * leur montant, et le chiffre d'affaires de l'année (dont maintenance), pour repérer la période la plus chargée.
 *
 * Règles :
 * - une échéance compte dans le mois de sa date de fin ; son montant est celui de l'année suivante si elle est déjà créée,
 *   sinon celui de l'année qui se termine (même prix reconduit) ;
 * - après la dernière année enregistrée, le contrat est reconduit d'année en année (« prévu ») ;
 * - les prestations résiliées, suspendues ou archivées, et les années marquées « Résilié », ne comptent pas.
 */

export type StatutRenouvellement = "renouvele" | "signe" | "a_renouveler" | "en_retard" | "prevu";
export const STATUTS_RENOUVELLEMENT: Record<StatutRenouvellement, string> = {
  renouvele: "Renouvelé",
  signe: "Devis signé",
  a_renouveler: "À renouveler",
  en_retard: "Échéance passée, pas renouvelé",
  prevu: "Prévu (reconduction)",
};
/** Statuts dont le montant est acquis. */
export const ACQUIS: StatutRenouvellement[] = ["renouvele", "signe"];

export type Renouvellement = {
  date: string;
  prestationId: string;
  libelle: string;
  type: TypePrestation;
  maintenance: boolean;
  siteId: string;
  siteNom: string;
  clientNom: string;
  ht: number;
  ttc: number;
  statut: StatutRenouvellement;
};

export type Mois = { cle: string; debut: string; renouvellements: Renouvellement[]; ht: number; ttc: number; htAcquis: number; nombre: number };

export type Previsionnel = {
  debut: string;
  fin: string;
  mois: Mois[];
  total: { ht: number; ttc: number; nombre: number; htMaintenance: number; ttcMaintenance: number; htAcquis: number };
  pic: Mois | null;
  /** Échéances déjà passées et toujours pas renouvelées (avant la fenêtre ou dedans), à traiter en priorité. */
  enRetard: Renouvellement[];
};

export type ContratPrevisionnel = {
  id: string;
  type: TypePrestation;
  libelle: string;
  siteId: string;
  siteNom: string;
  clientNom: string;
  periodes: { debut: string; echeance: string; ht: number; ttc: number; etape: EtapePeriode }[];
};

/** Calcul pur (testé sans base) sur la fenêtre [debut, fin]. */
export function calculerPrevisionnel(contrats: ContratPrevisionnel[], debut: string, fin: string, aujourdhui: string): Previsionnel {
  const tous: Renouvellement[] = [];
  const enRetard: Renouvellement[] = [];
  for (const c of contrats) {
    const ps = [...c.periodes].sort((a, b) => a.debut.localeCompare(b.debut));
    const base = { prestationId: c.id, libelle: c.libelle, type: c.type, maintenance: inclutMaintenance(c.type), siteId: c.siteId, siteNom: c.siteNom, clientNom: c.clientNom };
    ps.forEach((p, i) => {
      const suivante = ps[i + 1];
      if (p.etape === "resilie") return;
      const prix = suivante ?? p;
      let statut: StatutRenouvellement;
      if (suivante || p.etape === "confirme") statut = "renouvele";
      else if (p.etape === "devis_signe") statut = "signe";
      else statut = p.echeance < aujourdhui ? "en_retard" : "a_renouveler";
      const r: Renouvellement = { ...base, date: p.echeance, ht: prix.ht, ttc: prix.ttc, statut };
      if (statut === "en_retard") enRetard.push(r);
      if (p.echeance >= debut && p.echeance <= fin) tous.push(r);
    });
    // Reconduction d'année en année après la dernière année enregistrée (sauf résiliée).
    const derniere = ps.at(-1);
    if (derniere && derniere.etape !== "resilie") {
      let echeance = ajouterAns(derniere.echeance, 1);
      for (let n = 0; n < 5 && echeance <= fin; n += 1, echeance = ajouterAns(echeance, 1))
        if (echeance >= debut) tous.push({ ...base, date: echeance, ht: derniere.ht, ttc: derniere.ttc, statut: "prevu" });
    }
  }
  const mois: Mois[] = [];
  for (let m = `${debut.slice(0, 7)}-01`; m <= fin; m = ajouterMois(m, 1)) {
    const cle = m.slice(0, 7);
    const liste = tous.filter((r) => r.date.startsWith(cle)).sort((a, b) => a.date.localeCompare(b.date) || a.siteNom.localeCompare(b.siteNom, "fr"));
    mois.push({
      cle, debut: m, renouvellements: liste, nombre: liste.length,
      ht: liste.reduce((s, r) => s + r.ht, 0), ttc: liste.reduce((s, r) => s + r.ttc, 0),
      htAcquis: liste.filter((r) => ACQUIS.includes(r.statut)).reduce((s, r) => s + r.ht, 0),
    });
  }
  const somme = (f: (r: Renouvellement) => boolean, k: "ht" | "ttc") => tous.filter(f).reduce((s, r) => s + r[k], 0);
  // Mois le plus chargé : le plus de renouvellements, puis le plus gros montant.
  const pic = mois.reduce<Mois | null>((meilleur, m) => (m.nombre > 0 && (!meilleur || m.nombre > meilleur.nombre || (m.nombre === meilleur.nombre && m.ht > meilleur.ht)) ? m : meilleur), null);
  return {
    debut, fin, mois, pic,
    total: {
      ht: somme(() => true, "ht"), ttc: somme(() => true, "ttc"), nombre: tous.length,
      htMaintenance: somme((r) => r.maintenance, "ht"), ttcMaintenance: somme((r) => r.maintenance, "ttc"),
      htAcquis: somme((r) => ACQUIS.includes(r.statut), "ht"),
    },
    enRetard: enRetard.sort((a, b) => a.date.localeCompare(b.date)),
  };
}

export type Vue = { code: string; libelle: string; debut: string; fin: string };

/** Fenêtres proposées : les 12 prochains mois (mois en cours compris), l'année en cours et la suivante. */
export function vuesPrevisionnel(aujourdhui = aujourdhuiParis()): Vue[] {
  const annee = Number(aujourdhui.slice(0, 4));
  const debutMois = `${aujourdhui.slice(0, 7)}-01`;
  return [
    { code: "12", libelle: "12 prochains mois", debut: debutMois, fin: ajouterJours(ajouterMois(debutMois, 12), -1) },
    { code: String(annee), libelle: `Année ${annee}`, debut: `${annee}-01-01`, fin: `${annee}-12-31` },
    { code: String(annee + 1), libelle: `Année ${annee + 1}`, debut: `${annee + 1}-01-01`, fin: `${annee + 1}-12-31` },
  ];
}

const iso = (v: string | Date) => (typeof v === "string" ? v.slice(0, 10) : v.toISOString().slice(0, 10));

export async function lirePrevisionnel(base: Requetable, vue: Vue, aujourdhui = aujourdhuiParis()): Promise<Previsionnel> {
  const l = await lignes<{
    id: string; kind: TypePrestation; label: string | null; site_id: string; site_name: string; client_name: string;
    starts_on: string | Date; ends_on: string | Date; price_ht_cents: number; price_ttc_cents: number; stage: EtapePeriode;
  }>(
    base,
    `SELECT sv.id, sv.kind, sv.label, s.id AS site_id, s.name AS site_name, c.name AS client_name,
            p.starts_on, p.ends_on, p.price_ht_cents, p.price_ttc_cents, p.stage
       FROM services sv
       JOIN sites s ON s.id = sv.site_id
       JOIN clients c ON c.id = s.client_id
       JOIN service_periods p ON p.service_id = sv.id
      WHERE sv.status = 'actif' AND sv.archived_at IS NULL AND s.archived_at IS NULL AND c.archived_at IS NULL`,
  );
  const contrats = new Map<string, ContratPrevisionnel>();
  for (const x of l) {
    let c = contrats.get(x.id);
    if (!c) {
      c = { id: x.id, type: x.kind, libelle: x.label || TYPES_PRESTATION[x.kind], siteId: x.site_id, siteNom: x.site_name, clientNom: x.client_name, periodes: [] };
      contrats.set(x.id, c);
    }
    c.periodes.push({ debut: iso(x.starts_on), echeance: iso(x.ends_on), ht: Number(x.price_ht_cents), ttc: Number(x.price_ttc_cents), etape: x.stage });
  }
  return calculerPrevisionnel([...contrats.values()], vue.debut, vue.fin, aujourdhui);
}
