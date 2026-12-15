import type { Metadata } from "next";
import Link from "next/link";
import { KeyRound, LogIn, Radar, ShieldAlert, ShieldCheck, TriangleAlert } from "lucide-react";
import { Bandeau, Carte, TitrePage, Vide } from "@/components/page";
import { exigerSession } from "@/lib/auth/requete";
import { db } from "@/lib/db";
import { lireConfiguration } from "@/lib/env";
import { controlerEnv, controlerHttps, estTypeSuspect, rapportSecurite, TYPES_SUSPECTS, type Controle, type TypeSuspect } from "@/lib/securite/journal-acces";
import { formaterHorodatage } from "@/lib/metier/validation";

export const metadata: Metadata = { title: "Rapport de sécurité — COM'HUGO GESTION WEB" };
export const dynamic = "force-dynamic";

type Proprietes = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const premier = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const PERIODES = [1, 7, 30, 90];

const ETAPES: Record<string, string> = { password: "mot de passe", second_factor: "code à 6 chiffres", setup: "création du compte", account: "compte" };
const NIVEAUX = {
  vert: { texte: "Rien de suspect", detail: "Aucune requête suspecte, aucune connexion refusée.", classe: "bg-emerald-400 text-encre" },
  orange: { texte: "Activité de robots, rien d'inquiétant", detail: "Des robots testent l'adresse ou des connexions ont été refusées : c'est courant sur internet, ils ont été bloqués.", classe: "bg-amber-300 text-encre" },
  rouge: { texte: "À vérifier", detail: "Connexion réussie depuis une nouvelle adresse IP, ou requête dangereuse qui n'a pas été refusée : regardez le détail ci-dessous.", classe: "bg-signal text-white" },
};

function Chiffre({ valeur, libelle, alerte = false }: { valeur: number; libelle: string; alerte?: boolean }) {
  return (
    <div className={`rounded-2xl px-5 py-4 ${alerte && valeur > 0 ? "bg-signal text-white" : "bg-white/10"}`}>
      <p className="text-3xl font-bold tabular-nums">{valeur}</p>
      <p className="text-sm text-white/80">{libelle}</p>
    </div>
  );
}

function LigneControle({ c }: { c: Controle }) {
  return (
    <li className="flex items-start gap-3 rounded-xl border border-filet bg-surface px-4 py-3">
      <span aria-hidden="true" className="text-lg leading-6">{c.ok === true ? "✅" : c.ok === false ? "❌" : "❔"}</span>
      <span>
        <span className="block font-semibold">{c.libelle}</span>
        <span className="block text-sm text-encre-70">{c.detail}</span>
      </span>
    </li>
  );
}

function Resultat({ statut }: { statut: number }) {
  if (statut >= 400) return <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200">Refusée ({statut})</span>;
  if (statut >= 300) return <span className="rounded-full bg-fond px-2 py-0.5 text-xs font-semibold text-encre-70 ring-1 ring-filet">Redirigée ({statut})</span>;
  return <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-900 ring-1 ring-amber-300">Répondue ({statut})</span>;
}

export default async function PageRapportSecurite({ searchParams }: Proprietes) {
  await exigerSession();
  const p = await searchParams;
  const joursSaisis = Number(premier(p.jours));
  const jours = PERIODES.includes(joursSaisis) ? joursSaisis : 30;
  const typeSaisi = premier(p.type);
  const type: TypeSuspect | null = estTypeSuspect(typeSaisi) ? typeSaisi : null;
  const adresse = lireConfiguration().APP_URL;
  const [r, https, env] = await Promise.all([rapportSecurite(db(), jours, type), controlerHttps(adresse), controlerEnv()]);
  const n = NIVEAUX[r.niveau];
  const lien = (o: { jours?: number; type?: string | null }) => {
    const q = new URLSearchParams();
    const jj = o.jours ?? jours;
    if (jj !== 30) q.set("jours", String(jj));
    const t = o.type === undefined ? type : o.type;
    if (t) q.set("type", t);
    const texte = q.toString();
    return `/securite/rapport${texte ? `?${texte}` : ""}`;
  };
  const controles: Controle[] = [
    https,
    env,
    { libelle: "Mots de passe hachés (scrypt)", ok: true, detail: "Oui : seule une empreinte est enregistrée, jamais le mot de passe." },
    { libelle: "Double authentification", ok: true, detail: "Obligatoire à chaque connexion ; 5 échecs en 15 minutes bloquent l'adresse IP." },
    {
      libelle: "Lecture du journal du serveur",
      ok: r.analyse ? !r.analyse.erreur : null,
      detail: r.analyse
        ? r.analyse.erreur ?? `Dernière lecture le ${formaterHorodatage(r.analyse.date)} : ${r.analyse.lignes.toLocaleString("fr-FR")} requêtes lues (${r.analyse.sources}).`
        : "Pas encore faite : elle a lieu toutes les 15 minutes.",
    },
  ];

  return (
    <>
      <TitrePage titre="Rapport de sécurité" fil={[{ href: "/securite", libelle: "Sécurité" }]}>
        Ce qui s&apos;est passé sur l&apos;application : connexions, tentatives refusées, requêtes suspectes reçues par le serveur et actions sensibles. Le journal du serveur est relu toutes les 15 minutes ; seules les requêtes suspectes sont gardées (90 jours).
      </TitrePage>

      <Bandeau ton="sombre" className="-mt-8 sm:-mt-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-bold ${n.classe}`}>
              {r.niveau === "vert" ? <ShieldCheck aria-hidden="true" className="size-4" /> : <ShieldAlert aria-hidden="true" className="size-4" />}
              {n.texte}
            </p>
            <p className="mt-2 max-w-2xl text-sm text-white/80">{n.detail}</p>
          </div>
          <nav aria-label="Période" className="flex gap-1 rounded-full bg-white/10 p-1 text-sm font-semibold">
            {PERIODES.map((d) => (
              <Link key={d} href={lien({ jours: d })} aria-current={d === jours ? "page" : undefined}
                className={`rounded-full px-3.5 py-1.5 ${d === jours ? "bg-white text-encre" : "text-white/80 hover:text-white"}`}>
                {d === 1 ? "24 h" : `${d} jours`}
              </Link>
            ))}
          </nav>
        </div>
        <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <Chiffre valeur={r.total} libelle="requêtes suspectes reçues" />
          <Chiffre valeur={r.graves} libelle="requêtes dangereuses non refusées" alerte />
          <Chiffre valeur={r.totalRefus} libelle="connexions refusées" />
          <Chiffre valeur={r.bloquees} libelle="adresses IP bloquées (5 échecs)" />
          <Chiffre valeur={r.nouvellesIp} libelle="connexions depuis une nouvelle IP" alerte />
        </div>
      </Bandeau>

      <div className="mt-8 grid gap-6 2xl:grid-cols-2">
        <Carte titre="Protections en place" icone={ShieldCheck}>
          <ul className="space-y-2">{controles.map((c) => <LigneControle key={c.libelle} c={c} />)}</ul>
        </Carte>

        <Carte titre="Connexions réussies" icone={LogIn}>
          {r.connexions.length === 0 ? (
            <Vide>Aucune connexion sur la période.</Vide>
          ) : (
            <ul className="divide-y divide-filet text-sm">
              {r.connexions.map((c, i) => (
                <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>{formaterHorodatage(c.date)} · <span className="font-mono">{c.ip ?? "IP inconnue"}</span>{c.methode === "code_secours" && " · avec un code de secours"}</span>
                  {c.nouvelleIp && <span className="rounded-full bg-signal px-2.5 py-0.5 text-xs font-bold text-white">Nouvelle adresse IP</span>}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-encre-45">
            « Nouvelle adresse IP » : jamais vue lors d&apos;une connexion précédente. Si ce n&apos;était pas vous (box changée, 4G, déplacement), changez votre mot de passe et fermez les autres sessions dans <Link href="/securite" className="underline">Sécurité</Link>.
          </p>
          {r.sessions.length > 0 && (
            <p className="mt-2 text-xs text-encre-45">Sessions ouvertes : {r.sessions.map((s) => s.ip ?? "?").join(", ")}.</p>
          )}
        </Carte>

        <Carte titre="Connexions refusées" icone={KeyRound}>
          {r.refus.length === 0 ? (
            <Vide>Aucune tentative refusée sur la période.</Vide>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-encre-45">
                  <tr><th className="py-2 pr-3">Adresse IP</th><th className="py-2 pr-3">Échecs</th><th className="py-2 pr-3">Étape</th><th className="py-2 pr-3">Dernier</th><th className="py-2">État</th></tr>
                </thead>
                <tbody className="divide-y divide-filet">
                  {r.refus.slice(0, 20).map((x) => (
                    <tr key={x.ip}>
                      <td className="py-2 pr-3 font-mono">{x.ip}</td>
                      <td className="py-2 pr-3 tabular-nums">{x.n}</td>
                      <td className="py-2 pr-3">{x.etapes.map((e) => ETAPES[e] ?? e).join(", ")}</td>
                      <td className="py-2 pr-3">{formaterHorodatage(x.derniere)}</td>
                      <td className="py-2">{x.bloquee ? <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-800 ring-1 ring-red-200">Bloquée 15 min</span> : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-3 text-xs text-encre-45">Un échec à l&apos;étape « code à 6 chiffres » veut dire que le mot de passe était juste : si ce n&apos;était pas vous, changez-le tout de suite.</p>
        </Carte>

        <Carte titre="Actions sensibles" icone={TriangleAlert}>
          {r.actions.length === 0 ? (
            <Vide>Aucune action sensible sur la période.</Vide>
          ) : (
            <ul className="divide-y divide-filet text-sm">
              {r.actions.map((a, i) => (
                <li key={i} className="flex flex-wrap justify-between gap-2 py-2">
                  <span className="font-medium">{a.libelle}</span>
                  <span className="text-encre-70">{formaterHorodatage(a.date)}{a.ip && <> · <span className="font-mono">{a.ip}</span></>}</span>
                </li>
              ))}
            </ul>
          )}
        </Carte>
      </div>

      <Bandeau ton="teinte" className="mt-8">
        <h2 className="mb-1 flex items-center gap-2 text-xl font-bold tracking-tight"><Radar aria-hidden="true" className="size-5" />Requêtes suspectes reçues par le serveur</h2>
        <p className="mb-5 max-w-3xl text-sm text-encre-70">
          Des robots parcourent internet en permanence à la recherche de failles. « Refusée » : le serveur a dit non, rien à faire.
          « Répondue » sur une injection ou un fichier sensible : l&apos;application a répondu normalement (par exemple une page de connexion), ce qui ne veut pas dire que l&apos;attaque a réussi, mais mérite un coup d&apos;œil.
        </p>
        {r.parType.length === 0 ? (
          <Vide>Aucune requête suspecte sur la période.</Vide>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {r.parType.map((t) => {
              const info = estTypeSuspect(t.type) ? TYPES_SUSPECTS[t.type] : { libelle: t.type, explication: "" };
              const actif = type === t.type;
              return (
                <Link key={t.type} href={lien({ type: actif ? null : t.type })} aria-current={actif ? "true" : undefined}
                  className={`rounded-2xl border bg-surface p-4 transition hover:shadow-md ${actif ? "border-encre ring-2 ring-encre" : "border-filet"}`}>
                  <p className="text-2xl font-bold tabular-nums">{t.n}</p>
                  <p className="font-semibold">{info.libelle}</p>
                  <p className="mt-1 text-xs text-encre-70">{info.explication}</p>
                  <p className="mt-2 text-xs text-encre-45">{t.ips} adresse{t.ips > 1 ? "s" : ""} IP{t.repondues > 0 && ` · ${t.repondues} répondue${t.repondues > 1 ? "s" : ""}`}</p>
                </Link>
              );
            })}
          </div>
        )}
      </Bandeau>

      {r.total > 0 && (
        <div className="mt-8 grid gap-6 2xl:grid-cols-[2fr_3fr]">
          <Carte titre="Adresses IP les plus actives">
            <ul className="divide-y divide-filet text-sm">
              {r.parIp.map((x) => (
                <li key={x.ip} className="py-2">
                  <p className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-semibold">{x.ip}</span>
                    <span className="tabular-nums">{x.n} requête{x.n > 1 ? "s" : ""}{x.refus > 0 && ` · ${x.refus} connexion${x.refus > 1 ? "s" : ""} refusée${x.refus > 1 ? "s" : ""}`}</span>
                  </p>
                  <p className="text-xs text-encre-45">{x.types.map((t) => (estTypeSuspect(t) ? TYPES_SUSPECTS[t].libelle : t)).join(" · ")} — du {formaterHorodatage(x.premiere)} au {formaterHorodatage(x.derniere)}</p>
                </li>
              ))}
            </ul>
          </Carte>
          <Carte titre={type ? `Dernières requêtes : ${TYPES_SUSPECTS[type].libelle.toLowerCase()}` : "Dernières requêtes suspectes"} actions={type ? <Link href={lien({ type: null })} className="text-sm underline">Tout afficher</Link> : undefined}>
            {r.derniers.length === 0 ? (
              <Vide>Aucune requête de ce type sur la période.</Vide>
            ) : (
              <ul className="divide-y divide-filet text-sm">
                {r.derniers.map((d) => (
                  <li key={d.id} className="py-2">
                    <p className="flex flex-wrap items-center gap-2">
                      <Resultat statut={d.statut} />
                      <span className="text-encre-70">{formaterHorodatage(d.date)}</span>
                      <span className="font-mono text-encre-70">{d.ip}</span>
                      <span className="text-xs text-encre-45">{estTypeSuspect(d.type) ? TYPES_SUSPECTS[d.type].libelle : d.type}</span>
                    </p>
                    <p className="mt-0.5 break-all font-mono text-[12.5px]">{d.methode} {d.chemin}</p>
                    {d.agent && <p className="truncate text-xs text-encre-45" title={d.agent}>{d.agent}</p>}
                  </li>
                ))}
              </ul>
            )}
          </Carte>
        </div>
      )}
    </>
  );
}
