import { useState } from "react";
import { addTag, caption } from "../core/publication";
import type { Publication, Tag } from "../core/revue";

const CopyIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="9" y="9" width="13" height="13" rx="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </svg>
);
const RefreshIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 12a9 9 0 1 1-2.64-6.36" />
    <path d="M21 3v6h-6" />
  </svg>
);

/** Arrêter la génération en cours : le carré de l'app (comme pour Claude dans le montage). */
const StopButton = ({ onClick }: { onClick(): void }) => (
  <button className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink text-bg hover:opacity-90" aria-label="Arrêter" title="Arrêter" onClick={onClick}>
    <svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true">
      <rect width="10" height="10" rx="1.5" fill="currentColor" />
    </svg>
  </button>
);

/** Nuage de tags : une pastille par tag, cliquer la choisit ou l'écarte ; « + » en ajoute un, choisi d'office. */
function TagCloud({ tags, onChange }: { tags: Tag[]; onChange(t: Tag[]): void }) {
  const [adding, setAdding] = useState<string | null>(null);
  const add = () => {
    if (adding !== null) onChange(addTag(tags, adding));
    setAdding(null);
  };
  const pill = "inline-flex h-7 items-center rounded-full border px-2.5 text-[12px] font-medium";
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Tags">
      {tags.map((t) => (
        <button
          key={t.text}
          aria-pressed={t.on}
          className={`${pill} cursor-pointer ${t.on ? "border-accent bg-accent-soft text-ink" : "border-line text-muted hover:bg-hover hover:text-ink"}`}
          onClick={() => onChange(tags.map((x) => (x === t ? { ...x, on: !x.on } : x)))}
        >
          #{t.text}
        </button>
      ))}
      {adding === null ? (
        <button className={`${pill} w-7 cursor-pointer justify-center border-dashed border-line px-0 text-muted hover:bg-hover hover:text-ink`} aria-label="Ajouter un tag" title="Ajouter un tag" onClick={() => setAdding("")}>
          +
        </button>
      ) : (
        <span className={`${pill} border-accent bg-bg pr-1`}>
          #
          <input
            autoFocus
            className="bare w-28 bg-transparent font-[inherit] text-ink outline-none"
            value={adding}
            onChange={(e) => setAdding(e.target.value)}
            onBlur={add}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.preventDefault(), add());
              if (e.key === "Escape") (e.preventDefault(), setAdding(null));
            }}
          />
        </span>
      )}
    </div>
  );
}

/**
 * Colonne Publication de la revue, préparée par Claude à l'export (ADR 0025) : un titre parmi trois, réécrivable
 * sur place, la description, les tags ; Copier prend description et tags choisis. Sans publication (échec de
 * Claude), on la génère d'ici.
 */
export function PublicationPanel({
  publication,
  generating,
  onChange,
  onGenerate,
  onCancel,
}: {
  publication: Publication | null;
  generating: boolean;
  onChange(p: Publication): void;
  onGenerate(): void;
  onCancel(): void;
}) {
  const pub = publication;
  return (
    <aside className="flex w-[320px] shrink-0 flex-col gap-4 overflow-y-auto border-r border-line bg-bg p-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold tracking-wide text-muted uppercase">Publication</span>
        {generating ? (
          <StopButton onClick={onCancel} />
        ) : (
          pub && (
            <button className="btn btn-icon h-6 w-6" aria-label="Regénérer" title="Nouvelles propositions de Claude" onClick={onGenerate}>
              <RefreshIcon />
            </button>
          )
        )}
      </div>
      {!pub ? (
        <button className="btn self-start" disabled={generating} onClick={onGenerate}>
          {generating ? "…" : "Générer"}
        </button>
      ) : (
        <>
          <div className="flex flex-col gap-1.5" role="radiogroup" aria-label="Titre">
            <span className="text-xs font-medium text-muted">Titre</span>
            {pub.titles.map((t, i) => (
              <label key={i} className={`flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 ${pub.title === i ? "border-accent bg-accent-soft" : "border-line hover:bg-hover"}`}>
                <input type="radio" className="sr-only" checked={pub.title === i} onChange={() => onChange({ ...pub, title: i })} />
                <input
                  className="bare flex-1 bg-transparent outline-none"
                  value={t}
                  onFocus={() => pub.title !== i && onChange({ ...pub, title: i })}
                  onChange={(e) => onChange({ ...pub, title: i, titles: pub.titles.map((x, k) => (k === i ? e.target.value : x)) })}
                />
              </label>
            ))}
          </div>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-muted">Description</span>
            <textarea rows={6} className="field resize-none leading-5" value={pub.description} onChange={(e) => onChange({ ...pub, description: e.target.value })} />
          </label>
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-muted">Tags</span>
            <TagCloud tags={pub.tags} onChange={(tags) => onChange({ ...pub, tags })} />
          </div>
          <button className="btn self-start" onClick={() => navigator.clipboard.writeText(caption(pub))}>
            <CopyIcon /> Copier
          </button>
        </>
      )}
    </aside>
  );
}
