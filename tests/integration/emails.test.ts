/**
 * E-mails sur base réelle, avec un serveur SMTP simulé (aucun message ne part vraiment) :
 * réglages chiffrés, brouillons, envoi confirmé sans double envoi, préproduction redirigée, erreurs, « à vérifier », renvoi, rappels.
 */
import { randomUUID } from "node:crypto";
import type { Pool } from "mysql2/promise";
import nodemailer, { type Transporter } from "nodemailer";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { executer, lignes } from "@/lib/db";
import { creerClient } from "@/lib/metier/clients";
import { creerContact } from "@/lib/metier/contacts";
import {
  annulerBrouillon,
  confirmerVerification,
  creerBrouillon,
  envoyerEmail,
  envoyerEssai,
  idModele,
  lireEmail,
  listerEmails,
  listerRenvois,
  modifierBrouillon,
  modifierReglagesSmtp,
  lireSignature,
  modifierSignature,
  preparerEmailRappel,
  renvoyerEmail,
  retablirSignature,
  contextePeriode,
} from "@/lib/metier/emails";
import { SIGNATURE_DEFAUT } from "@/lib/emails/signature";
import { historiqueClient } from "@/lib/metier/historique";
import { listerFormules } from "@/lib/metier/formules";
import { creerPrestation, lirePrestation } from "@/lib/metier/prestations";
import { actualiserRappels, listerRappelsPrestation } from "@/lib/metier/rappels";
import { creerSite } from "@/lib/metier/sites";
import { preparerBase, URL_TEST } from "./base";

const auteur = { userId: randomUUID(), contexte: { ip: "203.0.113.41", userAgent: "vitest" } };
const MOT_DE_PASSE = "Secret-SMTP-Tres-Long-42";
const smtp = (r: Partial<Record<string, string>> = {}) => ({
  hote: "mail.comhugo.xyz", port: "465", chiffrement: "ssl", utilisateur: "contact@comhugo.xyz", mot_de_passe: "",
  nom_expediteur: "Com'Hugo", email_expediteur: "contact@comhugo.xyz", repondre_a: "", copie_cachee: "copie@comhugo.xyz",
  ...r,
});

type Envoye = { to: unknown; bcc: unknown; subject: string; html: string; text: string };

/** Serveur simulé : enregistre chaque message « envoyé » ou échoue comme on le lui demande. */
function serveurSimule(echec?: { code?: string; command?: string; attente?: number }) {
  const envois: Envoye[] = [];
  const transport: Transporter = nodemailer.createTransport({
    name: "simule",
    version: "1",
    send(courrier: { data: Envoye }, rappel: (e: Error | null, info?: unknown) => void) {
      setTimeout(() => {
        if (echec) return rappel(Object.assign(new Error(`échec simulé ${echec.code ?? ""}`), echec));
        envois.push(courrier.data);
        rappel(null, { messageId: "<simule@comhugo.xyz>", response: "250 2.0.0 Ok: queued", accepted: [], rejected: [] });
      }, echec?.attente ?? 5);
    },
  } as never);
  return { transport, envois };
}

function idDe(r: { ok: boolean } & ({ id: string } | { erreur: string; champs?: unknown })): string {
  if (!r.ok || !("id" in r)) throw new Error(JSON.stringify(r));
  return r.id;
}

describe.skipIf(!URL_TEST)("e-mails sur base réelle", () => {
  let pool: Pool;
  let client = "";
  let autreClient = "";
  let site = "";
  const prod = { environnement: "production" };

  const brouillon = async (r: Partial<Record<string, string>> = {}) =>
    idDe(await creerBrouillon(pool, { client, destinataire: "anne@boulangerie.example", objet: "Votre site", message: "Bonjour **Anne**,\n\nMerci.", ...r }, auteur));

  beforeAll(async () => {
    pool = await preparerBase();
    client = idDe(await creerClient(pool, { nom: "Boulangerie Martin", statut: "actif", notes: "" }, auteur));
    autreClient = idDe(await creerClient(pool, { nom: "Fleuriste Durand", statut: "actif", notes: "" }, auteur));
    const vide = { prenom: "", nom: "", fonction: "", email: "", email_secondaire: "", telephone: "", adresse: "", code_postal: "", ville: "", pays: "", notes: "" };
    const contact = idDe(await creerContact(pool, client, { ...vide, prenom: "Anne", nom: "Martin", email: "anne@boulangerie.example" }, auteur));
    site = idDe(
      await creerSite(pool, client, { nom: "Boulangerie", url: "boulangerie.example", type_site: "vitrine", contact_principal: contact, date_debut: "", type_debut: "", notes: "" }, auteur),
    );
  });
  afterAll(async () => {
    await pool?.end();
  });

  describe("réglages SMTP", () => {
    it("mot de passe obligatoire la première fois, puis chiffré et jamais écrit au journal", async () => {
      const sans = await modifierReglagesSmtp(pool, smtp(), auteur);
      expect(sans.ok).toBe(false);
      expect(!sans.ok && sans.champs.mot_de_passe).toBeTruthy();
      expect((await modifierReglagesSmtp(pool, smtp({ mot_de_passe: MOT_DE_PASSE }), auteur)).ok).toBe(true);
      const [ligne] = await lignes<{ password_encrypted: string }>(pool, "SELECT password_encrypted FROM smtp_settings");
      expect(ligne.password_encrypted.startsWith("v1:")).toBe(true);
      expect(ligne.password_encrypted).not.toContain(MOT_DE_PASSE);
      // Vide = conservé.
      expect((await modifierReglagesSmtp(pool, smtp({ nom_expediteur: "Hugo" }), auteur)).ok).toBe(true);
      const [apres] = await lignes<{ password_encrypted: string }>(pool, "SELECT password_encrypted FROM smtp_settings");
      expect(apres.password_encrypted).toBe(ligne.password_encrypted);
      const [journal] = await lignes<{ n: number }>(pool, "SELECT COUNT(*) AS n FROM activity_log WHERE details LIKE ?", [`%${MOT_DE_PASSE}%`]);
      expect(Number(journal.n)).toBe(0);
      await modifierReglagesSmtp(pool, smtp(), auteur);
    });

    it("refuse un nom de serveur ou une adresse invalide, et un objet sur plusieurs lignes (injection d'en-tête)", async () => {
      const r = await modifierReglagesSmtp(pool, smtp({ hote: "mail.comhugo.xyz\r\nX", email_expediteur: "pas-une-adresse" }), auteur);
      expect(!r.ok && Object.keys(r.champs).sort()).toEqual(["email_expediteur", "hote"]);
      const b = await creerBrouillon(pool, { client, destinataire: "a@b.example", objet: "Objet\r\nBcc: pirate@exemple.fr", message: "x" }, auteur);
      expect(!b.ok && b.champs.objet).toBeTruthy();
      const d = await creerBrouillon(pool, { client, destinataire: "a@b.example, pirate@exemple.fr", objet: "o", message: "x" }, auteur);
      expect(!d.ok && d.champs.destinataire).toBeTruthy();
    });
  });

  describe("signature", () => {
    it("signature d'origine tant qu'elle n'est pas modifiée ; nettoyée à l'enregistrement ; rétablie sur demande", async () => {
      expect(await lireSignature(pool)).toMatchObject({ html: SIGNATURE_DEFAUT, personnalisee: false });
      expect((await modifierSignature(pool, { signature: "  " }, auteur)).ok).toBe(false);
      const page = '<!DOCTYPE html><html><head><title>t</title></head><body><table><tr><td onclick="x()">Hugo <script>alert(1)</script>Leroy</td></tr></table></body></html>';
      expect((await modifierSignature(pool, { signature: page }, auteur)).ok).toBe(true);
      expect(await lireSignature(pool)).toMatchObject({ html: "<table><tr><td>Hugo Leroy</td></tr></table>", personnalisee: true });
      const [journal] = await lignes<{ n: number }>(pool, "SELECT COUNT(*) AS n FROM activity_log WHERE action = 'signature_modifiee'");
      expect(Number(journal.n)).toBe(1);
      await retablirSignature(pool, auteur);
      expect(await lireSignature(pool)).toMatchObject({ html: SIGNATURE_DEFAUT, personnalisee: false });
    });

    it("e-mail texte : sans mise en page, signé ; une signature modifiée s'applique au brouillon déjà préparé ; le renvoi reste identique", async () => {
      await modifierReglagesSmtp(pool, smtp({ mot_de_passe: MOT_DE_PASSE }), auteur);
      const id = await brouillon({ message: "Bonjour Anne,\n\nVoici le devis.\n\nBien cordialement,\nHugo" });
      const avant = (await lireEmail(pool, id))!;
      expect(avant.html).toContain("Webdesign Freelance");
      expect(avant.html).not.toContain("#110020"); // plus de bandeau aux couleurs de Com'Hugo
      expect(avant.texte).toContain("Bien cordialement,\nHugo\n\n-- \nHugo Leroy / Com'Hugo");
      await modifierSignature(pool, { signature: "<p>Nouvelle signature</p>" }, auteur);
      const serveur = serveurSimule();
      expect((await envoyerEmail(pool, id, auteur, { ...prod, transport: serveur.transport })).ok).toBe(true);
      expect(serveur.envois[0].html).toContain("<p>Nouvelle signature</p>");
      expect(serveur.envois[0].html).not.toContain("Webdesign Freelance");
      expect(serveur.envois[0].text).toContain("-- \nNouvelle signature");
      // Le renvoi est la copie exacte du message parti, même si la signature change encore.
      await modifierSignature(pool, { signature: "<p>Troisième</p>" }, auteur);
      const copie = serveurSimule();
      expect((await renvoyerEmail(pool, id, { destinataire: "autre@boulangerie.example" }, auteur, { ...prod, transport: copie.transport })).ok).toBe(true);
      expect(copie.envois[0].html).toContain("<p>Nouvelle signature</p>");
      await retablirSignature(pool, auteur);
    });
  });

  describe("brouillons et envoi", () => {
    beforeEach(() => {
      delete process.env.APP_ENV;
    });

    it("un brouillon n'envoie rien ; il apparaît sur la fiche du bon client seulement", async () => {
      const id = await brouillon();
      const e = await lireEmail(pool, id);
      expect(e).toMatchObject({ statut: "brouillon", destinataire: "anne@boulangerie.example", nomDestinataire: "Anne Martin" });
      expect(e!.html).toContain("<b>Anne</b>");
      expect(e!.html).toContain("Hugo Leroy");
      expect((await listerEmails(pool, { clientId: client })).map((x) => x.id)).toContain(id);
      expect((await listerEmails(pool, { clientId: autreClient })).map((x) => x.id)).not.toContain(id);
      expect((await historiqueClient(pool, client)).some((h) => h.texte.startsWith("Brouillon d'e-mail créé"))).toBe(true);
    });

    it("production : part au destinataire avec copie cachée, une seule fois", async () => {
      const id = await brouillon({ objet: "Envoi réel" });
      const serveur = serveurSimule();
      const r = await envoyerEmail(pool, id, auteur, { ...prod, transport: serveur.transport });
      expect(r).toMatchObject({ ok: true, statut: "envoye" });
      expect(serveur.envois).toHaveLength(1);
      expect(serveur.envois[0]).toMatchObject({ subject: "Envoi réel", bcc: "copie@comhugo.xyz" });
      expect(JSON.stringify(serveur.envois[0].to)).toContain("anne@boulangerie.example");
      const e = await lireEmail(pool, id);
      expect(e).toMatchObject({ statut: "envoye", envoyeA: "anne@boulangerie.example", copieCachee: "copie@comhugo.xyz", environnement: "production" });
      expect(e!.envoyeLe).toBeInstanceOf(Date);
      // Déjà envoyé : un nouveau clic ne renvoie rien.
      expect((await envoyerEmail(pool, id, auteur, { ...prod, transport: serveur.transport })).ok).toBe(false);
      expect(serveur.envois).toHaveLength(1);
      expect(await modifierBrouillon(pool, id, { destinataire: "x@y.example", objet: "o", message: "m" }, auteur)).toMatchObject({ ok: false });
      expect(await annulerBrouillon(pool, id, auteur)).toMatchObject({ ok: false });
    });

    it("deux clics simultanés : un seul envoi", async () => {
      const id = await brouillon({ objet: "Double clic" });
      const serveur = serveurSimule();
      const resultats = await Promise.all([1, 2, 3].map(() => envoyerEmail(pool, id, auteur, { ...prod, transport: serveur.transport })));
      expect(resultats.filter((r) => r.ok)).toHaveLength(1);
      expect(serveur.envois).toHaveLength(1);
    });

    it("préproduction : uniquement l'adresse de test, objet préfixé, bandeau, sans copie cachée", async () => {
      const id = await brouillon({ objet: "Essai préprod" });
      const serveur = serveurSimule();
      const r = await envoyerEmail(pool, id, auteur, { environnement: "preproduction", redirection: "test@comhugo.xyz", transport: serveur.transport });
      expect(r.ok).toBe(true);
      const m = serveur.envois[0];
      expect(m.to).toBe("test@comhugo.xyz");
      expect(m.bcc).toBeUndefined();
      expect(m.subject).toBe("[PRÉPROD] Essai préprod");
      expect(m.html).toContain("anne@boulangerie.example");
      expect(m.html).toContain("Essai de préproduction");
      expect(await lireEmail(pool, id)).toMatchObject({ envoyeA: "test@comhugo.xyz", destinataire: "anne@boulangerie.example", copieCachee: null });
      // Le message conservé reste sans bandeau (un renvoi depuis la production serait propre).
      expect((await lireEmail(pool, id))!.html).not.toContain("Essai de préproduction");
    });

    it("préproduction sans adresse de test, développement, environnement absent : rien ne part, le brouillon reste", async () => {
      const id = await brouillon({ objet: "Bloqué" });
      const serveur = serveurSimule();
      for (const options of [{ environnement: "preproduction", redirection: "" }, { environnement: "development" }, {}]) {
        expect((await envoyerEmail(pool, id, auteur, { ...options, transport: serveur.transport })).ok).toBe(false);
      }
      expect(serveur.envois).toHaveLength(0);
      expect((await lireEmail(pool, id))!.statut).toBe("brouillon");
    });

    it("identifiants refusés : « erreur », corrigeable puis réessayé avec succès", async () => {
      const id = await brouillon({ objet: "Réessai" });
      const r = await envoyerEmail(pool, id, auteur, { ...prod, transport: serveurSimule({ code: "EAUTH", command: "AUTH PLAIN" }).transport });
      expect(r.ok).toBe(false);
      const e = await lireEmail(pool, id);
      expect(e!.statut).toBe("erreur");
      expect(e!.erreur).toContain("identifiant ou mot de passe SMTP refusé");
      expect((await modifierBrouillon(pool, id, { destinataire: "anne@boulangerie.example", objet: "Réessai 2", message: "m" }, auteur)).ok).toBe(true);
      const serveur = serveurSimule();
      expect((await envoyerEmail(pool, id, auteur, { ...prod, transport: serveur.transport })).ok).toBe(true);
      expect(serveur.envois[0].subject).toBe("Réessai 2");
    });

    it("pas de réponse pendant la transmission : « à vérifier », jamais retenté, puis vérifié par Hugo", async () => {
      const id = await brouillon({ objet: "Incertain" });
      const r = await envoyerEmail(pool, id, auteur, { ...prod, transport: serveurSimule({ code: "ETIMEDOUT", command: "DATA" }).transport });
      expect(r.ok).toBe(false);
      expect((await lireEmail(pool, id))!.statut).toBe("a_verifier");
      const serveur = serveurSimule();
      expect((await envoyerEmail(pool, id, auteur, { ...prod, transport: serveur.transport })).ok).toBe(false);
      expect(serveur.envois).toHaveLength(0);
      expect((await confirmerVerification(pool, id, true, auteur)).ok).toBe(true);
      expect((await lireEmail(pool, id))!.statut).toBe("envoye");
      expect((await confirmerVerification(pool, id, true, auteur)).ok).toBe(false);
    });

    it("envoi interrompu depuis plus de 10 minutes : « à vérifier »", async () => {
      const id = await brouillon({ objet: "Interrompu" });
      await executer(pool, "UPDATE outbound_emails SET status = 'envoi_en_cours', attempted_at = UTC_TIMESTAMP(3) - INTERVAL 20 MINUTE WHERE id = ?", [id]);
      expect((await lireEmail(pool, id))!.statut).toBe("a_verifier");
    });

    it("annuler un brouillon : il ne peut plus partir", async () => {
      const id = await brouillon({ objet: "Annulé" });
      expect((await annulerBrouillon(pool, id, auteur)).ok).toBe(true);
      expect((await envoyerEmail(pool, id, auteur, { ...prod, transport: serveurSimule().transport })).ok).toBe(false);
      expect((await listerEmails(pool, { clientId: client })).map((e) => e.id)).not.toContain(id);
    });
  });

  describe("renvoyer", () => {
    it("copie identique, à une autre adresse, reliée à l'original", async () => {
      const id = await brouillon({ objet: "À renvoyer" });
      await envoyerEmail(pool, id, auteur, { ...prod, transport: serveurSimule().transport });
      const original = (await lireEmail(pool, id))!;
      const serveur = serveurSimule();
      const r = await renvoyerEmail(pool, id, { destinataire: "Anne.Autre@Boulangerie.example" }, auteur, { ...prod, transport: serveur.transport });
      expect(r.ok).toBe(true);
      const renvoi = (await lireEmail(pool, idDe(r as { ok: true; id: string })))!;
      expect(renvoi).toMatchObject({ type: "renvoi", renvoiDe: id, destinataire: "anne.autre@boulangerie.example", statut: "envoye", clientId: client });
      expect(renvoi.html).toBe(original.html);
      expect(serveur.envois[0].html).toBe(original.html);
      expect((await listerRenvois(pool, id)).map((e) => e.id)).toEqual([renvoi.id]);
      expect((await lireEmail(pool, id))!.statut).toBe("envoye");
      expect((await historiqueClient(pool, client)).some((h) => h.texte.startsWith("E-mail renvoyé"))).toBe(true);
    });

    it("refusé pour un brouillon, et sans rien créer si l'environnement bloque l'envoi", async () => {
      const id = await brouillon({ objet: "Pas encore parti" });
      expect((await renvoyerEmail(pool, id, { destinataire: "a@b.example" }, auteur, prod)).ok).toBe(false);
      await envoyerEmail(pool, id, auteur, { ...prod, transport: serveurSimule().transport });
      expect((await renvoyerEmail(pool, id, { destinataire: "a@b.example" }, auteur, { environnement: "development" })).ok).toBe(false);
      expect(await listerRenvois(pool, id)).toEqual([]);
    });
  });

  describe("rappels", () => {
    it("« Préparer l'e-mail » : brouillon rempli depuis le modèle, un seul par rappel ; le rappel est traité à l'envoi", async () => {
      const prestation = idDe(
        await creerPrestation(pool, site, {
          type: "hebergement", intitule: "boulangerie.example", formule: "", description: "", debut_contrat: "", statut: "", notes: "",
          debut: "2029-07-01", echeance: "", limite_devis: "2030-05-31", ht: "120", tva: "", notes_periode: "", etape: "",
        }, auteur),
      );
      const periode = (await lirePrestation(pool, prestation))!.periode!.id;
      await actualiserRappels(pool, { periodeId: periode, aujourdhui: "2030-04-01" });
      const [rappel] = await listerRappelsPrestation(pool, prestation);
      const id = idDe(await preparerEmailRappel(pool, rappel.id, auteur));
      expect(idDe(await preparerEmailRappel(pool, rappel.id, auteur))).toBe(id);
      const e = (await lireEmail(pool, id))!;
      expect(e).toMatchObject({ type: "rappel", destinataire: "anne@boulangerie.example", rappelId: rappel.id, statut: "brouillon" });
      // Texte de Hugo (15/12/2026) : « contrat d'hébergement », date de fin, aucun prix (il figure uniquement sur le devis).
      expect(e.objet).toBe("Votre contrat d'hébergement arrive à échéance");
      expect(e.source).toContain("Bonjour Anne,");
      expect(e.source).toContain("votre contrat d'hébergement pour le site Boulangerie arrive à échéance le 30 juin 2030.");
      expect(e.source).not.toMatch(/€|HT/);
      expect(e.source).toContain("Je vous préparerai le devis correspondant.");
      expect(e.source).not.toContain("{{");
      // L'offre reste disponible pour un modèle qui l'utilise : hébergement seul, l'offre est l'hébergement.
      const offre = (await contextePeriode(pool, periode))!.variables.offre_renouvellement!;
      expect(offre).toContain("🌐 **Hébergement de votre site**");
      expect(offre).not.toMatch(/€|HT/);
      // Préparer ne traite pas le rappel ; l'envoi, si.
      expect((await listerRappelsPrestation(pool, prestation))[0].statut).toBe("a_traiter");
      await envoyerEmail(pool, id, auteur, { ...prod, transport: serveurSimule().transport });
      expect((await listerRappelsPrestation(pool, prestation))[0]).toMatchObject({ statut: "traite", note: "E-mail envoyé" });
    });

    it("maintenance : les formules n°1, n°2, n°3 de la même taille de site, avec leur résumé, sans aucun prix", async () => {
      const formules = Object.fromEntries((await listerFormules(pool)).map((f) => [f.code, f.id]));
      const prestation = idDe(
        await creerPrestation(pool, site, {
          type: "maintenance", intitule: "", formule: formules.vitrine_standard_2, description: "", debut_contrat: "", statut: "", notes: "",
          debut: "2029-08-01", echeance: "", limite_devis: "2030-06-30", ht: "650", tva: "", notes_periode: "", etape: "",
        }, auteur),
      );
      const periode = (await lirePrestation(pool, prestation))!.periode!.id;
      await actualiserRappels(pool, { periodeId: periode, aujourdhui: "2030-05-01" });
      const [rappel] = await listerRappelsPrestation(pool, prestation);
      const id = idDe(await preparerEmailRappel(pool, rappel.id, auteur, await idModele(pool, "rappel_renouvellement")));
      const e = (await lireEmail(pool, id))!;
      expect(e.format).toBe("texte");
      expect(e.source).toContain("votre contrat de maintenance pour le site Boulangerie");
      // Variable {{offre_renouvellement}} (plus utilisée par le rappel de Hugo, disponible pour ses modèles) :
      const offre = (await contextePeriode(pool, periode))!.variables.offre_renouvellement!;
      expect(offre).toContain("**n°1 — Maintenance Essentielle**\n🔒 Surveillance du site");
      expect(offre).toContain("**n°2 — Maintenance Classique** (votre formule actuelle)\nTout ce que comprend la n°1");
      expect(offre).toContain("**n°3 — Maintenance Premium**\nTout ce que comprend la n°2");
      expect(offre).not.toMatch(/€|HT\b/);
      expect(offre).toContain("OPTION : 🌐 Gestion du nom de domaine et de l'hébergement");
      expect(offre).not.toContain("Vitrine importante");
      await annulerBrouillon(pool, id, auteur);
    });

    it("client sans adresse e-mail : message clair, aucun brouillon", async () => {
      const sansContact = idDe(await creerClient(pool, { nom: "Garage Sans Mail", statut: "actif", notes: "" }, auteur));
      const s = idDe(await creerSite(pool, sansContact, { nom: "Garage", url: "garage.example", type_site: "vitrine", contact_principal: "", date_debut: "", type_debut: "", notes: "" }, auteur));
      const p = idDe(
        await creerPrestation(pool, s, {
          type: "hebergement", intitule: "garage.example", formule: "", description: "", debut_contrat: "", statut: "", notes: "",
          debut: "2029-07-01", echeance: "", limite_devis: "2030-05-31", ht: "100", tva: "", notes_periode: "", etape: "",
        }, auteur),
      );
      await actualiserRappels(pool, { periodeId: (await lirePrestation(pool, p))!.periode!.id, aujourdhui: "2030-04-01" });
      const [rappel] = await listerRappelsPrestation(pool, p);
      const r = await preparerEmailRappel(pool, rappel.id, auteur);
      expect(r.ok).toBe(false);
      expect(!r.ok && r.erreur).toContain("aucun contact");
      expect(await listerEmails(pool, { clientId: sansContact })).toEqual([]);
    });
  });

  it("essai des réglages : envoyé à l'adresse de copie, jamais listé avec les e-mails clients", async () => {
    const serveur = serveurSimule();
    expect((await envoyerEssai(pool, auteur, { ...prod, transport: serveur.transport })).ok).toBe(true);
    expect(serveur.envois[0].to).toMatchObject({ address: "copie@comhugo.xyz" });
    expect((await listerEmails(pool)).some((e) => e.type === "essai")).toBe(false);
  });
});
