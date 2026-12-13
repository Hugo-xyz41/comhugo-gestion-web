"use client";

import { ImagePlus, Trash2 } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { Alerte } from "@/components/formulaire";

/** Côté du carré (identique à COTE_LOGO côté serveur) et marge blanche autour du logo. */
const COTE = 256;
const MARGE = 0.08;
const POIDS_MAX_FICHIER = 15_000_000;

/** Charge l'image choisie et la dessine, entière, au centre d'un carré blanc de 256 pixels. */
async function preparerLogo(fichier: File): Promise<Blob> {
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

export function ChoixLogo({
  envoyer,
  retirer,
  aLogo,
}: {
  envoyer: (donnees: FormData) => Promise<Retour>;
  retirer: () => Promise<Retour>;
  aLogo: boolean;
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
