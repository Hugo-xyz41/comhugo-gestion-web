import { ChevronRight, TriangleAlert } from "lucide-react";
import { BlocCode } from "@/components/bloc-code";
import type { Etape } from "@/lib/securite/solutions-observatory";

/** Marche à suivre numérotée, à déplier au clic : une action par étape, avec le texte exact à copier. */
export function MarcheASuivre({ titre, etapes, attention }: { titre: string; etapes: Etape[]; attention: string[] }) {
  return (
    <details className="group mt-2.5">
      <summary className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-encre px-3 py-1.5 text-[13px] font-semibold text-white hover:bg-encre/90">
        <ChevronRight aria-hidden="true" className="size-4 transition-transform group-open:rotate-90" />
        {titre} ({etapes.length} étapes)
      </summary>
      <Precautions textes={attention} />
      <ol className="mt-3 space-y-3">
        {etapes.map((e, i) => (
          <li key={i} className="flex gap-3">
            <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center rounded-full bg-encre text-[12px] font-bold text-white">{i + 1}</span>
            <div className="min-w-0 flex-1 space-y-2 break-words pt-0.5">
              <p>{e.texte}</p>
              {e.code && <BlocCode code={e.code} />}
            </div>
          </li>
        ))}
      </ol>
    </details>
  );
}

export function Precautions({ textes }: { textes: string[] }) {
  if (!textes.length) return null;
  return (
    <div className="mt-2.5 flex gap-2 rounded-lg border border-amber-500 bg-amber-50 px-3 py-2 text-amber-950">
      <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 space-y-1">{textes.map((t) => <p key={t}>{t}</p>)}</div>
    </div>
  );
}
