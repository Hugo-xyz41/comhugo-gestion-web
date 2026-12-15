import type { NiveauFraicheur } from "@/lib/metier/mises-a-jour";

/** Couleurs de la fraîcheur des mises à jour : vert (à jour), orange (à revoir), rouge (en retard ou jamais). */
export const TEINTES_MAJ: Record<NiveauFraicheur, { pastille: string; fond: string; jauge: string; texte: string; emoji: string }> = {
  ok: { pastille: "bg-emerald-100 text-emerald-800 ring-emerald-600/30", fond: "bg-emerald-50 border-emerald-200", jauge: "bg-emerald-500", texte: "text-emerald-800", emoji: "🟢" },
  bientot: { pastille: "bg-amber-100 text-amber-900 ring-amber-600/30", fond: "bg-amber-50 border-amber-200", jauge: "bg-amber-500", texte: "text-amber-900", emoji: "🟠" },
  retard: { pastille: "bg-red-100 text-red-800 ring-red-600/30", fond: "bg-red-50 border-red-200", jauge: "bg-red-500", texte: "text-red-800", emoji: "🔴" },
};
