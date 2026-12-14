import { notFound } from "next/navigation";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { lirePrestation } from "@/lib/metier/prestations";

/** Charge la prestation de l'adresse (ou page introuvable) et le fil d'Ariane commun. */
export async function chargerPrestation(params: Promise<{ id: string }>) {
  await exigerSession();
  const { id } = await params;
  const prestation = await lirePrestation(db(), id);
  if (!prestation) notFound();
  const fil = [
    { href: "/clients", libelle: "Clients" },
    { href: `/clients/${prestation.clientId}`, libelle: prestation.clientNom },
    { href: `/sites/${prestation.siteId}`, libelle: prestation.siteNom },
    { href: `/prestations/${prestation.id}`, libelle: prestation.libelle },
  ];
  const modifiable = !prestation.archiveLe && !prestation.siteArchive && !prestation.clientArchive;
  return { prestation, fil, modifiable };
}

/** Formulaire ouvert depuis la fiche du site (« ?depuis=site ») : Annuler et Enregistrer y ramènent. */
export async function origine(searchParams: Promise<Record<string, string | string[] | undefined>> | undefined, siteId: string, annulerParDefaut: string) {
  const depuis = searchParams ? (await searchParams).depuis : undefined;
  return depuis === "site"
    ? { retour: "site" as const, annuler: `/sites/${siteId}#maintenance` }
    : { retour: undefined, annuler: annulerParDefaut };
}
