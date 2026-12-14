/** Rapport quotidien sur base réelle : heure, une seule fois par jour, résumé à Hugo seul (une fois), règles d'envoi, historique, réglages. */
import { randomUUID } from "node:crypto";
import type { Pool } from "mysql2/promise";
import nodemailer, { type Transporter } from "nodemailer";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { lignes } from "@/lib/db";
import { compterAccueil } from "@/lib/metier/accueil";
import { creerClient } from "@/lib/metier/clients";
import { compterEmails, modifierReglagesSmtp } from "@/lib/metier/emails";
import { creerPrestation } from "@/lib/metier/prestations";
import { envoyerResume, lancerRapport, listerRapports, lireRapport, rapportsVoisins } from "@/lib/metier/rapport";
import { lireReglages, modifierReglagesRapport } from "@/lib/metier/reglages";
import { creerSite } from "@/lib/metier/sites";
import { preparerBase, URL_TEST } from "./base";

const auteur = { userId: randomUUID(), contexte: { ip: "203.0.113.43", userAgent: "vitest" } };
const vide = { intitule: "", formule: "", description: "", debut_contrat: "", statut: "", notes: "", echeance: "", limite_devis: "", tva: "", notes_periode: "", etape: "" };

type Envoye = { to: unknown; bcc: unknown; subject: string; text: string };
function serveurSimule() {
  const envois: Envoye[] = [];
  const transport: Transporter = nodemailer.createTransport({
    name: "simule",
    version: "1",
    send(courrier: { data: Envoye }, rappel: (e: Error | null, info?: unknown) => void) {
      setTimeout(() => {
        envois.push(courrier.data);
        rappel(null, { messageId: "<simule@comhugo.xyz>", response: "250 2.0.0 Ok: queued", accepted: [], rejected: [] });
      }, 5);
    },
  } as never);
  return { transport, envois };
}

function idDe(r: { ok: boolean } & ({ id: string } | { erreur: string; champs?: unknown })): string {
  if (!r.ok || !("id" in r)) throw new Error(JSON.stringify(r));
  return r.id;
}

/** 20 mai 2030 : 8 h 30 et 10 h 30 à Paris (heure d'été). */
const AVANT_9H = new Date("2030-05-20T06:30:00Z");
const APRES_9H = new Date("2030-05-20T08:30:00Z");
const LENDEMAIN = new Date("2030-05-21T08:30:00Z");

describe.skipIf(!URL_TEST)("rapport quotidien sur base réelle", () => {
  let pool: Pool;
  const prod = { environnement: "production", adresseApp: "https://gestor.wf" };

  beforeAll(async () => {
    pool = await preparerBase();
    const client = idDe(await creerClient(pool, { nom: "Boulangerie Martin", statut: "actif", notes: "" }, auteur));
    const site = idDe(await creerSite(pool, client, { nom: "Boulangerie", url: "boulangerie.example", type_site: "vitrine", contact_principal: "", date_debut: "", type_debut: "", notes: "" }, auteur));
    // Date limite dans 5 jours : devis à préparer, urgent.
    idDe(await creerPrestation(pool, site, { ...vide, type: "hebergement", intitule: "proche.example", debut: "2029-07-01", ht: "120", limite_devis: "2030-05-25" }, auteur));
    // Échéance passée : contrat arrivé à échéance, urgent.
    idDe(await creerPrestation(pool, site, { ...vide, type: "maintenance", debut: "2029-01-01", ht: "300" }, auteur));
    // Échéance lointaine : aucune intervention.
    idDe(await creerPrestation(pool, site, { ...vide, type: "hebergement_domaine", intitule: "loin.example", debut: "2030-03-01", ht: "180" }, auteur));
    await modifierReglagesSmtp(pool, {
      hote: "mail.comhugo.xyz", port: "465", chiffrement: "ssl", utilisateur: "contact@comhugo.xyz", mot_de_passe: "Secret-SMTP-Tres-Long-42",
      nom_expediteur: "Com'Hugo", email_expediteur: "contact@comhugo.xyz", repondre_a: "", copie_cachee: "copie@comhugo.xyz",
    }, auteur);
  });
  afterAll(async () => pool?.end());

  it("réglages : 9 h, résumé activé par défaut ; contrôles de saisie", async () => {
    expect(await lireReglages(pool)).toMatchObject({ heureRapport: 9, emailRapport: true, destinataireRapport: "" });
    expect(await modifierReglagesRapport(pool, { heure: "25", email: "peut-être", destinataire: "pas-une-adresse" }, auteur)).toMatchObject({
      ok: false, champs: { heure: expect.any(String), email: expect.any(String), destinataire: expect.any(String) },
    });
  });

  it("rien avant l'heure réglée", async () => {
    expect(await lancerRapport(pool, { declenchement: "planifie", maintenant: AVANT_9H, ...prod })).toEqual({ lance: false, raison: "avant 9 h" });
    expect(await lireRapport(pool, "2030-05-20")).toBeNull();
  });

  it("à 9 h passées : rapport calculé et enregistré, résumé envoyé une seule fois, à Hugo seul", async () => {
    const serveur = serveurSimule();
    const r = await lancerRapport(pool, { declenchement: "planifie", maintenant: APRES_9H, ...prod, transport: serveur.transport });
    expect(r).toMatchObject({ lance: true, jour: "2030-05-20", urgents: 2, aPrevoir: 0, email: "envoyé" });

    const rapport = (await lireRapport(pool, "2030-05-20"))!;
    expect(rapport.planifie).toBe(true);
    expect(rapport.contenu.elements.map((e) => e.rubrique).sort()).toEqual(["devis_a_preparer", "expires"]);
    expect(rapport.contenu.sansIntervention.a_jour.exemples).toEqual(["loin.example · Boulangerie"]);
    expect(rapport).toMatchObject({ emailStatut: "envoye", emailEnvoyeA: "copie@comhugo.xyz" });

    expect(serveur.envois).toHaveLength(1);
    expect(serveur.envois[0].subject).toBe("Rapport du 20 mai 2030 — 2 urgents, 0 à prévoir");
    expect(serveur.envois[0].bcc).toBeUndefined();
    expect(serveur.envois[0].text).toContain("https://gestor.wf/rapports/2030-05-20");

    // Second passage du même jour : rien de plus.
    const encore = await lancerRapport(pool, { declenchement: "planifie", maintenant: new Date("2030-05-20T09:30:00Z"), ...prod, transport: serveur.transport });
    expect(encore).toEqual({ lance: false, raison: "déjà fait aujourd'hui" });
    expect(serveur.envois).toHaveLength(1);
  });

  it("le résumé n'est jamais compté parmi les e-mails aux clients", async () => {
    expect(await compterEmails(pool)).toMatchObject({ brouillons: 0, problemes: 0 });
    const [{ n }] = await lignes<{ n: number }>(pool, "SELECT COUNT(*) AS n FROM outbound_emails WHERE kind = 'rapport' AND status = 'envoye'");
    expect(Number(n)).toBe(1);
    expect((await compterAccueil(pool, "2030-05-20")).emailsMois).toBe(0);
  });

  it("actualisation à la main : contenu recalculé, aucun e-mail", async () => {
    const serveur = serveurSimule();
    const r = await lancerRapport(pool, { declenchement: "manuel", maintenant: new Date("2030-05-20T12:00:00Z"), auteur, ...prod, transport: serveur.transport });
    expect(r).toMatchObject({ lance: true, email: "aucun (lancement manuel)" });
    expect(serveur.envois).toHaveLength(0);
    const rapport = (await lireRapport(pool, "2030-05-20"))!;
    expect(rapport.contenu.genereLe).toBe("2030-05-20T12:00:00.000Z");
    expect(rapport.planifie).toBe(true);
  });

  it("« M'envoyer ce résumé » : envoi à l'adresse réglée ; préproduction redirigée ; développement bloqué", async () => {
    expect((await modifierReglagesRapport(pool, { heure: "9", email: "oui", destinataire: "Hugo@Comhugo.xyz" }, auteur)).ok).toBe(true);
    const serveur = serveurSimule();
    expect(await envoyerResume(pool, "2030-05-20", auteur, { ...prod, transport: serveur.transport })).toMatchObject({ ok: true });
    expect(serveur.envois[0].to).toMatchObject({ address: "hugo@comhugo.xyz" });

    const preprod = serveurSimule();
    expect(await envoyerResume(pool, "2030-05-20", auteur, { environnement: "preproduction", redirection: "test@comhugo.xyz", transport: preprod.transport })).toMatchObject({ ok: true });
    expect(preprod.envois[0].to).toBe("test@comhugo.xyz");
    expect(preprod.envois[0].subject.startsWith("[PRÉPROD] ")).toBe(true);

    const dev = serveurSimule();
    const refus = await envoyerResume(pool, "2030-05-20", auteur, { environnement: "development", transport: dev.transport });
    expect(refus).toMatchObject({ ok: false });
    expect(dev.envois).toHaveLength(0);
    expect((await lireRapport(pool, "2030-05-20"))!.emailNote).toContain("développement");
    expect(await envoyerResume(pool, "2031-01-01", auteur, prod)).toMatchObject({ ok: false, erreur: "Rapport introuvable." });
  });

  it("résumé désactivé : le rapport du lendemain est calculé sans e-mail ; historique et navigation", async () => {
    expect((await modifierReglagesRapport(pool, { heure: "9", email: "non", destinataire: "" }, auteur)).ok).toBe(true);
    const serveur = serveurSimule();
    const r = await lancerRapport(pool, { declenchement: "planifie", maintenant: LENDEMAIN, ...prod, transport: serveur.transport });
    expect(r).toMatchObject({ lance: true, jour: "2030-05-21", email: "aucun (désactivé dans Règles)" });
    expect(serveur.envois).toHaveLength(0);
    expect((await listerRapports(pool)).map((x) => x.jour)).toEqual(["2030-05-21", "2030-05-20"]);
    expect(await rapportsVoisins(pool, "2030-05-21")).toEqual({ precedent: "2030-05-20", suivant: null });
    // L'ancien rapport reste tel qu'il était.
    expect((await lireRapport(pool, "2030-05-20"))!.contenu.genereLe).toBe("2030-05-20T12:00:00.000Z");
  });

  it("chiffres de l'accueil : sites sans maintenance, audits", async () => {
    expect(await compterAccueil(pool, "2030-05-20")).toEqual({ sitesSansMaintenance: 0, emailsMois: 0, auditsSeo: 0 });
  });
});
