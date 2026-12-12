import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { EnTete } from "@/components/en-tete";
import { sessionCourante } from "@/lib/auth/requete";
import { FormulaireCode } from "./formulaire-code";

export const metadata: Metadata = { title: "Double authentification — COM'HUGO GESTION WEB" };

export default async function PageCode() {
  const session = await sessionCourante();
  if (session?.etape === "complete") redirect("/");
  if (session?.etape !== "second_factor") redirect("/connexion");
  return (
    <>
      <EnTete etape="Étape 2 sur 2" titre="Double authentification">
        Saisissez le code à 6 chiffres affiché dans votre application d&apos;authentification.
      </EnTete>
      <FormulaireCode />
    </>
  );
}
