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
    { href: `/prestations/${prestation.id}`, libelle: prestation.libelle },
  ];
  const modifiable = !prestation.archiveLe && !prestation.siteArchive && !prestation.clientArchive;
  return { prestation, fil, modifiable };
}
