"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useTransition, type ReactNode } from "react";

/** Délai après la dernière touche avant de chercher (évite une recherche par lettre tapée). */
const DELAI_MS = 300;

/**
 * Formulaire de recherche et de filtres à résultats instantanés : la liste se met à jour pendant la frappe
 * ou au changement d'un filtre, sans recharger la page (seuls les résultats sont redemandés au serveur).
 * Sans JavaScript, il reste un formulaire classique (bouton « Filtrer » / « Rechercher »).
 */
export function FormulaireRecherche({ className, children }: { className?: string; children: ReactNode }) {
  const routeur = useRouter();
  const chemin = usePathname();
  const parametres = useSearchParams();
  const formulaire = useRef<HTMLFormElement>(null);
  const minuterie = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [enCours, demarrer] = useTransition();

  const chercher = () => {
    const f = formulaire.current;
    if (!f) return;
    const p = new URLSearchParams();
    for (const [nom, valeur] of new FormData(f)) if (typeof valeur === "string" && valeur.trim()) p.set(nom, valeur.trim());
    const cible = p.size ? `${chemin}?${p}` : chemin;
    demarrer(() => routeur.replace(cible, { scroll: false }));
  };
  const differer = () => {
    clearTimeout(minuterie.current);
    minuterie.current = setTimeout(chercher, DELAI_MS);
  };
  useEffect(() => () => clearTimeout(minuterie.current), []);

  // Adresse modifiée ailleurs (lien « Réinitialiser », retour arrière) : les champs reprennent ses valeurs, sauf celui en cours de saisie.
  useEffect(() => {
    const f = formulaire.current;
    if (!f) return;
    for (const champ of Array.from(f.elements)) {
      if (!(champ instanceof HTMLInputElement || champ instanceof HTMLSelectElement) || !champ.name || champ === document.activeElement) continue;
      if (champ instanceof HTMLInputElement && champ.type === "hidden") continue;
      const valeur = parametres.get(champ.name) ?? "";
      if (champ instanceof HTMLInputElement && champ.type === "checkbox") champ.checked = valeur === champ.value;
      else champ.value = valeur;
    }
  }, [parametres]);

  return (
    <form
      ref={formulaire}
      role="search"
      aria-busy={enCours}
      className={`${className ?? ""} transition-opacity ${enCours ? "opacity-80" : ""}`}
      onSubmit={(e) => {
        e.preventDefault();
        clearTimeout(minuterie.current);
        chercher();
      }}
      onInput={({ target: t }) => {
        if (t instanceof HTMLInputElement && (t.type === "text" || t.type === "search")) differer();
      }}
      onChange={({ target: t }) => {
        if (t instanceof HTMLSelectElement || (t instanceof HTMLInputElement && (t.type === "checkbox" || t.type === "radio"))) {
          clearTimeout(minuterie.current);
          chercher();
        }
      }}
    >
      {children}
    </form>
  );
}
