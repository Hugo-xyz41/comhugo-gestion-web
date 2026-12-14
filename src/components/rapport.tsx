import Link from "next/link";
import { ICONES, Picto } from "@/components/icones";
import { Vide } from "@/components/page";
import { ETAPES_PERIODE, TYPES_PRESTATION } from "@/lib/metier/libelles";
import {
  HORIZONS,
  libelleEtape,
  PRIORITES,
  RUBRIQUES,
  SANS_INTERVENTION,
  type CleSansIntervention,
  type ContenuRapport,
  type ElementRapport,
  type FiltresRapport,
  type Priorite,
  type Rubrique,
} from "@/lib/metier/rapport";

/** Briques d'affichage du rapport quotidien (page Rapports et tableau de bord). */

const TONS: Record<Priorite, { barre: string; pastille: string }> = {
  urgent: { barre: "border-l-signal", pastille: "bg-signal text-white" },
  a_prevoir: { barre: "border-l-amber-500", pastille: "bg-amber-100 text-amber-900" },
};

function Element({ e }: { e: ElementRapport }) {
  return (
    <li>
      <Link href={e.lien} className={`group block rounded-xl border border-filet border-l-4 bg-surface px-4 py-3 transition hover:border-encre/30 hover:shadow-sm ${TONS[e.priorite].barre}`}>
        <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="font-semibold group-hover:underline group-hover:decoration-signal group-hover:underline-offset-4">{e.titre}</span>
          {e.clientNom && !e.titre.includes(e.clientNom) && <span className="text-sm text-encre-45">{e.clientNom}</span>}
          {e.formuleNom && <span className="text-sm text-encre-45">· {e.formuleNom}</span>}
        </span>
        <span className="mt-1 block text-sm leading-relaxed text-encre-70">{e.detail}</span>
      </Link>
    </li>
  );
}

/** Éléments groupés par rubrique (déjà triés par priorité puis date). */
export function ListeElements({ elements, vide, groupes = true }: { elements: ElementRapport[]; vide: string; groupes?: boolean }) {
  if (!elements.length) return <Vide>{vide}</Vide>;
  if (!groupes)
    return (
      <ul className="space-y-2">
        {elements.map((e) => <Element key={e.cle} e={e} />)}
      </ul>
    );
  return (
    <div className="space-y-5">
      {(Object.keys(RUBRIQUES) as Rubrique[]).map((r) => {
        const liste = elements.filter((e) => e.rubrique === r);
        if (!liste.length) return null;
        return (
          <section key={r}>
            <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-encre-45">
              {RUBRIQUES[r]} <span className="font-normal">({liste.length})</span>
            </h3>
            <ul className="space-y-2">
              {liste.map((e) => <Element key={e.cle} e={e} />)}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

export function TitrePriorite({ priorite, nombre }: { priorite: Priorite; nombre: number }) {
  return (
    <h2 className="mb-3 flex items-center gap-2.5 text-lg font-semibold tracking-tight">
      <span className={`inline-flex min-w-8 items-center justify-center rounded-lg px-2 py-0.5 text-sm font-bold ${TONS[priorite].pastille}`}>{nombre}</span>
      {priorite === "urgent" ? "Actions urgentes" : "Actions à prévoir"}
    </h2>
  );
}

export function ChiffresRapport({ c }: { c: ContenuRapport }) {
  const cases = [
    { n: c.chiffres.urgents, libelle: "actions urgentes", rouge: true },
    { n: c.chiffres.aPrevoir, libelle: "actions à prévoir", rouge: false },
    { n: c.chiffres.echeances60, libelle: "échéances dans les 60 jours", rouge: false },
    { n: c.chiffres.aValider, libelle: "rappels à valider", rouge: true },
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-4">
      {cases.map((k) => (
        <div key={k.libelle} className={`rounded-2xl border-2 bg-surface p-4 ${k.rouge && k.n > 0 ? "border-signal bg-signal/[0.04]" : "border-transparent"}`}>
          <p className={`text-3xl font-semibold tracking-tight ${k.rouge && k.n > 0 ? "text-signal" : ""}`}>{k.n}</p>
          <p className="mt-1 text-sm text-encre-70">{k.libelle}</p>
        </div>
      ))}
    </div>
  );
}

export function SansIntervention({ c }: { c: ContenuRapport }) {
  const cles = (Object.keys(SANS_INTERVENTION) as CleSansIntervention[]).filter((k) => c.sansIntervention[k].nombre > 0);
  if (!cles.length) return <Vide>Rien à signaler.</Vide>;
  return (
    <dl className="space-y-3 text-sm">
      {cles.map((k) => {
        const { nombre, exemples } = c.sansIntervention[k];
        return (
          <div key={k}>
            <dt className="font-semibold">
              {SANS_INTERVENTION[k]} : {nombre}
            </dt>
            {exemples.length > 0 && (
              <dd className="mt-0.5 leading-relaxed text-encre-45">
                {exemples.join(" · ")}
                {nombre > exemples.length ? " · …" : ""}
              </dd>
            )}
          </div>
        );
      })}
    </dl>
  );
}

const SELECT = "h-10 min-w-0 rounded-lg border border-filet bg-surface px-2.5 text-sm outline-none focus:border-encre";

/** Filtres (formulaire GET : l'adresse de la page garde la sélection). Les listes ne proposent que les valeurs présentes. */
export function FiltresElements({ elements, valeurs, action }: { elements: ElementRapport[]; valeurs: FiltresRapport; action: string }) {
  const distincts = (paires: [string | null, string | null][]) =>
    [...new Map(paires.filter((p): p is [string, string] => Boolean(p[0] && p[1]))).entries()].sort((a, b) => a[1].localeCompare(b[1], "fr"));
  const clients = distincts(elements.map((e) => [e.clientId, e.clientNom]));
  const formules = distincts(elements.map((e) => [e.formuleId, e.formuleNom]));
  const etapes = [...Object.keys(ETAPES_PERIODE), "expire"].filter((k) => elements.some((e) => e.etape === k));
  const actif = Object.values(valeurs).some(Boolean);
  return (
    <form action={action} className="grid gap-2.5 rounded-2xl border border-filet bg-surface p-4 sm:grid-cols-2 lg:grid-cols-4" role="search" aria-label="Filtrer les actions">
      <select name="priorite" defaultValue={valeurs.priorite ?? ""} aria-label="Priorité" className={SELECT}>
        <option value="">Toutes les priorités</option>
        {Object.entries(PRIORITES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      <select name="horizon" defaultValue={valeurs.horizon ?? ""} aria-label="Échéance" className={SELECT}>
        <option value="">Toutes les échéances</option>
        {Object.entries(HORIZONS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      <select name="client" defaultValue={valeurs.client ?? ""} aria-label="Client" className={SELECT}>
        <option value="">Tous les clients</option>
        {clients.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      <select name="type" defaultValue={valeurs.type ?? ""} aria-label="Type de prestation" className={SELECT}>
        <option value="">Tous les types de prestation</option>
        {Object.entries(TYPES_PRESTATION).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      <select name="formule" defaultValue={valeurs.formule ?? ""} aria-label="Niveau de maintenance" className={SELECT}>
        <option value="">Tous les niveaux de maintenance</option>
        {formules.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      <select name="etape" defaultValue={valeurs.etape ?? ""} aria-label="Statut du renouvellement" className={SELECT}>
        <option value="">Tous les statuts</option>
        {etapes.map((v) => <option key={v} value={v}>{libelleEtape(v)}</option>)}
      </select>
      <label className="flex items-center gap-2 text-sm text-encre-70">
        <span className="shrink-0">Du</span>
        <input type="date" name="du" defaultValue={valeurs.du ?? ""} className={`${SELECT} w-full`} />
      </label>
      <label className="flex items-center gap-2 text-sm text-encre-70">
        <span className="shrink-0">au</span>
        <input type="date" name="au" defaultValue={valeurs.au ?? ""} className={`${SELECT} w-full`} />
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-4">
        <button type="submit" className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-encre px-4 text-sm font-semibold text-white hover:bg-encre/90">
          <Picto icone={ICONES.recherche} />Filtrer
        </button>
        {actif && (
          <Link href={action} className="text-sm text-encre-70 underline decoration-filet underline-offset-4 hover:text-encre">
            Effacer les filtres
          </Link>
        )}
        <span className="text-[13px] text-encre-45">Les dates portent sur la date utile de chaque action (date limite, échéance ou relance).</span>
      </div>
    </form>
  );
}

/** Lit les filtres de l'adresse (?client=…&priorite=…). */
export function lireFiltres(parametres: Record<string, string | string[] | undefined>): FiltresRapport {
  const v = (cle: string) => {
    const brut = parametres[cle];
    const texte = (Array.isArray(brut) ? brut[0] : brut)?.trim().slice(0, 60);
    return texte ? texte : null;
  };
  return { client: v("client"), type: v("type"), formule: v("formule"), etape: v("etape"), priorite: v("priorite"), horizon: v("horizon"), du: v("du"), au: v("au") };
}
