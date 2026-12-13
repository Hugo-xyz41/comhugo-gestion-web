/** Vue en fiches (rangement par mois d'échéance) et contrôle des logos envoyés. */
import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { estLogoValide } from "@/lib/metier/logos";
import type { Prestation } from "@/lib/metier/prestations";
import { etatPeriode } from "@/lib/metier/renouvellements";
import type { Site } from "@/lib/metier/sites";
import { categorieEcheance, construireTableau, delaiCourt, echeancesParSite, tonEcheance } from "@/lib/metier/tableau";

const AUJ = "2026-12-13";

const site = (id: string, nom: string, r: Partial<Site> = {}): Site =>
  ({ id, nom, url: `https://${id}.example`, type_site: "vitrine", clientId: "c", clientNom: "Client", clientArchive: false, contactNom: null,
    contactArchive: false, heberge: false, logo: null, archiveLe: null, contact_principal: null, date_debut: null, type_debut: null, notes: null,
    creeLe: new Date(), modifieLe: new Date(), ...r }) as Site;

const prestation = (siteId: string, debut: string, echeance: string, ht: number, etape: "en_cours" | "resilie" | "devis_envoye" = "en_cours"): Prestation => {
  const periode = { id: `${siteId}-${echeance}`, prestationId: siteId, debut, echeance, limiteDevis: echeance, ht, taux: 2000, ttc: ht * 1.2, etape, notes: null, creeLe: new Date() };
  return { id: `${siteId}-${echeance}`, siteId, libelle: "Maintenance", type: "maintenance", periode, etat: etatPeriode(periode, AUJ) } as unknown as Prestation;
};

describe("vue en fiches", () => {
  const sites = [
    site("a", "Antirouille"),
    site("b", "Bourbon Café"),
    site("c", "Créapierre"),
    site("d", "Domaine résilié"),
    site("e", "Ancien site", { archiveLe: new Date() }),
  ];
  const prestations = [
    prestation("a", "2026-01-09", "2027-01-09", 30000),
    prestation("b", "2026-05-01", "2027-05-01", 45000),
    prestation("b", "2026-01-20", "2027-01-20", 12000), // la plus proche range la fiche
    prestation("c", "2025-04-30", "2026-04-30", 51000), // expirée : reste dans son mois, en rouge
    prestation("d", "2026-03-01", "2027-03-01", 20000, "resilie"),
  ];
  const colonnes = construireTableau(sites, prestations, [{ siteId: "a", siteNom: "Antirouille", url: "", clientId: "c", clientNom: "", alertes: [{ code: "ssl_expire", niveau: "urgent", message: "" }, { code: "wp_retard", niveau: "attention", message: "" }] }], AUJ);

  it("12 mois, Hors suivi, Archivés ; mois en cours repéré", () => {
    expect(colonnes.map((c) => c.titre)).toEqual([
      "Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre", "Hors suivi", "Archivés",
    ]);
    expect(colonnes.filter((c) => c.enCours).map((c) => c.titre)).toEqual(["Décembre"]);
  });

  it("chaque site rangé une seule fois, au mois de son échéance la plus proche", () => {
    const noms = Object.fromEntries(colonnes.map((c) => [c.titre, c.fiches.map((f) => f.site.nom)]));
    expect(noms.Janvier).toEqual(["Antirouille", "Bourbon Café"]);
    expect(noms.Mai).toEqual([]);
    expect(noms.Avril).toEqual(["Créapierre"]);
    expect(noms["Hors suivi"]).toEqual(["Domaine résilié"]);
    expect(noms["Archivés"]).toEqual(["Ancien site"]);
  });

  it("tarif annuel total, alertes techniques, couleur de l'échéance", () => {
    const bourbon = colonnes[0].fiches[1];
    expect(bourbon.tarifHt).toBe(57000);
    expect(bourbon.prestations).toHaveLength(2);
    const antirouille = colonnes[0].fiches[0];
    expect([antirouille.alertes, antirouille.alertesUrgentes]).toEqual([2, 1]);
    expect(tonEcheance(colonnes[3].fiches[0].principale!.etat)).toBe("rouge");
    expect(tonEcheance(antirouille.principale!.etat)).toBe("orange"); // dans 27 jours
    expect(tonEcheance(bourbon.principale!.etat)).toBe("orange");
  });

  it("échéances par site : résiliées écartées, la plus proche d'abord, type conservé", () => {
    const parSite = echeancesParSite(prestations);
    expect(parSite.get("b")!.map((l) => l.echeance)).toEqual(["2027-01-20", "2027-05-01"]);
    expect(parSite.get("b")![0].type).toBe("maintenance");
    expect(parSite.has("d")).toBe(false);
  });

  it("sans site archivé : pas de colonne « Archivés »", () => {
    expect(construireTableau(sites.slice(0, 1), [], [], AUJ).map((c) => c.titre).at(-1)).toBe("Hors suivi");
  });
});

describe("code couleur des échéances", () => {
  it("hébergement en vert, maintenance en bleu canard, les deux pour la formule complète", () => {
    expect(categorieEcheance("hebergement")).toBe("hebergement");
    expect(categorieEcheance("hebergement_domaine")).toBe("hebergement");
    expect(categorieEcheance("hebergement_domaine_maintenance")).toBe("complet");
    expect(categorieEcheance("maintenance")).toBe("maintenance");
    expect(categorieEcheance("autre")).toBe("autre");
  });
  it("délai lisible", () => {
    expect([delaiCourt(-3), delaiCourt(-1), delaiCourt(0), delaiCourt(1), delaiCourt(45), delaiCourt(120)]).toEqual([
      "dépassée depuis 3 jours", "dépassée depuis hier", "aujourd'hui", "demain", "dans 45 jours", "dans 4 mois",
    ]);
  });
});

/** PNG minimal valide de largeur × hauteur pixels. */
function png(largeur: number, hauteur: number): Buffer {
  const morceau = (type: string, donnees: Buffer) => {
    const l = Buffer.alloc(4);
    l.writeUInt32BE(donnees.length);
    return Buffer.concat([l, Buffer.from(type, "latin1"), donnees, Buffer.alloc(4)]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(largeur, 0);
  ihdr.writeUInt32BE(hauteur, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    morceau("IHDR", ihdr),
    morceau("IDAT", deflateSync(Buffer.alloc(hauteur * (1 + largeur * 3)))),
    morceau("IEND", Buffer.alloc(0)),
  ]);
}

describe("logos", () => {
  it("n'accepte qu'un PNG carré de 256 pixels", () => {
    expect(estLogoValide(png(256, 256))).toBe(true);
    expect(estLogoValide(png(512, 256))).toBe(false);
    expect(estLogoValide(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>"))).toBe(false);
    expect(estLogoValide(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(100)]))).toBe(false);
  });
});
