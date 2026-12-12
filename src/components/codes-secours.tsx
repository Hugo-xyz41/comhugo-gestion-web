"use client";

import { useState } from "react";

/** Affiche les codes de secours (une seule fois) avec copie et téléchargement en fichier texte. */
export function CodesSecours({ codes }: { codes: string[] }) {
  const [copie, setCopie] = useState(false);
  const texte = [
    "COM'HUGO GESTION WEB — codes de secours",
    "Chaque code permet une seule connexion sans téléphone.",
    "",
    ...codes,
  ].join("\n");

  async function copier() {
    await navigator.clipboard.writeText(texte);
    setCopie(true);
  }

  function telecharger() {
    const lien = document.createElement("a");
    lien.href = URL.createObjectURL(new Blob([texte + "\n"], { type: "text/plain;charset=utf-8" }));
    lien.download = "comhugo-gestion-codes-de-secours.txt";
    lien.click();
    URL.revokeObjectURL(lien.href);
  }

  return (
    <div className="space-y-4">
      <ol className="grid grid-cols-2 gap-2 rounded-xl border border-filet bg-fond p-4 font-mono text-[15px] tracking-wide text-encre">
        {codes.map((code) => (
          <li key={code} className="rounded-md bg-surface px-3 py-2 text-center">
            {code}
          </li>
        ))}
      </ol>
      <div className="flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          onClick={copier}
          className="h-10 rounded-lg border border-filet bg-surface px-4 text-sm font-medium text-encre transition hover:border-encre/40"
        >
          {copie ? "Codes copiés ✓" : "Copier les codes"}
        </button>
        <button
          type="button"
          onClick={telecharger}
          className="h-10 rounded-lg border border-filet bg-surface px-4 text-sm font-medium text-encre transition hover:border-encre/40"
        >
          Télécharger (.txt)
        </button>
      </div>
    </div>
  );
}
