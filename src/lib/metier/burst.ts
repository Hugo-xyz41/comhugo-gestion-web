import { journaliser } from "@/lib/auth/commun";
import { executer, type Requetable } from "@/lib/db";
import { clientNonModifiable } from "./contacts";
import { FREQUENCES_BURST, texteBurst, type FrequenceBurst, type RapportsBurst } from "./libelles";
import { lireSite } from "./sites";
import { echec, type Auteur, type ResultatMetier } from "./validation";

/** Note la fréquence des rapports Burst Statistics d'un site et si le client les reçoit en copie. N'envoie rien, ne change rien sur le site. */
export async function modifierBurst(base: Requetable, siteId: string, donnees: { frequence: unknown; copieClient: unknown }, auteur: Auteur): Promise<ResultatMetier> {
  const { frequence, copieClient } = donnees;
  if (frequence !== null && !(typeof frequence === "string" && Object.hasOwn(FREQUENCES_BURST, frequence))) return echec("Fréquence invalide.");
  if (copieClient !== null && typeof copieClient !== "boolean") return echec("Choix invalide.");
  const site = await lireSite(base, siteId);
  if (!site) return echec("Site introuvable.");
  if (site.archiveLe) return echec("Ce site est archivé : restaurez-le pour le modifier.");
  const erreur = await clientNonModifiable(base, site.clientId);
  if (erreur) return echec(erreur);
  // Sans rapport, la question de la copie ne se pose pas.
  const nouveau: RapportsBurst = { frequence: frequence as FrequenceBurst | null, copieClient: frequence === null || frequence === "aucun" ? null : copieClient };
  if (nouveau.frequence === site.burst.frequence && nouveau.copieClient === site.burst.copieClient) return { ok: true };
  await executer(base, "UPDATE sites SET burst_frequency = ?, burst_client_copy = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?", [
    nouveau.frequence,
    nouveau.copieClient === null ? null : Number(nouveau.copieClient),
    siteId,
  ]);
  await journaliser(base, {
    ...auteur,
    action: "rapports_burst_modifies",
    entite: { type: "site", id: siteId },
    details: { libelle: site.nom, client_id: site.clientId, avant: texteBurst(site.burst), apres: texteBurst(nouveau) },
  });
  return { ok: true };
}
