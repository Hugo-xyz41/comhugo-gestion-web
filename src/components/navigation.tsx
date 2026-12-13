"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LIENS = [
  { href: "/", libelle: "Accueil" },
  { href: "/clients", libelle: "Clients" },
  { href: "/sites", libelle: "Sites" },
  { href: "/prestations", libelle: "Prestations" },
  { href: "/rappels", libelle: "Rappels" },
  { href: "/emails", libelle: "E-mails" },
  { href: "/calendrier", libelle: "Calendrier" },
  { href: "/formules", libelle: "Formules" },
  { href: "/regles", libelle: "Règles" },
  { href: "/securite", libelle: "Sécurité" },
];

export function Navigation() {
  const chemin = usePathname();
  return (
    <>
      {LIENS.map(({ href, libelle }) => {
        const actif = href === "/" ? chemin === "/" : chemin === href || chemin.startsWith(`${href}/`);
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
