"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ICONES, Picto } from "./icones";

/** Menu principal : l'outil de gestion. */
const GESTION = [
  { href: "/", libelle: "Accueil", icone: ICONES.accueil },
  { href: "/rapports", libelle: "Rapports", icone: ICONES.rapports },
  { href: "/clients", libelle: "Clients", icone: ICONES.clients },
  { href: "/sites", libelle: "Sites", icone: ICONES.sites },
  { href: "/tournee", libelle: "Tournée", icone: ICONES.tournee },
  { href: "/surveillance", libelle: "Surveillance", icone: ICONES.surveillance },
  { href: "/technique", libelle: "Technique", icone: ICONES.technique },
  { href: "/seo", libelle: "Audits SEO", icone: ICONES.seo },
  { href: "/prestations", libelle: "Prestations", icone: ICONES.prestations },
  { href: "/previsionnel", libelle: "Prévisionnel", icone: ICONES.statistiques },
  { href: "/rappels", libelle: "Rappels", icone: ICONES.rappels },
  { href: "/emails", libelle: "E-mails", icone: ICONES.emails },
  { href: "/prospection", libelle: "Prospection", icone: ICONES.prospection },
  { href: "/calendrier", libelle: "Calendrier", icone: ICONES.calendrier },
  { href: "/formules", libelle: "Formules", icone: ICONES.formules },
];

/** Menu secondaire (barre du haut) : réglages de l'application et du compte. */
const COMPTE = [
  { href: "/regles", libelle: "Règles", icone: ICONES.regles },
  { href: "/emails/modeles", libelle: "Modèles et signature", icone: ICONES.signature },
  { href: "/securite", libelle: "Sécurité", icone: ICONES.securite },
];

const estActif = (chemin: string, href: string) => (href === "/" ? chemin === "/" : chemin === href || chemin.startsWith(`${href}/`));

export function Navigation() {
  const chemin = usePathname();
  return (
    <>
      {GESTION.map(({ href, libelle, icone }) => {
        const actif = estActif(chemin, href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={actif ? "page" : undefined}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 font-medium transition ${
              actif ? "bg-encre text-white shadow-sm" : "text-encre-70 hover:bg-fond hover:text-encre"
            }`}
          >
            <Picto icone={icone} className={`size-4 ${actif ? "text-signal" : ""}`} />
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
      {COMPTE.map(({ href, libelle, icone }) => {
        const actif = estActif(chemin, href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={actif ? "page" : undefined}
            className={`inline-flex items-center gap-1.5 rounded px-2 py-1 transition ${actif ? "font-semibold text-white" : "text-white/70 hover:text-white"}`}
          >
            <Picto icone={icone} className="size-3.5" />
            {libelle}
          </Link>
        );
      })}
    </>
  );
}
