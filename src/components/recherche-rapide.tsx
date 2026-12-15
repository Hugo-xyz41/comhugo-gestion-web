"use client";

import { useRouter } from "next/navigation";
import { Globe, Mail, Search, Target, Users, X } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import type { ResultatRecherche } from "@/lib/metier/recherche";

/**
 * Recherche rapide en haut de toutes les pages : bouton « Rechercher » ou ⌘K (Ctrl+K sur PC).
 * On tape quelques lettres ; flèches haut/bas pour choisir, Entrée pour ouvrir, Échap pour fermer.
 */

const GROUPES: { type: ResultatRecherche["type"]; titre: string; Icone: typeof Users }[] = [
  { type: "client", titre: "Clients", Icone: Users },
  { type: "site", titre: "Sites et contrats", Icone: Globe },
  { type: "email", titre: "E-mails", Icone: Mail },
  { type: "prospect", titre: "Prospects", Icone: Target },
];

export function RechercheRapide({ rechercher }: { rechercher: (texte: string) => Promise<ResultatRecherche[]> }) {
  const [ouvert, setOuvert] = useState(false);
  const [texte, setTexte] = useState("");
  const [resultats, setResultats] = useState<ResultatRecherche[]>([]);
  const [choisi, setChoisi] = useState(0);
  const [cherche, demarrer] = useTransition();
  const champ = useRef<HTMLInputElement>(null);
  const routeur = useRouter();
  const numero = useRef(0);

  useEffect(() => {
    const clavier = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOuvert((o) => !o);
      } else if (e.key === "Escape") setOuvert(false);
    };
    window.addEventListener("keydown", clavier);
    return () => window.removeEventListener("keydown", clavier);
  }, []);

  useEffect(() => {
    if (ouvert) setTimeout(() => champ.current?.focus(), 0);
  }, [ouvert]);

  useEffect(() => {
    const t = texte.trim();
    if (t.length < 2) {
      setResultats([]);
      return;
    }
    const n = ++numero.current;
    const minuterie = setTimeout(() => {
      demarrer(async () => {
        try {
          const r = await rechercher(t);
          if (n === numero.current) {
            setResultats(r);
            setChoisi(0);
          }
        } catch {
          if (n === numero.current) setResultats([]);
        }
      });
    }, 200);
    return () => clearTimeout(minuterie);
  }, [texte, rechercher]);

  const ouvrir = (r: ResultatRecherche) => {
    setOuvert(false);
    setTexte("");
    setResultats([]);
    routeur.push(r.href);
  };

  // Ordre d'affichage (par groupe) = ordre des flèches.
  const ordonnes = GROUPES.flatMap((g) => resultats.filter((r) => r.type === g.type));

  return (
    <>
      <button type="button" onClick={() => setOuvert(true)}
        className="inline-flex h-10 items-center gap-2 rounded-xl border border-filet bg-fond px-3 text-sm text-encre-70 transition hover:border-encre/40 hover:text-encre">
        <Search aria-hidden="true" className="size-4" />
        <span>Rechercher</span>
        <kbd className="hidden rounded-md border border-filet bg-surface px-1.5 text-[11px] font-semibold sm:inline">⌘K</kbd>
      </button>
      {ouvert && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-encre/40 px-4 pt-[10vh] backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && setOuvert(false)}>
          <div role="dialog" aria-modal="true" aria-label="Recherche rapide" className="w-full max-w-2xl overflow-hidden rounded-3xl bg-surface shadow-[0_24px_60px_rgb(17_0_32/0.35)]">
            <div className="flex items-center gap-3 border-b border-filet px-5">
              <Search aria-hidden="true" className="size-5 text-encre-45" />
              <input ref={champ} value={texte} onChange={(e) => setTexte(e.target.value)} maxLength={100} autoComplete="off" spellCheck={false}
                placeholder="Client, site, contact, téléphone, e-mail, prospect…" aria-label="Rechercher"
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") { e.preventDefault(); setChoisi((c) => Math.min(c + 1, ordonnes.length - 1)); }
                  else if (e.key === "ArrowUp") { e.preventDefault(); setChoisi((c) => Math.max(c - 1, 0)); }
                  else if (e.key === "Enter" && ordonnes[choisi]) { e.preventDefault(); ouvrir(ordonnes[choisi]); }
                }}
                className="h-16 min-w-0 flex-1 bg-transparent text-lg outline-none placeholder:text-encre-45" />
              <button type="button" onClick={() => setOuvert(false)} aria-label="Fermer" className="rounded-lg p-1 text-encre-45 hover:text-encre"><X className="size-5" /></button>
            </div>
            <div className="max-h-[60vh] overflow-y-auto p-2" aria-live="polite">
              {texte.trim().length < 2 ? (
                <p className="px-4 py-6 text-sm text-encre-45">Tapez au moins 2 lettres. Astuce : ⌘K (ou Ctrl+K) ouvre cette recherche depuis n&apos;importe quelle page.</p>
              ) : ordonnes.length === 0 ? (
                <p className="px-4 py-6 text-sm text-encre-45">{cherche ? "Recherche…" : `Aucun résultat pour « ${texte.trim()} ».`}</p>
              ) : (
                GROUPES.map(({ type, titre, Icone }) => {
                  const liste = ordonnes.filter((r) => r.type === type);
                  if (!liste.length) return null;
                  return (
                    <div key={type} className="mb-2">
                      <p className="px-3 pt-2 pb-1 text-[12px] font-semibold uppercase tracking-[0.12em] text-encre-45">{titre}</p>
                      <ul>
                        {liste.map((r) => {
                          const index = ordonnes.indexOf(r);
                          return (
                            <li key={`${r.type}-${r.id}`}>
                              <button type="button" onClick={() => ouvrir(r)} onMouseEnter={() => setChoisi(index)}
                                className={`flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left ${index === choisi ? "bg-encre text-white" : "hover:bg-fond"}`}>
                                <Icone aria-hidden="true" className={`mt-0.5 size-4 shrink-0 ${index === choisi ? "text-signal" : "text-encre-45"}`} />
                                <span className="min-w-0">
                                  <span className="block truncate font-semibold">{r.titre}</span>
                                  {r.detail && <span className={`block truncate text-[13px] ${index === choisi ? "text-white/75" : "text-encre-70"}`}>{r.detail}</span>}
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
