/** Titre de carte : filet rouge, étape facultative, titre et texte d'introduction. */
export function EnTete({ etape, titre, children }: { etape?: string; titre: string; children?: React.ReactNode }) {
  return (
    <div className="mb-7">
      <span className="mb-5 block h-1 w-10 bg-signal" aria-hidden="true" />
      {etape && <p className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-encre-45">{etape}</p>}
      <h1 className="text-2xl font-semibold tracking-tight text-encre">{titre}</h1>
      {children && <div className="mt-2 text-[15px] leading-relaxed text-encre-70">{children}</div>}
    </div>
  );
}
