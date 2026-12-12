import { libelleEnvironnement, ENVIRONNEMENTS, type Environnement } from "@/lib/env";

/** Pastille « Préproduction » / « Développement » ; rien en production. */
export function BadgeEnvironnement() {
  const valeur = process.env.APP_ENV ?? "";
  const env = (ENVIRONNEMENTS as readonly string[]).includes(valeur) ? (valeur as Environnement) : null;
  if (!env || env === "production") return null;
  return (
    <span className="rounded-full border border-signal px-3 py-1 text-xs font-medium text-signal">
      {libelleEnvironnement(env)}
    </span>
  );
}
