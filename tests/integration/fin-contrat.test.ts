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
import { envoyerFinsDeContrat, prochainsEnvois, suiviEnvoisAuto } from "@/lib/metier/relances-auto";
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

  /** Prestation dont la fin tombe dans `jours` jours. */
  async function prestation(type: string, jours: number, surSite = site) {
    const fin = ajouterJours(auj, jours);
    const debut = ajouterJours(fin, -365);
    const id = idDe(await creerPrestation(pool, surSite, {
      type, intitule: `${type}-${jours}-${randomUUID().slice(0, 4)}`, formule: "", description: "", debut_contrat: "", statut: "", notes: "",
      debut, echeance: fin, limite_devis: "", ht: "180", tva: "", notes_periode: "", etape: "",
    }, auteur));
    return (await lirePrestation(pool, id))!.periode!.id;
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

  it("activé : modèle HTML de maintenance au client, Hugo en copie, « Fin du contrat dans 45 jours », une seule fois", async () => {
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
    expect(m.html).toContain("Fin du contrat dans 45 jours");
    expect(m.html).toContain("Bonjour Léa ! Petit message amical : le contrat de maintenance de votre site Fleurs Durand");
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
    const fins = s.envois.filter((m) => m.html.includes("TERMINÉ"));
    expect(fins).toHaveLength(2);
    expect(fins[0].html).toContain("Le contrat de maintenance de votre site web est arrivé à expiration.");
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
    expect(s2.envois.filter((m) => m.html.includes("TERMINÉ"))).toHaveLength(0);
    // Suivi par site : « J+30 » envoyé.
    const [suivi] = await suiviEnvoisAuto(pool, "fleurs");
    expect(suivi.contrats.find((x) => x.periodeId === expiree)!.paliers.at(-1)).toMatchObject({ palier: -30, etat: "envoye" });
    // Option « non » dans Règles : plus rien après la fin.
    expect((await modifierReglagesFinContrat(pool, { actif: "oui", paliers: "90, 60, 45, 30, 15, 7", expiree: "non" }, auteur)).ok).toBe(true);
    expect((await lireReglages(pool)).expireeAuto).toBe(false);
    await prestation("maintenance", -30);
    const s3 = serveur();
    await envoyerFinsDeContrat(pool, { environnement: "production", transport: s3.transport });
    expect(s3.envois.filter((m) => m.html.includes("TERMINÉ"))).toHaveLength(0);
    await activer(false);
  });
});
