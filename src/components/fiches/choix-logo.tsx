"use client";

import { Globe, ImagePlus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Alerte } from "@/components/formulaire";

/** Côté du carré (identique à COTE_LOGO côté serveur) et marge blanche autour du logo. */
const COTE = 256;
const MARGE = 0.08;
const POIDS_MAX_FICHIER = 15_000_000;

/** Charge l'image choisie et la dessine, entière, au centre d'un carré blanc de 256 pixels. */
export async function preparerLogo(fichier: Blob): Promise<Blob> {
  const adresse = URL.createObjectURL(fichier);
  try {
    const image = new Image();
    image.decoding = "async";
    image.src = adresse;
    await image.decode();
    // Un SVG sans dimensions est dessiné comme un carré.
    const largeur = image.naturalWidth || COTE;
    const hauteur = image.naturalHeight || COTE;
    const toile = document.createElement("canvas");
    toile.width = COTE;
    toile.height = COTE;
    const ctx = toile.getContext("2d");
    if (!ctx) throw new Error("dessin impossible");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, COTE, COTE);
    const utile = COTE * (1 - 2 * MARGE);
    const echelle = Math.min(utile / largeur, utile / hauteur);
    const l = largeur * echelle;
    const h = hauteur * echelle;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, (COTE - l) / 2, (COTE - h) / 2, l, h);
    const blob = await new Promise<Blob | null>((resoudre) => toile.toBlob(resoudre, "image/png"));
    if (!blob) throw new Error("conversion impossible");
    return blob;
  } finally {
    URL.revokeObjectURL(adresse);
  }
}

type Retour = { erreur?: string; message?: string };
type ChercheurFavicon = () => Promise<{ image?: string; source?: string; erreur?: string }>;

/** Favicon renvoyé par le serveur (adresse « data: ») → PNG carré de 256 pixels prêt à enregistrer. */
async function faviconEnLogo(image: string): Promise<Blob> {
  const brut = await (await fetch(image)).blob();
  return preparerLogo(brut);
}

export function ChoixLogo({
  envoyer,
  retirer,
  aLogo,
  favicon,
}: {
  envoyer: (donnees: FormData) => Promise<Retour>;
  retirer: () => Promise<Retour>;
  aLogo: boolean;
  /** Récupère le favicon du site (bouton « Récupérer le favicon »). */
  favicon?: ChercheurFavicon;
}) {
  const champ = useRef<HTMLInputElement>(null);
  const [apercu, setApercu] = useState<string | null>(null);
  const [retour, setRetour] = useState<Retour>({});
  const [enCours, demarrer] = useTransition();
  const [confirmer, setConfirmer] = useState(false);

  async function choisir(fichier: File | undefined) {
    setRetour({});
    if (!fichier) return;
    if (fichier.size > POIDS_MAX_FICHIER) return setRetour({ erreur: "Fichier trop lourd (15 Mo au maximum)." });
    let png: Blob;
    try {
      png = await preparerLogo(fichier);
    } catch {
      return setRetour({ erreur: "Image illisible : choisissez un fichier PNG, JPEG, WebP, GIF ou SVG." });
    }
    setApercu(URL.createObjectURL(png));
    const donnees = new FormData();
    donnees.set("logo", png, "logo.png");
    demarrer(async () => {
      setRetour(await envoyer(donnees));
      if (champ.current) champ.current.value = "";
    });
  }

  function recupererFavicon() {
    if (!favicon) return;
    setRetour({});
    demarrer(async () => {
      const r = await favicon();
      if (!r.image) return setRetour({ erreur: r.erreur ?? "Aucun favicon trouvé." });
      let png: Blob;
      try {
        png = await faviconEnLogo(r.image);
      } catch {
        return setRetour({ erreur: "Le favicon de ce site n'a pas pu être lu par le navigateur. Ajoutez un logo à la main." });
      }
      setApercu(URL.createObjectURL(png));
      const donnees = new FormData();
      donnees.set("logo", png, "favicon.png");
      const envoi = await envoyer(donnees);
      setRetour(envoi.erreur ? envoi : { message: "Favicon du site enregistré comme vignette." });
    });
  }

  return (
    <div className="space-y-3">
      {retour.erreur && <Alerte>{retour.erreur}</Alerte>}
      {retour.message && <Alerte type="succes">{retour.message}</Alerte>}
      <div className="flex flex-wrap items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- aperçu local */}
        {apercu && <img src={apercu} alt="Aperçu du nouveau logo" width={56} height={56} className="size-14 rounded-xl border border-filet bg-white" />}
        <label className={`inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-filet bg-surface px-3.5 text-sm font-semibold text-encre-70 transition hover:border-encre/40 hover:text-encre ${enCours ? "pointer-events-none opacity-60" : ""}`}>
          <ImagePlus aria-hidden="true" className="size-3.5" />
          {enCours ? "Enregistrement…" : aLogo ? "Changer le logo" : "Ajouter un logo"}
          <input ref={champ} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" className="sr-only"
            onChange={(e) => choisir(e.target.files?.[0])} />
        </label>
        {favicon && (
          <button type="button" onClick={recupererFavicon} disabled={enCours}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-filet bg-surface px-3.5 text-sm font-semibold text-encre-70 transition hover:border-encre/40 hover:text-encre disabled:opacity-60">
            <Globe aria-hidden="true" className="size-3.5" />
            {aLogo ? "Remplacer par le favicon du site" : "Récupérer le favicon du site"}
          </button>
        )}
        {aLogo && !confirmer && (
          <button type="button" onClick={() => setConfirmer(true)} className="inline-flex items-center gap-1.5 text-sm font-semibold text-signal underline underline-offset-4">
            <Trash2 aria-hidden="true" className="size-3.5" />
            Retirer le logo…
          </button>
        )}
        {aLogo && confirmer && (
          <span className="flex flex-wrap items-center gap-3 text-sm">
            <button type="button" disabled={enCours}
              onClick={() => demarrer(async () => { setRetour(await retirer()); setConfirmer(false); setApercu(null); })}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-signal px-3.5 font-semibold text-white disabled:opacity-60">
              <Trash2 aria-hidden="true" className="size-3.5" />
              Oui, retirer
            </button>
            <button type="button" onClick={() => setConfirmer(false)} className="font-semibold underline underline-offset-4">Annuler</button>
          </span>
        )}
      </div>
      <p className="text-[13px] text-encre-45">Le logo est ajusté, entier, dans un carré blanc de 256 × 256 pixels. L&apos;image d&apos;origine n&apos;est pas conservée.</p>
    </div>
  );
}

/**
 * Récupération automatique des favicons : pour chaque site sans logo (au plus un essai par mois et par site),
 * le favicon est cherché par le serveur, ajusté ici en carré de 256 pixels puis enregistré comme vignette.
 * Discret : une petite pastille indique l'avancement ; la page se met à jour à la fin.
 */
export function FaviconsAutomatiques({
  sites,
  chercher,
  enregistrer,
}: {
  sites: string[];
  chercher: (siteId: string) => Promise<{ image?: string; erreur?: string }>;
  enregistrer: (siteId: string, donnees: FormData) => Promise<Retour>;
}) {
  const router = useRouter();
  const [fait, setFait] = useState(0);
  const [trouves, setTrouves] = useState(0);
  const lance = useRef(false);
  useEffect(() => {
    if (lance.current || sites.length === 0) return;
    lance.current = true;
    (async () => {
      let succes = 0;
      for (const id of sites) {
        try {
          const r = await chercher(id);
          if (r.image) {
            const donnees = new FormData();
            donnees.set("logo", await faviconEnLogo(r.image), "favicon.png");
            if (!(await enregistrer(id, donnees)).erreur) setTrouves(++succes);
          }
        } catch {
          /* favicon illisible : le site garde son initiale, nouvel essai dans un mois */
        }
        setFait((n) => n + 1);
      }
      if (succes > 0) router.refresh();
    })();
  }, [sites, chercher, enregistrer, router]);
  if (sites.length === 0 || fait >= sites.length) return null;
  return (
    <p role="status" className="inline-flex items-center gap-2 rounded-full bg-encre px-3 py-1 text-[13px] font-medium text-white">
      <Globe aria-hidden="true" className="size-3.5 animate-pulse" />
      Récupération des favicons… {fait}/{sites.length}{trouves ? ` · ${trouves} trouvé${trouves > 1 ? "s" : ""}` : ""}
    </p>
  );
}
