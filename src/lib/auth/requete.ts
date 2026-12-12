import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/lib/db";
import type { Contexte } from "./commun";
import { DUREES, lireSession, type EtapeSession, type Session } from "./sessions";

/** Lien entre la logique d'authentification et Next.js : cookie de session, adresse IP, garde des pages. */

function securise(): boolean {
  return process.env.APP_ENV !== "development";
}

/** Préfixe __Host- : cookie limité à ce domaine exact, uniquement en HTTPS. */
function nomCookie(): string {
  return securise() ? "__Host-comhugo_session" : "comhugo_session";
}

export async function jetonCookie(): Promise<string | undefined> {
  return (await cookies()).get(nomCookie())?.value;
}

export async function poserCookieSession(jeton: string, etape: EtapeSession): Promise<void> {
  (await cookies()).set(nomCookie(), jeton, {
    httpOnly: true,
    secure: securise(),
    sameSite: "lax",
    path: "/",
    maxAge: etape === "complete" ? DUREES.sessionHeures * 3600 : DUREES.secondFacteurMinutes * 60,
  });
}

export async function effacerCookieSession(): Promise<void> {
  // Mêmes attributs qu'à la pose : sinon le navigateur ignore l'effacement d'un cookie __Host-.
  (await cookies()).set(nomCookie(), "", { httpOnly: true, secure: securise(), sameSite: "lax", path: "/", maxAge: 0 });
}

/**
 * Adresse IP du visiteur. On retient la DERNIÈRE adresse de X-Forwarded-For (ajoutée par le serveur
 * d'o2switch) : la première peut être inventée par le visiteur pour contourner la limite de tentatives.
 */
export async function contexteRequete(): Promise<Contexte> {
  const entetes = await headers();
  const transmises = entetes.get("x-forwarded-for")?.split(",").map((a) => a.trim()).filter(Boolean);
  const ip = transmises?.at(-1) || entetes.get("x-real-ip") || "inconnue";
  return { ip: ip.slice(0, 45), userAgent: entetes.get("user-agent")?.slice(0, 255) ?? null };
}

/** Session du cookie (lue une seule fois par requête). */
export const sessionCourante = cache(async (): Promise<Session | null> => {
  const jeton = await jetonCookie(); // lu en premier : rend la page dynamique (jamais précalculée)
  return jeton ? lireSession(db(), jeton) : null;
});

/** À appeler en tête de chaque page et action protégée : redirige vers la connexion sinon. */
export async function exigerSession(): Promise<Session> {
  const session = await sessionCourante();
  if (!session || session.etape !== "complete") redirect("/connexion");
  return session;
}
