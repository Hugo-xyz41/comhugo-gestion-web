"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Menu principal : l'outil de gestion. */
const GESTION = [
  { href: "/", libelle: "Accueil" },
  { href: "/clients", libelle: "Clients" },
  { href: "/sites", libelle: "Sites" },
  { href: "/technique", libelle: "Technique" },
  { href: "/prestations", libelle: "Prestations" },
  { href: "/rappels", libelle: "Rappels" },
  { href: "/emails", libelle: "E-mails" },
  { href: "/prospection", libelle: "Prospection" },
  { href: "/calendrier", libelle: "Calendrier" },
  { href: "/formules", libelle: "Formules" },
];

/** Menu secondaire (barre du haut) : réglages de l'application et du compte. */
const COMPTE = [
  { href: "/regles", libelle: "Règles" },
  { href: "/emails/signature", libelle: "Signature e-mail" },
  { href: "/securite", libelle: "Sécurité" },
];

const estActif = (chemin: string, href: string) => (href === "/" ? chemin === "/" : chemin === href || chemin.startsWith(`${href}/`));

export function Navigation() {
  const chemin = usePathname();
  return (
    <>
      {GESTION.map(({ href, libelle }) => {
        const actif = estActif(chemin, href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={actif ? "page" : undefined}
            className={`rounded-md px-3 py-2 font-medium transition ${
              actif ? "bg-fond text-encre" : "text-encre-70 hover:bg-fond hover:text-encre"
            }`}
          >
            {libelle}
          </Link>
        );
      })}
    </>
  );
}

export function NavigationCompte() {
  const chemin = usePathname();
  return (
    <>
      {COMPTE.map(({ href, libelle }) => {
        const actif = estActif(chemin, href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={actif ? "page" : undefined}
            className={`rounded px-2 py-1 transition ${actif ? "font-semibold text-white" : "text-white/70 hover:text-white"}`}
          >
            {libelle}
          </Link>
        );
      })}
    </>
  );
}
