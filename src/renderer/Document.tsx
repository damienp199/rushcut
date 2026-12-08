import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import type { Cut } from "../core/cutlist";
import type { Project } from "../core/project";
import { NoteBadge, type ShownNote } from "./EditorNotes";

interface Props {
  project: Project;
  cuts: Cut[];
  time: number;
  selected: string | null;
  showDeleted: boolean;
  onSelectCut(key: string): void;
  /** Mots sélectionnés (inclus). */
  sel: [number, number] | null;
  onSel(sel: [number, number] | null): void;
  seek(t: number): void;
  /** Double-clic sur un mot : corriger le texte de la sélection. */
  onEdit(): void;
  /** Correction en cours : la sélection devient un champ, sur place. */
  editing: boolean;
  /** Fin de la correction : le nouveau texte, ou null (annulée). */
  /** Accroche, tapée tout en haut du texte. */
  onHook(hook: string): void;
  onCorrect(text: string | null): void;
  /** Clic sur une fin de sous-titre « | » : la retirer. */
  onRemoveBreak(i: number): void;
  /** Notes de revue : numéro au début de leur passage, passage souligné tant qu'elles ne sont pas faites. */
  notes: ShownNote[];
  currentNote: string | null;
  onOpenNote(n: ShownNote): void;
}

const KIND_LABEL: Record<string, string> = {
  pause: "blanc",
  "faux-départ": "faux départ",
  "prise ratée": "prise ratée",
  manuel: "retiré à la main",
};
export const kindLabel = (k: string) => KIND_LABEL[k] ?? k;
export const secs = (v: number) => `${v.toFixed(v < 10 ? 2 : 1).replace(".", ",")} s`;

/**
 * Le document : la transcription, où chaque coupe est un marqueur compact (« ✂ tic · 0,35 s ») qu'on
 * sélectionne pour la régler. Le texte coupé reste consultable (interrupteur « Afficher le texte coupé »).
 * Mots : glisser = sélectionner et boucler (la bande du bas et la colonne de droite l'éditent) ; clic = aller au
 * mot ; Maj+clic = étendre la sélection.
 */
export function Document({ project, cuts, time, selected, showDeleted, onSelectCut, sel, onSel, seek, onEdit, onRemoveBreak, editing, onCorrect, onHook, notes, currentNote, onOpenNote }: Props) {
  // Sélection au glissé : ancre au mousedown, extension au survol tant que le bouton est enfoncé.
  const drag = useRef<{ anchor: number; last: number } | null>(null);
  useEffect(() => {
    const up = () => {
      drag.current = null;
    };
    window.addEventListener("mouseup", up);
    return () => window.removeEventListener("mouseup", up);
  }, []);
  const activeRef = useRef<HTMLSpanElement>(null);
  const box = useRef<HTMLDivElement>(null);

  // Tout passage retiré a son marqueur ; un blanc gardé disparaît.
  const visible = (c: Cut) => c.active;

  // Suite d'éléments dans l'ordre : mots, coupes de mots, blancs. Texte coupé affiché : chaque mot coupé
  // reste un mot (barré), qu'on peut sélectionner et remettre en partie, sans marqueur ;
  // masqué : un marqueur compact à la place des mots.
  const items = useMemo(() => {
    const wordCut = new Map(cuts.filter((c) => c.words).map((c) => [c.words![0], c]));
    // Un blanc s'affiche juste après le mot gardé qui le précède.
    const pauses = new Map(cuts.filter((c) => c.kind === "pause").map((c) => [c.left, c]));
    const out: ({ type: "word"; i: number; cut?: Cut } | { type: "cut"; cut: Cut })[] = [];
    // Blanc avant le premier mot gardé.
    const lead = pauses.get(-1);
    if (lead) out.push({ type: "cut", cut: lead });
    for (let i = 0; i < project.words.length; i++) {
      const c = wordCut.get(i);
      if (c) {
        if (showDeleted) for (let k = c.words![0]; k <= c.words![1]; k++) out.push({ type: "word", i: k, cut: c });
        else out.push({ type: "cut", cut: c });
        i = c.words![1];
        continue;
      }
      out.push({ type: "word", i });
      const pause = pauses.get(i);
      if (pause) out.push({ type: "cut", cut: pause });
    }
    return out;
  }, [project.words, cuts, showDeleted]);

  // Notes par premier mot de leur passage : deux notes rapprochées peuvent commencer au même mot.
  const noteAt = useMemo(() => {
    const m = new Map<number, ShownNote[]>();
    for (const n of notes) if (n.passage) m.set(n.passage[0], [...(m.get(n.passage[0]) ?? []), n]);
    return m;
  }, [notes]);
  const marked = (i: number) => notes.some((n) => !n.done && n.passage && i >= n.passage[0] && i <= n.passage[1]);

  // Mot en cours de lecture ; en mode original, les mots retirés sont lus aussi.
  const activeWord = project.words.findIndex((w) => (showDeleted || !w.cut) && time >= w.start && time < w.end);
  useEffect(() => {
    const el = activeRef.current;
    const b = box.current;
    if (!el || !b) return;
    const r = el.getBoundingClientRect();
    const bb = b.getBoundingClientRect();
    if (r.top < bb.top + 40 || r.bottom > bb.bottom - 40) el.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [activeWord]);


  return (
    <div ref={box} className="min-h-0 flex-1 overflow-y-auto px-8 py-6">
      {/* L'accroche, en titre du texte : elle défile avec lui. */}
      <input
        className="bare mx-auto mb-3 block w-full max-w-[700px] border-b border-line bg-transparent pb-2 font-[inherit] text-[20px] font-semibold text-ink placeholder:font-normal placeholder:text-faint"
        placeholder="Accroche"
        aria-label="Accroche"
        value={project.hook}
        onChange={(e) => onHook(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
        }}
      />
      <div className="mx-auto max-w-[700px] select-none text-[17px] leading-[2.1]">
        {groupSelection(items.map((it) => {
          if (it.type === "cut") {
            const c = it.cut;
            if (!visible(c)) return null;
            const dur = c.end - c.start;
            return (
              <button
                key={`cut-${c.key}`}
                className="chip"
                data-ai={c.by === "claude"}
                data-inactive={!c.active}
                aria-current={selected === c.key}
                aria-label={`${kindLabel(c.kind)}, ${secs(Math.max(0, dur))}${c.by === "claude" ? ", par Claude" : ""}${c.active ? "" : ", gardé"}`}
                title={c.reason || undefined}
                onClick={() => onSelectCut(c.key)}
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="6" cy="6" r="3" /><circle cx="6" cy="18" r="3" /><path d="M20 4 8.12 15.88" /><path d="M14.47 14.48 20 20" /><path d="M8.12 8.12 12 12" />
                </svg>
                <span>
                  {c.kind === "pause" ? "" : `${kindLabel(c.kind)} · `}
                  {c.active ? secs(Math.max(0, dur)) : "gardé"}
                </span>
              </button>
            );
          }
          const i = it.i;
          const w = project.words[i]!;
          const inSel = sel !== null && i >= sel[0] && i <= sel[1];
          const lastInSel = inSel && i === sel![1];
          // Mot coupé affiché : barré, bleu-vert si c'est une suggestion de Claude, fond léger si sa coupe est sélectionnée.
          const cutCls = it.cut
            ? `line-through ${it.cut.by === "claude" ? "text-info" : "text-muted"} ${selected === it.cut.key ? "bg-accent-soft" : ""}`
            : "";
          const label = w.recovered && !w.text.trim() ? `≈ ${secs(w.end - w.start)}` : w.text.trim();
          const starting = noteAt.get(i) ?? [];
          return (
            <Fragment key={`t${i}`}>
              {starting.map((note) => (
                <Fragment key={note.id}>
                  <NoteBadge note={note} current={currentNote === note.id} onOpen={() => onOpenNote(note)} />{" "}
                </Fragment>
              ))}
              <span
                ref={i === activeWord ? activeRef : undefined}
                onMouseDown={(e) => {
                  e.preventDefault();
                  // Le clavier revient au texte (sinon ⌫ irait au champ de la colonne de droite).
                  (document.activeElement as HTMLElement | null)?.blur();
                  if (e.shiftKey && sel) {
                    onSel([Math.min(sel[0], i), Math.max(sel[1], i)]);
                    return;
                  }
                  drag.current = { anchor: i, last: i };
                  onSel([i, i]);
                  seek(w.start);
                }}
                onMouseEnter={() => {
                  const d = drag.current;
                  if (!d) return;
                  d.last = i;
                  onSel([Math.min(d.anchor, i), Math.max(d.anchor, i)]);
                }}
                onDoubleClick={() => (onSel([i, i]), onEdit())}
                data-word={i}
                title={it.cut?.reason || undefined}
                className={`cursor-text rounded-[2px] ${cutCls} ${w.emphasis && !w.cut ? "font-bold text-success" : ""} ${w.recovered ? "italic text-recovered underline decoration-dotted" : ""} ${
                  !w.cut && marked(i) ? "underline decoration-accent decoration-dotted decoration-2 underline-offset-[5px]" : ""
                } ${
                  i === activeWord ? "bg-highlight" : inSel ? "" : "hover:bg-hover"
                }`}
              >
                {label}
              </span>
              {w.breakAfter && !w.cut && (
                <button
                  className="cursor-pointer px-0.5 text-faint hover:text-accent"
                  aria-label={`Retirer la fin de sous-titre après « ${w.text.trim()} »`}
                  title="Retirer la fin de sous-titre"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={() => onRemoveBreak(i)}
                >
                  |
                </button>
              )}
              {!lastInSel && " "}
            </Fragment>
          );
        }), items, sel, editing && sel ? (
          <InlineEdit
            key="edit"
            initial={project.words.slice(sel[0], sel[1] + 1).map((w) => w.text.trim()).join(" ")}
            onDone={onCorrect}
          />
        ) : null, (edge, e) => {
          // Poignée : l'autre bout de la sélection devient l'ancre, le glissé étend ce côté-ci.
          e.preventDefault();
          e.stopPropagation();
          if (!sel) return;
          drag.current = edge === "start" ? { anchor: sel[1], last: sel[0] } : { anchor: sel[0], last: sel[1] };
        })}
      </div>
    </div>
  );
}

/**
 * Regroupe les éléments rendus de la sélection dans UNE boîte (fond d'accent, crochets aux bouts), comme les
 * marqueurs de coupe : on voit d'un coup d'œil ce qui est sélectionné. La boîte suit les retours à la ligne.
 * Une poignée à chaque bout : la tirer étend ou réduit la sélection de ce côté.
 */
function groupSelection(
  nodes: React.ReactNode[],
  items: ({ type: "word"; i: number } | { type: "cut"; cut: Cut })[],
  sel: [number, number] | null,
  edit: React.ReactNode,
  onHandle: (edge: "start" | "end", e: React.MouseEvent) => void,
) {
  if (!sel) return nodes;
  // Un marqueur qui remplace des mots retirés couvre ces mots : la sélection reste visible après « Retirer ».
  const covers = (it: (typeof items)[number], i: number) =>
    it.type === "word" ? it.i === i : !!it.cut.words && i >= it.cut.words[0] && i <= it.cut.words[1];
  const handle = (edge: "start" | "end") => (
    <span
      key={`handle-${edge}`}
      className="selhandle"
      data-edge={edge}
      aria-hidden="true"
      title={edge === "start" ? "Étendre vers la gauche" : "Étendre vers la droite"}
      onMouseDown={(e) => onHandle(edge, e)}
    />
  );
  const wrap = (box: React.ReactNode[]) => (
    <span key="selection" className="selbox">
      {handle("start")}
      {box}
      {handle("end")}
    </span>
  );
  const out: React.ReactNode[] = [];
  let box: React.ReactNode[] = [];
  let inside = false;
  items.forEach((it, k) => {
    if (!inside && covers(it, sel[0])) inside = true;
    if (inside) box.push(nodes[k]);
    else out.push(nodes[k]);
    if (inside && covers(it, sel[1])) {
      inside = false;
      out.push(edit ?? wrap(box), " ");
      box = [];
    }
  });
  if (box.length) out.push(wrap(box));
  return out;
}

/** Correction sur place : la sélection devient un champ. Entrée valide, Échap ou clic ailleurs annule. */
function InlineEdit({ initial, onDone }: { initial: string; onDone(text: string | null): void }) {
  const [draft, setDraft] = useState(initial);
  return (
    <input
      autoFocus
      aria-label="Texte corrigé"
      className="rounded-md border-[1.5px] border-accent bg-bg px-1 font-[inherit] text-[17px] outline-none"
      style={{ width: `${Math.max(3, draft.length + 1)}ch` }}
      value={draft}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setDraft(e.target.value)}
      onMouseDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") onDone(draft.trim() && draft.trim() !== initial ? draft : null);
        if (e.key === "Escape") onDone(null);
      }}
      onBlur={() => onDone(null)}
    />
  );
}
