import type { Contact } from "@/lib/metier/contacts";
import { nomComplet } from "@/lib/metier/contacts";

/** Contacts proposés comme contact principal : les actifs, plus le contact déjà choisi s'il a été archivé. */
export function optionsContacts(contacts: Contact[], dejaChoisi: string | null = null) {
  return contacts
    .filter((c) => !c.archiveLe || c.id === dejaChoisi)
    .map((c) => ({ valeur: c.id, libelle: `${nomComplet(c)}${c.archiveLe ? " (archivé)" : ""}` }));
}
