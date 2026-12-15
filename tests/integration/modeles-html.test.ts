/** Modèles HTML sur base réelle : proposition selon la prestation, choix du modèle, « dans N jours » recalculé, envoi, renvoi. */
import { randomUUID } from "node:crypto";
import type { Pool } from "mysql2/promise";
import nodemailer, { type Transporter } from "nodemailer";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { executer } from "@/lib/db";
import { delaiEcheance } from "@/lib/emails/format";
import { creerClient } from "@/lib/metier/clients";
import { creerContact } from "@/lib/metier/contacts";
import { aujourdhuiParis, joursEntre } from "@/lib/metier/dates";
import {
  appliquerModele,
  CODE_MODELE_RAPPEL,
  enregistrerModele,
  envoyerEmail,
  lireEmail,
  lireModele,
  listerModeles,
  modifierBrouillon,
  modifierReglagesSmtp,
  preparerEmailRappel,
  renvoyerEmail,
} from "@/lib/metier/emails";
import { creerPrestation, lirePrestation } from "@/lib/metier/prestations";
import { actualiserRappels, listerRappelsPrestation } from "@/lib/metier/rappels";
import { creerSite } from "@/lib/metier/sites";
import { preparerBase, URL_TEST } from "./base";

const auteur = { userId: randomUUID(), contexte: { ip: "203.0.113.43", userAgent: "vitest" } };
const prod = { environnement: "production" };

function serveur() {
  const envois: { subject: string; html: string; text: string; to: unknown }[] = [];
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

describe.skipIf(!URL_TEST)("modèles HTML sur base réelle", () => {
  let pool: Pool;
  let site = "";
  let n = 0;

  /** Prestation du type donné, échéance dans environ 50 jours, avec son rappel J-60 à traiter. */
  async function rappelPour(type: string) {
    n += 1;
    const auj = aujourdhuiParis();
    const debut = new Date(`${auj}T12:00:00Z`);
    debut.setUTCDate(debut.getUTCDate() - 315);
    const p = idDe(await creerPrestation(pool, site, {
      type, intitule: `presta-${n}`, formule: "", description: "", debut_contrat: "", statut: "", notes: "",
      debut: debut.toISOString().slice(0, 10), echeance: "", limite_devis: "", ht: "180", tva: "", notes_periode: "", etape: "",
    }, auteur));
    const periode = (await lirePrestation(pool, p))!.periode!;
    await actualiserRappels(pool, { periodeId: periode.id, aujourdhui: auj });
    const [rappel] = await listerRappelsPrestation(pool, p);
    if (!rappel) throw new Error("aucun rappel créé");
    return { rappel, echeance: periode.echeance as string };
  }

  beforeAll(async () => {
    pool = await preparerBase();
    await modifierReglagesSmtp(pool, {
      hote: "mail.comhugo.xyz", port: "465", chiffrement: "ssl", utilisateur: "contact@comhugo.xyz", mot_de_passe: "secret-de-test",
      nom_expediteur: "Com'Hugo", email_expediteur: "contact@comhugo.xyz", repondre_a: "", copie_cachee: "copie@comhugo.xyz",
    }, auteur);
    const client = idDe(await creerClient(pool, { nom: "Martin & <Fils>", statut: "actif", notes: "" }, auteur));
    const vide = { prenom: "", nom: "", fonction: "", email: "", email_secondaire: "", telephone: "", adresse: "", code_postal: "", ville: "", pays: "", notes: "" };
    const contact = idDe(await creerContact(pool, client, { ...vide, prenom: "Anne", nom: "Martin", email: "anne@martin.example" }, auteur));
    site = idDe(await creerSite(pool, client, { nom: "Site", url: "martin.example", type_site: "vitrine", contact_principal: contact, date_debut: "", type_debut: "", notes: "" }, auteur));
  });
  afterAll(async () => {
    await pool?.end();
  });

  it("le modèle de Hugo est installé, relié à la maintenance", async () => {
    const m = (await listerModeles(pool)).find((x) => x.code === "maintenance_fin_html")!;
    expect(m).toMatchObject({ format: "html", typePrestation: "maintenance", objet: "Suivi de maintenance de votre site web." });
    expect(m.corps).toContain("Expiration {{delai_echeance}}");
    expect(m.corps).toContain("Le contrat de maintenance de votre site web arrive bientôt");
  });

  it("maintenance : modèle HTML proposé d'office, « dans N jours » calculé sur l'échéance, envoyé tel quel", async () => {
    const { rappel, echeance } = await rappelPour("maintenance");
    const jours = joursEntre(aujourdhuiParis(), echeance);
    const id = idDe(await preparerEmailRappel(pool, rappel.id, auteur));
    const e = (await lireEmail(pool, id))!;
    expect(e).toMatchObject({ format: "html", type: "rappel", objet: "Suivi de maintenance de votre site web.", destinataire: "anne@martin.example" });
    expect(e.html).toContain(`Expiration ${delaiEcheance(jours)}`);
    expect(e.html).not.toContain("{{");
    expect(e.html).not.toContain('class="signature"'); // la signature de l'application n'est pas ajoutée : le modèle a la sienne
    expect(e.texte).toContain("RENOUVELER MA MAINTENANCE");
    expect(e.texte).not.toContain("<");
    // Le nombre de jours suit la date du jour : un brouillon préparé plus tôt est recalculé avant l'envoi.
    await executer(pool, "UPDATE outbound_emails SET body_source = REPLACE(body_source, ?, 'Expiration dans 99 jours') WHERE id = ?", [`Expiration ${delaiEcheance(jours)}`, id]);
    const s = serveur();
    expect((await envoyerEmail(pool, id, auteur, { ...prod, transport: s.transport })).ok).toBe(true);
    expect(s.envois[0].html).toContain(`Expiration ${delaiEcheance(jours)}`);
    expect(s.envois[0].html).toContain("Pourquoi une maintenance");
    expect(s.envois[0].text).toContain("Expiration");
    // Renvoi : copie identique, toujours en HTML.
    const r = await renvoyerEmail(pool, id, { destinataire: "anne@martin.example" }, auteur, { ...prod, transport: serveur().transport });
    expect(r.ok).toBe(true);
    expect((await lireEmail(pool, (r as { id: string }).id))!).toMatchObject({ format: "html", html: (await lireEmail(pool, id))!.html });
  });

  it("autre type de prestation : modèle texte proposé ; un autre modèle choisi remplace le brouillon", async () => {
    const { rappel } = await rappelPour("hebergement");
    const texte = idDe(await preparerEmailRappel(pool, rappel.id, auteur));
    expect((await lireEmail(pool, texte))!.format).toBe("texte");
    const html = (await listerModeles(pool)).find((m) => m.code === "maintenance_fin_html")!;
    const choisi = idDe(await preparerEmailRappel(pool, rappel.id, auteur, html.id));
    expect(choisi).not.toBe(texte);
    expect((await lireEmail(pool, texte))!.statut).toBe("annule");
    expect((await lireEmail(pool, choisi))!.format).toBe("html");
    expect(idDe(await preparerEmailRappel(pool, rappel.id, auteur, html.id))).toBe(choisi);
    expect(idDe(await preparerEmailRappel(pool, rappel.id, auteur))).toBe(choisi);
    // Modifier un brouillon HTML : objet et destinataire seulement, le corps reste celui du modèle.
    const avant = (await lireEmail(pool, choisi))!;
    expect((await modifierBrouillon(pool, choisi, { destinataire: "anne@martin.example", objet: "Nouvel objet", message: "écrasé ?" }, auteur)).ok).toBe(true);
    expect((await lireEmail(pool, choisi))!).toMatchObject({ objet: "Nouvel objet", source: avant.source, format: "html" });
  });

  it("enregistrer un modèle HTML : nettoyé, variables échappées, contrôles", async () => {
    const base = { nom: "Essai HTML", format: "html", type_prestation: "hebergement", objet: "Pour {{client}}" };
    const sansBody = await enregistrerModele(pool, null, { ...base, corps: "<p>bonjour</p>" }, auteur);
    expect(!sansBody.ok && sansBody.champs.corps).toContain("HTML complet");
    expect((await enregistrerModele(pool, null, { ...base, corps: "<body>{{inconnue}}</body>" }, auteur)).ok).toBe(false);
    expect((await enregistrerModele(pool, null, { ...base, type_prestation: "voiture", corps: "<body>x</body>" }, auteur)).ok).toBe(false);
    const id = idDe(await enregistrerModele(pool, null, { ...base, corps: '<html><body onload="x()"><script>alert(1)</script><p>{{client}}</p></body></html>' }, auteur));
    const m = (await lireModele(pool, id))!;
    expect(m.corps).toBe("<html><body><p>{{client}}</p></body></html>");
    expect((await enregistrerModele(pool, id, { ...base, format: "texte", corps: "texte" }, auteur)).ok).toBe(false);
    // Proposé désormais pour l'hébergement (le plus récent) ; nom du client échappé dans le HTML, pas dans l'objet.
    const { rappel } = await rappelPour("hebergement");
    const e = (await lireEmail(pool, idDe(await preparerEmailRappel(pool, rappel.id, auteur))))!;
    expect(e.html).toContain("<p>Martin &amp; &lt;Fils&gt;</p>");
    expect(e.objet).toBe("Pour Martin & <Fils>");
    // Un e-mail libre ne part pas d'un modèle HTML.
    expect(await appliquerModele(pool, id, null)).toBeNull();
    expect((await listerModeles(pool)).some((x) => x.code === CODE_MODELE_RAPPEL && x.format === "texte")).toBe(true);
  });
});
