import { parse } from "node-html-parser";
import { LECTEUR_REEL, TELECHARGEUR_REEL, type Lecteur, type Telechargeur } from "@/lib/surveillance/lecture";

/**
 * Favicon d'un site, pour en faire sa vignette : lu dans la page d'accueil (apple-touch-icon, icon…), sinon /favicon.ico.
 * Le serveur renvoie l'image telle quelle ; le navigateur l'ajuste ensuite dans le carré blanc de 256 pixels,
 * comme un logo choisi à la main (même contrôle à l'enregistrement).
 */

export const POIDS_MAX_FAVICON = 500_000;

export type TypeImage = "image/png" | "image/jpeg" | "image/gif" | "image/webp" | "image/x-icon" | "image/svg+xml";

/** Type réel d'après les premiers octets (jamais d'après l'extension ou l'en-tête du serveur). */
export function typeImage(o: Buffer): TypeImage | null {
  if (o.length >= 8 && o.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (o.length >= 3 && o[0] === 0xff && o[1] === 0xd8 && o[2] === 0xff) return "image/jpeg";
  if (o.length >= 6 && /^GIF8[79]a$/.test(o.toString("latin1", 0, 6))) return "image/gif";
  if (o.length >= 12 && o.toString("latin1", 0, 4) === "RIFF" && o.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  if (o.length >= 6 && o[0] === 0 && o[1] === 0 && o[2] === 1 && o[3] === 0 && o.readUInt16LE(4) > 0) return "image/x-icon";
  const debut = o.subarray(0, 2048).toString("utf8").replace(/^﻿/, "").trimStart();
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(debut)) return "image/svg+xml";
  return null;
}

/** Icônes déclarées dans la page, de la plus adaptée à la moins adaptée, puis /favicon.ico. */
export function icones(html: string, adressePage: string): string[] {
  const candidats: { url: string; score: number }[] = [];
  let racine: ReturnType<typeof parse>;
  try {
    racine = parse(html.slice(0, 300_000));
  } catch {
    racine = parse("");
  }
  for (const lien of racine.querySelectorAll("link[rel][href]")) {
    const rel = (lien.getAttribute("rel") ?? "").toLowerCase().split(/\s+/);
    const href = (lien.getAttribute("href") ?? "").trim();
    if (!href || href.startsWith("data:")) continue;
    const pomme = rel.includes("apple-touch-icon") || rel.includes("apple-touch-icon-precomposed");
    if (!pomme && !rel.includes("icon")) continue;
    let url: string;
    try {
      url = new URL(href, adressePage).href;
    } catch {
      continue;
    }
    if (!/^https?:/.test(url)) continue;
    const tailles = (lien.getAttribute("sizes") ?? "").toLowerCase();
    const type = (lien.getAttribute("type") ?? "").toLowerCase();
    const cote = tailles === "any" || type.includes("svg") || /\.svg(\?|$)/i.test(url)
      ? 512
      : Math.max(0, ...[...tailles.matchAll(/(\d+)x(\d+)/g)].map((m) => Math.min(Number(m[1]), Number(m[2]))));
    // Sans taille : apple-touch-icon fait en général 180 px, une icône ordinaire 32 px.
    const score = cote || (pomme ? 180 : 32);
    // Les très grandes images (> 512) ne servent à rien pour une vignette : légèrement moins bien classées.
    candidats.push({ url, score: score > 512 ? 400 : score });
  }
  const tries = candidats.sort((a, b) => b.score - a.score).map((c) => c.url);
  try {
    tries.push(new URL("/favicon.ico", adressePage).href);
  } catch {
    /* adresse invalide : aucune icône */
  }
  return [...new Set(tries)];
}

export type Favicon = { ok: true; type: TypeImage; image: Buffer; source: string } | { ok: false; erreur: string };

/** Cherche le favicon d'un site : page d'accueil, puis chaque icône candidate jusqu'à une image valide. */
export async function chercherFavicon(adresseSite: string, outils: { page?: Lecteur; image?: Telechargeur } = {}): Promise<Favicon> {
  const page = outils.page ?? LECTEUR_REEL;
  const telecharger = outils.image ?? TELECHARGEUR_REEL;
  const accueil = await page(adresseSite, { agent: "surveillance" });
  const base = accueil.ok ? accueil.urlFinale : adresseSite;
  const liste = icones(accueil.ok && accueil.statut < 400 ? accueil.corps : "", base).slice(0, 6);
  if (!accueil.ok && liste.length === 0) return { ok: false, erreur: `Site injoignable (${accueil.erreur}).` };
  for (const url of liste) {
    const r = await telecharger(url, POIDS_MAX_FAVICON);
    if (!r.ok || r.statut >= 400 || r.tronque || r.octets.length === 0) continue;
    const type = typeImage(r.octets);
    if (type) return { ok: true, type, image: r.octets, source: url };
  }
  return { ok: false, erreur: accueil.ok ? "Aucun favicon trouvé sur ce site." : `Site injoignable (${accueil.erreur}).` };
}
