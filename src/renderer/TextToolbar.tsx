import { useEffect, useState } from "react";
import type { Cut } from "../core/cutlist";
import { correctText } from "../core/editing";
import type { Project } from "../core/project";
import { kindLabel, type CutFilter } from "./Document";

interface Props {
  project: Project;
  sel: [number, number] | null;
  /** Passage retiré concerné : celui cliqué, ou celui qui contient la sélection. */
  cut: Cut | null;
  update(fn: (p: Project) => Project): void;
  onRemove(): void;
  onRestore(range: [number, number]): void;
  onAccept(cut: Cut): void;
  onHold(cut: Cut, hold: boolean): void;
  onToggleEmphasis(): void;
  onToggleBreak(): void;
  /** Correction du texte en cours (✎ ou double-clic sur un mot). */
  editing: boolean;
  onEditing(v: boolean): void;
  filter: CutFilter;
  onFilter(f: CutFilter): void;
  counts: Record<CutFilter, number>;
  showDeleted: boolean;
  onShowDeleted(v: boolean): void;
  suggestions: number;
  onAcceptAll(): void;
}

const Kbd = ({ children }: { children: React.ReactNode }) => (
  <kbd className="rounded-[4px] border border-line bg-bg px-1 font-[inherit] text-[11px] leading-4 font-medium text-muted">{children}</kbd>
);
const Icon = ({ d, w = 1.75 }: { d: string[]; w?: number }) => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d.map((x) => (
      <path key={x} d={x} />
    ))}
  </svg>
);
const TRASH = ["M3 6h18", "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6", "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"];
const UNDO = ["M3 12a9 9 0 1 0 3-6.7L3 8", "M3 3v5h5"];
const KEEP = ["M8 3H5a2 2 0 0 0-2 2v3", "M21 8V5a2 2 0 0 0-2-2h-3", "M3 16v3a2 2 0 0 0 2 2h3", "M16 21h3a2 2 0 0 0 2-2v-3"];
const BOLD = ["M6 12h9a4 4 0 0 1 0 8H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h7a4 4 0 0 1 0 8"];
const RETURN = ["M9 10 4 15l5 5", "M20 4v7a4 4 0 0 1-4 4H4"];
const PEN = ["M12 20h9", "M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"];
const STRIKE = ["M16 4H9a3 3 0 0 0-2.83 4", "M14 12a4 4 0 0 1 0 8H6", "M4 12h16"];

/**
 * Barre d'outils au-dessus du texte, comme dans un traitement de texte : on sélectionne, puis on applique.
 * À gauche, ce qu'on fait à la sélection (retirer / remettre, mot clé, fin de sous-titre, corriger) ;
 * à droite, ce qu'on affiche (filtres des passages retirés, texte retiré).
 */
export function TextToolbar(props: Props) {
  const { project, sel, cut } = props;
  const words = project.words;
  const allCut = sel ? words.slice(sel[0], sel[1] + 1).every((w) => w.cut) : false;
  const kept = sel ? words.slice(sel[0], sel[1] + 1).filter((w) => !w.cut) : [];
  const textual = kept.length > 0;
  const emphasis = textual && kept.every((w) => w.emphasis);
  const lastKept = sel ? [...words.slice(sel[0], sel[1] + 1)].reverse().find((w) => !w.cut) : undefined;
  const breakAfter = !!lastKept?.breakAfter;

  let main: React.ReactNode = (
    <button className="btn h-[30px] min-w-[120px] font-semibold" disabled>
      <Icon d={TRASH} />
      Retirer
      <span className="ml-auto">
        <Kbd>⌫</Kbd>
      </span>
    </button>
  );
  if (sel && !allCut)
    main = (
      <button className="btn h-[30px] min-w-[120px] bg-bg font-semibold" onClick={props.onRemove}>
        <Icon d={TRASH} />
        Retirer
        <span className="ml-auto">
          <Kbd>⌫</Kbd>
        </span>
      </button>
    );
  else if (cut?.suggested)
    main = (
      <span className="flex items-center gap-2">
        <button className="btn h-[30px] border-info bg-info-soft font-semibold" onClick={() => props.onAccept(cut)}>
          Accepter
        </button>
        <button className="btn h-[30px]" onClick={() => cut.words && props.onRestore(cut.words)}>
          Refuser
        </button>
        <span className="text-info" title={cut.reason || undefined}>
          {kindLabel(cut.kind)}
        </span>
      </span>
    );
  else if (sel && allCut) {
    const whole = cut?.words && (cut.words[0] !== sel[0] || cut.words[1] !== sel[1]) ? cut.words : null;
    const count = sel[1] - sel[0] + 1;
    main = (
      <span className="flex items-center gap-3">
        <button className="btn h-[30px] min-w-[120px] bg-bg font-semibold" onClick={() => props.onRestore(sel)}>
          <Icon d={UNDO} />
          {whole ? `Remettre ${count > 1 ? `ces ${count} mots` : "ce mot"}` : "Remettre"}
        </button>
        {whole && (
          <button className="text-muted underline decoration-[rgba(0,0,0,0.25)]" onClick={() => props.onRestore(whole)}>
            tout le passage
          </button>
        )}
      </span>
    );
  } else if (cut?.kind === "pause")
    main = (
      <button className="btn h-[30px] min-w-[120px] bg-bg font-semibold" onClick={() => props.onHold(cut, cut.active)}>
        <Icon d={cut.active ? KEEP : TRASH} />
        {cut.active ? "Garder ce blanc" : "Retirer ce blanc"}
      </button>
    );
  else if (cut?.words)
    main = (
      <button className="btn h-[30px] min-w-[120px] bg-bg font-semibold" onClick={() => props.onRestore(cut.words!)}>
        <Icon d={UNDO} />
        Remettre
      </button>
    );

  return (
    <div className="flex min-h-[47px] flex-wrap items-center gap-2 border-b border-line px-4 py-2">
      {props.editing && sel ? (
        <Correction project={project} sel={sel} update={props.update} onDone={() => props.onEditing(false)} />
      ) : (
        <>
          {main}
          <span className="mx-1 h-5 w-px bg-line" />
          <button className={`btn h-[30px] ${emphasis ? "border-accent bg-accent-soft" : ""}`} aria-pressed={emphasis} disabled={!textual} onClick={props.onToggleEmphasis}>
            <Icon d={BOLD} w={2.25} />
            Mot clé <Kbd>⌘B</Kbd>
          </button>
          <button className={`btn h-[30px] ${breakAfter ? "border-accent bg-accent-soft" : ""}`} aria-pressed={breakAfter} disabled={!textual} onClick={props.onToggleBreak}>
            <Icon d={RETURN} />
            Fin de sous-titre <Kbd>↵</Kbd>
          </button>
          <button className="btn h-[30px] w-[30px] justify-center p-0" disabled={!sel} aria-label="Corriger le texte" title="Corriger le texte (double-clic)" onClick={() => props.onEditing(true)}>
            <Icon d={PEN} />
          </button>
        </>
      )}
      <span className="ml-auto flex items-center gap-2">
        {props.suggestions > 0 && (
          <button className="btn h-[30px]" onClick={props.onAcceptAll} title="Accepter toutes les suggestions de Claude">
            Accepter · {props.suggestions}
          </button>
        )}
        <span className="segs" role="group" aria-label="Passages retirés">
          {(
            [
              ["all", "Toutes"],
              ["claude", "Claude"],
              ["pause", "Blancs"],
            ] as [CutFilter, string][]
          ).map(([f, label]) => (
            <button key={f} className="seg" aria-pressed={props.filter === f} onClick={() => props.onFilter(f)}>
              {label} · {props.counts[f]}
            </button>
          ))}
        </span>
        <button
          className={`btn h-[30px] w-[30px] justify-center p-0 ${props.showDeleted ? "border-accent bg-accent-soft" : ""}`}
          aria-pressed={props.showDeleted}
          aria-label="Afficher le texte retiré"
          title="Afficher le texte retiré"
          onClick={() => props.onShowDeleted(!props.showDeleted)}
        >
          <Icon d={STRIKE} />
        </button>
      </span>
    </div>
  );
}

/** Correction du texte de la sélection, à la place des outils : Entrée valide, Échap annule. Le son ne change pas. */
function Correction({ project, sel, update, onDone }: { project: Project; sel: [number, number]; update: Props["update"]; onDone(): void }) {
  const [a, b] = sel;
  const text = project.words.slice(a, b + 1).map((w) => w.text.trim()).join(" ");
  const [draft, setDraft] = useState(text);
  useEffect(() => setDraft(text), [text]);
  const save = () => {
    if (draft.trim() && draft.trim() !== text) update((p) => (correctText(p, a, b, draft), p));
    onDone();
  };
  return (
    <span className="flex min-w-[320px] flex-1 items-center gap-2">
      <input
        autoFocus
        className="field h-[30px] flex-1 text-[15px]"
        aria-label="Texte corrigé"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") save();
          if (e.key === "Escape") onDone();
        }}
        onBlur={onDone}
      />
      <button className="btn h-[30px]" onMouseDown={(e) => e.preventDefault()} onClick={save} title="Entrée">
        OK
      </button>
    </span>
  );
}
