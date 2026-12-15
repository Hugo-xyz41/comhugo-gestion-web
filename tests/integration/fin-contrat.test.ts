/** Envoi automatique de fin de contrat sur base réelle : interrupteur, copie à Hugo, anti-doublon, arrêt, préproduction. */
import { randomUUID } from "node:crypto";
import type { Pool } from "mysql2/promise";
import nodemailer, { type Transporter } from "nodemailer";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { executer, lignes } from "@/lib/db";
import { creerClient } from "@/lib/metier/clients";
import { creerContact } from "@/lib/metier/contacts";
import { ajouterJours, aujourdhuiParis } from "@/lib/metier/dates";
import { CODE_MODELE_RELANCE_FIN, lireEmail, modeleRappelParDefaut, modifierReglagesSmtp } from "@/lib/metier/emails";
import { creerPrestation, lirePrestation } from "@/lib/metier/prestations";
import { lireReglages, modifierReglagesFinContrat } from "@/lib/metier/reglages";
import { envoyerFinsDeContrat, lancerFinsDeContrat, palierDu, prochainsEnvois, suiviEnvoisAuto } from "@/lib/metier/relances-auto";
import { creerSite } from "@/lib/metier/sites";
import { preparerBase, URL_TEST } from "./base";

const auteur = { userId: randomUUID(), contexte: { ip: "203.0.113.49", userAgent: "vitest" } };

function serveur() {
  const envois: { subject: string; html: string; to: unknown; cc?: unknown; bcc?: unknown }[] = [];
  const transport: Transporter = nodemailer.createTransport({
    name: "simule", version: "1",
    send(c: { data: (typeof envois)[number] }, rappel: (e: Error | null, i?: unknown) => void) {
      envois.push(c.data);
      rappel(null, { messageId: "<x@comhugo.xyz>", response: "250 Ok", accepted: [], rejected: [] });
    },
  } as never);
  return { transport, envois };
}
function idDe(r: { ok: boolean } & ({ id: string } | { erreur: string; champs?: unknown })): string {
  if (!r.ok || !("id" in r)) throw new Error(JSON.stringify(r));
  return r.id;
}

describe.skipIf(!URL_TEST)("e-mails de fin de contrat automatiques", () => {
  let pool: Pool;
  let site = "";
  let siteSansContact = "";
  const auj = aujourdhuiParis();

  /** Prestation dont la fin tombe dans `jours` jours ; ajoutée il y a un mois, sauf `nouvelle` (ajoutée à l'instant). */
  async function prestation(type: string, jours: number, surSite = site, nouvelle = false) {
    const fin = ajouterJours(auj, jours);
    const debut = ajouterJours(fin, -365);
    const id = idDe(await creerPrestation(pool, surSite, {
      type, intitule: `${type}-${jours}-${randomUUID().slice(0, 4)}`, formule: "", description: "", debut_contrat: "", statut: "", notes: "",
      debut, echeance: fin, limite_devis: "", ht: "180", tva: "", notes_periode: "", etape: "",
    }, auteur));
    const periode = (await lirePrestation(pool, id))!.periode!.id;
    if (!nouvelle) await executer(pool, "UPDATE service_periods SET created_at = created_at - INTERVAL 30 DAY WHERE id = ?", [periode]);
    return periode;
  }
  const activer = (actif: boolean) => modifierReglagesFinContrat(pool, { actif: actif ? "oui" : "non", paliers: "90, 60, 45, 30, 15, 7" }, auteur);

  beforeAll(async () => {
    pool = await preparerBase();
    await modifierReglagesSmtp(pool, {
      hote: "mail.comhugo.xyz", port: "465", chiffrement: "ssl", utilisateur: "contact@comhugo.xyz", mot_de_passe: "secret-de-test",
      nom_expediteur: "Com'Hugo", email_expediteur: "contact@comhugo.xyz", repondre_a: "", copie_cachee: "copie@comhugo.xyz",
    }, auteur);
    const client = idDe(await creerClient(pool, { nom: "Fleurs Durand", statut: "actif", notes: "" }, auteur));
    const vide = { prenom: "", nom: "", fonction: "", email: "", email_secondaire: "", telephone: "", adresse: "", code_postal: "", ville: "", pays: "", notes: "" };
    const contact = idDe(await creerContact(pool, client, { ...vide, prenom: "Léa", nom: "Durand", email: "lea@fleurs.example" }, auteur));
    site = idDe(await creerSite(pool, client, { nom: "Fleurs Durand", url: "fleurs.example", type_site: "vitrine", contact_principal: contact, date_debut: "", type_debut: "", notes: "" }, auteur));
    const autre = idDe(await creerClient(pool, { nom: "Sans Contact", statut: "actif", notes: "" }, auteur));
    siteSansContact = idDe(await creerSite(pool, autre, { nom: "Muet", url: "muet.example", type_site: "vitrine", contact_principal: "", date_debut: "", type_debut: "", notes: "" }, auteur));
  });
  afterAll(async () => pool?.end());

  it("désactivé : rien ne part (même un palier du jour) ; l'aperçu le montre quand même", async () => {
    const periode = await prestation("maintenance", 30);
    expect((await lireReglages(pool)).finContratAuto).toBe(false);
    const s = serveur();
    expect(await envoyerFinsDeContrat(pool, { environnement: "production", transport: s.transport })).toEqual({ envoyes: 0, erreurs: 0, ignores: [] });
    expect(s.envois).toHaveLength(0);
    expect((await prochainsEnvois(pool, 30)).filter((e) => e.periodeId === periode).map((e) => [e.date, e.palier])).toEqual([[auj, 30], [ajouterJours(auj, 15), 15], [ajouterJours(auj, 23), 7]]);
    await executer(pool, "UPDATE services SET archived_at = UTC_TIMESTAMP(3) WHERE id = (SELECT service_id FROM service_periods WHERE id = ?)", [periode]);
  });

  it("activé : modèle HTML de maintenance au client, Hugo en copie, « Expiration dans 45 jours », une seule fois", async () => {
    expect((await activer(true)).ok).toBe(true);
    const maintenance = await prestation("maintenance", 45);
    const hebergement = await prestation("hebergement", 45); // pas de modèle HTML relié : rien d'automatique
    const loin = await prestation("maintenance", 50); // entre deux paliers : rien aujourd'hui
    const s = serveur();
    const bilan = await envoyerFinsDeContrat(pool, { environnement: "production", transport: s.transport });
    expect(bilan).toMatchObject({ envoyes: 1, erreurs: 0 });
    expect(s.envois).toHaveLength(1);
    const m = s.envois[0];
    expect(m.to).toMatchObject({ address: "lea@fleurs.example" });
    expect(m.cc).toBe("copie@comhugo.xyz");
    expect(m.bcc).toBeUndefined(); // déjà en copie visible : pas de copie cachée en double
    expect(m.html).toContain("Expiration dans 45 jours");
    expect(m.html).toContain("arrive à échéance dans 45 jours");
    const [e] = await lignes<{ id: string; kind: string; auto_step: number; status: string }>(pool, "SELECT id, kind, auto_step, status FROM outbound_emails WHERE period_id = ?", [maintenance]);
    expect(e).toMatchObject({ kind: "fin_contrat", auto_step: 45, status: "envoye" });
    expect((await lireEmail(pool, e.id))!).toMatchObject({ copie: "copie@comhugo.xyz", palier: 45, type: "fin_contrat" });
    expect(await lignes(pool, "SELECT id FROM outbound_emails WHERE period_id IN (?, ?)", [hebergement, loin])).toEqual([]);
    // Deuxième passage le même jour : rien de plus.
    const s2 = serveur();
    expect((await envoyerFinsDeContrat(pool, { environnement: "production", transport: s2.transport })).envoyes).toBe(0);
    expect(s2.envois).toHaveLength(0);
    // Les rappels proposent alors la relance en texte simple.
    expect((await modeleRappelParDefaut(pool, "maintenance"))?.code).toBe(CODE_MODELE_RELANCE_FIN);
    expect((await modeleRappelParDefaut(pool, "hebergement"))?.format).toBe("texte");
    // Page « E-mails automatiques » : recherche par site, paliers envoyés / prévus / non envoyés.
    const [suivi] = await suiviEnvoisAuto(pool, "fleurs");
    expect(suivi.siteNom).toBe("Fleurs Durand");
    const k = suivi.contrats.find((x) => x.periodeId === maintenance)!;
    expect(k.paliers.map((p) => [p.palier, p.etat])).toEqual([[90, "non_envoye"], [60, "non_envoye"], [45, "envoye"], [30, "prevu"], [15, "prevu"], [7, "prevu"], [-30, "prevu"]]);
    expect(suivi.contrats.some((x) => x.periodeId === loin)).toBe(true); // contrat à venir, sans e-mail encore
    expect(await suiviEnvoisAuto(pool, "introuvable-xyz")).toEqual([]);
    expect((await suiviEnvoisAuto(pool)).map((x) => x.siteNom)).toEqual(["Fleurs Durand"]);
  });

  it("arrêt dès le devis signé ; client sans contact signalé ; préproduction : adresse de test seule, sans copie", async () => {
    const signee = await prestation("maintenance", 60);
    await executer(pool, "UPDATE service_periods SET stage = 'devis_signe' WHERE id = ?", [signee]);
    await prestation("maintenance", 60, siteSansContact);
    const testee = await prestation("maintenance", 15);
    const s = serveur();
    const bilan = await envoyerFinsDeContrat(pool, { environnement: "preproduction", redirection: "essai@comhugo.xyz", transport: s.transport });
    expect(bilan.envoyes).toBe(1);
    expect(bilan.ignores).toEqual([{ site: "Muet", raison: "aucun contact avec une adresse e-mail" }]);
    expect(s.envois[0].to).toBe("essai@comhugo.xyz");
    expect(s.envois[0].cc).toBeUndefined();
    expect(s.envois[0].subject.startsWith("[PRÉPROD] ")).toBe(true);
    expect(await lignes(pool, "SELECT id FROM outbound_emails WHERE period_id = ?", [signee])).toEqual([]);
    expect((await lignes<{ n: number }>(pool, "SELECT COUNT(*) AS n FROM outbound_emails WHERE period_id = ?", [testee]))[0].n).toBe(1);
  });

  it("développement : refusé avant tout envoi, brouillon annulé et palier libéré pour un nouvel essai", async () => {
    const periode = await prestation("maintenance", 7);
    const bilan = await envoyerFinsDeContrat(pool, { environnement: "development", transport: serveur().transport });
    expect(bilan.envoyes).toBe(0);
    const [e] = await lignes<{ status: string; auto_step: number | null }>(pool, "SELECT status, auto_step FROM outbound_emails WHERE period_id = ?", [periode]);
    expect(e).toEqual({ status: "annule", auto_step: null });
    await activer(false);
  });

  it("J+30 : « maintenance expirée » une seule fois pour un contrat de maintenance non renouvelé, Hugo en copie", async () => {
    await activer(true);
    const expiree = await prestation("maintenance", -30);
    const rattrapee = await prestation("maintenance", -33); // serveur arrêté 3 jours : rattrapé
    const tropVieille = await prestation("maintenance", -40); // au-delà du rattrapage : rien
    const hebergement = await prestation("hebergement", -30); // pas une maintenance : rien
    const signee = await prestation("maintenance", -30);
    await executer(pool, "UPDATE service_periods SET stage = 'devis_signe' WHERE id = ?", [signee]);
    // Renouvelée (une période suivante existe) : rien.
    const renouvelee = await prestation("maintenance", -30);
    await executer(
      pool,
      `INSERT INTO service_periods (id, service_id, starts_on, ends_on, quote_deadline, deadline_set_on, price_ht_cents, vat_rate_bp, price_ttc_cents, stage, created_at, updated_at)
       SELECT UUID(), service_id, ?, ?, ?, ?, 18000, 2000, 21600, 'en_cours', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3) FROM service_periods WHERE id = ?`,
      [ajouterJours(auj, -29), ajouterJours(auj, 335), ajouterJours(auj, 300), auj, renouvelee],
    );
    // Prévu dans l'aperçu tant qu'il n'est pas parti.
    expect((await prochainsEnvois(pool, 30)).filter((e) => e.palier === -30).map((e) => e.periodeId).sort()).toEqual([expiree, rattrapee].sort());
    const s = serveur();
    expect((await envoyerFinsDeContrat(pool, { environnement: "production", transport: s.transport })).erreurs).toBe(0);
    const fins = s.envois.filter((m) => m.html.includes("Votre site n'est plus suivi."));
    expect(fins).toHaveLength(2);
    expect(fins[0].html).toContain("Le contrat de maintenance de votre site web est arrivé");
    expect(fins[0].html).not.toContain("<!-- ANALYTICS");
    expect(fins[0].subject).toBe("Le contrat de maintenance de votre site Fleurs Durand est terminé");
    expect(fins[0].cc).toBe("copie@comhugo.xyz");
    const envoyes = await lignes<{ period_id: string; auto_step: number; kind: string }>(pool, "SELECT period_id, auto_step, kind FROM outbound_emails WHERE auto_step = -30");
    expect(envoyes.map((e) => e.period_id).sort()).toEqual([expiree, rattrapee].sort());
    expect(envoyes.every((e) => e.kind === "fin_contrat")).toBe(true);
    expect(await lignes(pool, "SELECT id FROM outbound_emails WHERE period_id IN (?, ?, ?, ?)", [tropVieille, hebergement, signee, renouvelee])).toEqual([]);
    // Jamais deux fois.
    const s2 = serveur();
    await envoyerFinsDeContrat(pool, { environnement: "production", transport: s2.transport });
    expect(s2.envois.filter((m) => m.html.includes("Votre site n'est plus suivi."))).toHaveLength(0);
    // Suivi par site : « J+30 » envoyé.
    const [suivi] = await suiviEnvoisAuto(pool, "fleurs");
    expect(suivi.contrats.find((x) => x.periodeId === expiree)!.paliers.at(-1)).toMatchObject({ palier: -30, etat: "envoye" });
    // Option « non » dans Règles : plus rien après la fin.
    expect((await modifierReglagesFinContrat(pool, { actif: "oui", paliers: "90, 60, 45, 30, 15, 7", expiree: "non" }, auteur)).ok).toBe(true);
    expect((await lireReglages(pool)).expireeAuto).toBe(false);
    await prestation("maintenance", -30);
    const s3 = serveur();
    await envoyerFinsDeContrat(pool, { environnement: "production", transport: s3.transport });
    expect(s3.envois.filter((m) => m.html.includes("Votre site n'est plus suivi."))).toHaveLength(0);
    await activer(false);
  });

  it("contrat ajouté tard (moins de 7 jours) : « expire dans N jours » part tout de suite, puis les paliers suivants ; un ancien contrat attend", async () => {
    await activer(true);
    const nouveau16 = await prestation("maintenance", 16, site, true); // comme un site ajouté le 16/12 pour une fin au 01/01
    const nouveau50 = await prestation("maintenance", 50, site, true);
    const loin = await prestation("maintenance", 120, site, true); // pas encore dans la fenêtre des paliers : rien
    const ancien = await prestation("maintenance", 16); // ajouté il y a un mois : palier J-30 manqué depuis 14 jours, rien
    expect((await prochainsEnvois(pool, 30)).filter((e) => e.periodeId === nouveau16).map((e) => [e.date, e.palier])).toEqual([[auj, 30], [ajouterJours(auj, 1), 15], [ajouterJours(auj, 9), 7]]);
    const s = serveur();
    await envoyerFinsDeContrat(pool, { environnement: "production", transport: s.transport });
    const parPeriode = await lignes<{ period_id: string; auto_step: number }>(pool, "SELECT period_id, auto_step FROM outbound_emails WHERE period_id IN (?, ?, ?, ?)", [nouveau16, nouveau50, loin, ancien]);
    expect(parPeriode.map((e) => [e.period_id, Number(e.auto_step)]).sort()).toEqual([[nouveau16, 30], [nouveau50, 60]].sort());
    const mail = s.envois.find((m) => m.html.includes("dans 16 jours"))!;
    expect(mail.html).toContain("arrive à échéance dans 16 jours");
    expect(mail.to).toMatchObject({ address: "lea@fleurs.example" });
    // Déjà prévenu : plus de rattrapage, on attend le palier suivant (J-15 demain).
    const s2 = serveur();
    await envoyerFinsDeContrat(pool, { environnement: "production", transport: s2.transport });
    expect(s2.envois).toHaveLength(0);
    expect(palierDu(ajouterJours(auj, 16), ajouterJours(auj, 1), [90, 60, 45, 30, 15, 7])).toBe(15);
  });

  it("passage léger après l'envoi du matin : seuls les contrats ajoutés dans la journée partent (toutes les 15 minutes)", async () => {
    await activer(true);
    const midi = new Date(`${auj}T11:00:00Z`);
    await executer(pool, "INSERT INTO job_runs (job, trigger_kind, run_date, status, started_at, finished_at) VALUES ('fin_contrat', 'planifie', ?, 'reussi', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))", [auj]);
    const ancien = await prestation("maintenance", 45); // palier du jour, mais l'envoi du matin est déjà passé : pas de deuxième envoi aujourd'hui
    await executer(pool, "DELETE FROM outbound_emails WHERE period_id = ?", [ancien]);
    expect(await lancerFinsDeContrat(pool, { environnement: "production", transport: serveur().transport, maintenant: midi })).toEqual({ lance: false, raison: "déjà fait aujourd'hui" });
    const ajoute = await prestation("maintenance", 20, site, true);
    const s = serveur();
    const r = await lancerFinsDeContrat(pool, { environnement: "production", transport: s.transport, maintenant: midi });
    expect(r).toMatchObject({ lance: true, bilan: { envoyes: 1 } });
    expect(s.envois[0].html).toContain("dans 20 jours");
    expect(await lignes(pool, "SELECT id FROM outbound_emails WHERE period_id = ?", [ancien])).toEqual([]);
    expect(await lancerFinsDeContrat(pool, { environnement: "production", transport: serveur().transport, maintenant: midi })).toEqual({ lance: false, raison: "déjà fait aujourd'hui" });
    const [{ n }] = await lignes<{ n: number }>(pool, "SELECT COUNT(*) AS n FROM outbound_emails WHERE period_id = ?", [ajoute]);
    expect(Number(n)).toBe(1);
    await activer(false);
  });
});
