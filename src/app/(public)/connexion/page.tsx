import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { EnTete } from "@/components/en-tete";
import { sessionCourante } from "@/lib/auth/requete";
import { FormulaireConnexion } from "./formulaire-connexion";

export const metadata: Metadata = { title: "Connexion — COM'HUGO GESTION WEB" };

export default async function PageConnexion() {
  const session = await sessionCourante();
  if (session?.etape === "complete") redirect("/");
  return (
    <>
      <EnTete titre="Connexion">Espace de gestion réservé à Com&apos;Hugo.</EnTete>
      <FormulaireConnexion />
    </>
  );
}
