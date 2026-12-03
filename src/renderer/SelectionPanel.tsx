import { useEffect, useMemo, useRef, useState } from "react";
import { correctText } from "../core/editing";
import type { Project } from "../core/project";
import { captions, hasSemanticBreaks, type Segment } from "../core/timeline";

type Update = (fn: (p: Project) => Project) => void;

interface Props {
  project: Project;
  segs: Segment[];
  sel: [number, number] | null;
  /** Temps source courant : la carte affichée est mise en avant quand rien n'est sélectionné. */
  time: number;
  update: Update;
  onClear(): void;
  onSeek(t: number): void;
}

const PEN = ["M12 20h9", "M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"];
const CROSS = ["M18 6 6 18", "m6 6 12 12"];
const Icon = ({ d }: { d: string[] }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d.map((x) => (
      <path key={x} d={x} />
    ))}
  </svg>
);

/**
 * Colonne de droite : la sélection côté texte. Le texte sélectionné (✎ corrige la transcription, le son ne
 * change pas), puis les sous-titres tels qu'ils passent à l'écran, en cartes : clic entre deux mots = nouvelle
 * carte, « + » = fusionner avec la suivante, clic sur un mot = le mettre en avant.
 */
export function SelectionPanel({ project, segs, sel, time, update, onClear, onSeek }: Props) {
  return (
    <aside aria-label="Texte et sous-titres" className="flex w-[320px] shrink-0 flex-col gap-3.5 overflow-hidden border-l border-line bg-sunken p-4">
      {sel && <TextSection project={project} sel={sel} update={update} onClear={onClear} />}
      <Captions project={project} segs={segs} sel={sel} time={time} update={update} onSeek={onSeek} first={!sel} />
    </aside>
  );
}

function TextSection({ project, sel, update, onClear }: { project: Project; sel: [number, number]; update: Update; onClear(): void }) {
  const [a, b] = sel;
  const words = project.words.slice(a, b + 1);
  const text = words.map((w) => w.text.trim() || "≈").join(" ");
  const allCut = words.every((w) => w.cut);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(text);
  useEffect(() => {
    setEditing(false);
    setDraft(text);
  }, [text, a, b]);
  const save = () => {
    if (draft.trim() && draft.trim() !== text) update((p) => (correctText(p, a, b, draft), p));
    setEditing(false);
  };

  return (
    <section className="flex flex-col gap-2">
      <span className="font-semibold">Texte</span>
      {editing ? (
        <div className="flex gap-1.5">
          <input
            autoFocus
            className="field min-w-0 flex-1 text-[15px]"
            aria-label="Texte corrigé"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter") save();
              if (e.key === "Escape") (setDraft(text), setEditing(false));
            }}
          />
          <button className="btn" onClick={save} title="Entrée">
            OK
          </button>
        </div>
      ) : (
        <div className="flex items-start gap-1">
          <span className={`flex-1 text-[15px] leading-[1.35] font-medium ${allCut ? "text-muted line-through" : ""}`}>« {text} »</span>
          <button className="btn btn-icon" aria-label="Corriger le texte" title="Corriger le texte" onClick={() => setEditing(true)}>
            <Icon d={PEN} />
          </button>
          <button className="btn btn-icon" aria-label="Désélectionner" title="Désélectionner (Échap)" onClick={onClear}>
            <Icon d={CROSS} />
          </button>
        </div>
      )}
    </section>
  );
}

function Captions({ project, segs, sel, time, update, onSeek, first }: Omit<Props, "onClear"> & { first: boolean }) {
  const caps = useMemo(() => captions(project, segs), [project, segs]);
  const semantic = hasSemanticBreaks(project);
  const on = project.settings.captions;

  // Sans coupures de sens posées, les cartes viennent de la règle des N mots : on les fige avant la 1re retouche.
  const edit = (fn: (p: Project) => void) =>
    update((p) => {
      if (!semantic) for (const c of caps) p.words[c.words[c.words.length - 1]!.wordIndex]!.breakAfter = true;
      fn(p);
      return p;
    });

  const current = caps.findIndex((c) =>
    sel ? c.words.some((w) => w.wordIndex >= sel[0] && w.wordIndex <= sel[1]) : time >= c.start && time <= c.end,
  );
  const currentRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    currentRef.current?.scrollIntoView({ block: "nearest" });
  }, [current]);

  return (
    <section className={`flex min-h-0 flex-1 flex-col gap-2.5 ${first ? "" : "border-t border-line pt-3.5"}`}>
      <div className="flex items-center">
        <span className="flex-1 font-semibold">Sous-titres</span>
        <button
          className="switch"
          role="switch"
          aria-checked={on}
          aria-label="Sous-titres"
          onClick={() => update((p) => ({ ...p, settings: { ...p.settings, captions: !on } }))}
        />
      </div>
      {on && (
        <div className="-mr-2 min-h-0 flex-1 overflow-y-auto pr-2">
          <div className="flex flex-wrap items-center gap-x-px gap-y-[5px]">
            {caps.map((c, ci) => {
              const last = c.words[c.words.length - 1]!.wordIndex;
              return (
                <span key={c.words[0]!.wordIndex} className="contents">
                  <span
                    ref={ci === current ? currentRef : undefined}
                    className={`inline-flex flex-wrap items-center rounded-md border-2 bg-video px-1.5 py-1 text-xs font-extrabold text-white ${ci === current ? "border-accent" : "border-transparent"}`}
                    onMouseEnter={() => onSeek(c.start)}
                  >
                    {c.words.map((w, k) => (
                      <span key={w.wordIndex} className="contents">
                        {k > 0 && (
                          <button
                            className="relative w-[7px] self-stretch cursor-col-resize after:absolute after:top-0.5 after:bottom-0.5 after:left-[2px] after:w-[2px] after:rounded-[2px] after:bg-accent after:opacity-0 hover:after:opacity-100"
                            aria-label={`Nouvelle carte avant « ${w.text} »`}
                            title="Nouvelle carte"
                            onClick={() => edit((p) => (p.words[c.words[k - 1]!.wordIndex]!.breakAfter = true))}
                          />
                        )}
                        <button
                          className={`rounded-[4px] px-0.5 py-px uppercase hover:bg-white/15 ${project.words[w.wordIndex]!.emphasis ? "text-[#3df58a]" : ""}`}
                          aria-pressed={project.words[w.wordIndex]!.emphasis}
                          title="Mettre en avant"
                          onClick={() => update((p) => ((p.words[w.wordIndex]!.emphasis = !p.words[w.wordIndex]!.emphasis), p))}
                        >
                          {w.text}
                        </button>
                      </span>
                    ))}
                  </span>
                  {ci < caps.length - 1 && (
                    <button
                      className="mx-px h-[18px] w-[18px] rounded-[5px] border border-dashed border-faint bg-bg text-[11px] leading-none text-muted hover:border-accent hover:text-accent"
                      aria-label="Fusionner avec la carte suivante"
                      title="Fusionner"
                      onClick={() => edit((p) => (p.words[last]!.breakAfter = false))}
                    >
                      +
                    </button>
                  )}
                </span>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
