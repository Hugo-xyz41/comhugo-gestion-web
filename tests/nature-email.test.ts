/** Pictos robot / stylo et étiquettes de la liste des e-mails. */
import { describe, expect, it } from "vitest";
import { natureEmail } from "@/lib/emails/nature";

describe("nature d'un e-mail", () => {
  it("robot pour les envois automatiques, stylo pour ceux de Hugo (dont « site mis à jour »)", () => {
    expect(natureEmail({ type: "fin_contrat", palier: 15 })).toEqual({ auto: true, etiquette: "Expiration prochaine · J-15", ton: "prochaine" });
    expect(natureEmail({ type: "fin_contrat", palier: -30 })).toEqual({ auto: true, etiquette: "Expiration arrivée · J+30", ton: "arrivee" });
    expect(natureEmail({ type: "mise_a_jour", palier: null })).toEqual({ auto: false, etiquette: "Site mis à jour", ton: "maj" });
    expect(natureEmail({ type: "rappel", palier: null })).toMatchObject({ auto: false, etiquette: "Rappel de renouvellement" });
    expect(natureEmail({ type: "libre", palier: null })).toEqual({ auto: false, etiquette: null, ton: "neutre" });
    expect(natureEmail({ type: "rapport", palier: null }).auto).toBe(true);
    expect(natureEmail({ type: "relance", palier: null })).toMatchObject({ auto: false, ton: "prospection" });
    expect(natureEmail({ type: "renvoi", palier: null })).toMatchObject({ auto: false, etiquette: "Renvoi" });
  });
});
