import { Fragment, useEffect, useMemo, useRef } from "react";
import type { Cut } from "../core/cutlist";
import type { Project } from "../core/project";

export type CutFilter = "all" | "claude" | "pause";

interface Props {
  project: Project;
  cuts: Cut[];
  time: number;
  selected: string | null;
  filter: CutFilter;
  showDeleted: boolean;
  onSelectCut(key: string): void;
  /** Mots sélectionnés (inclus), l'inspecteur les édite. */
  sel: [number, number] | null;
  onSel(sel: [number, number] | null): void;
  seek(t: number): void;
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
 * Mots : glisser = sélectionner (l'inspecteur à droite édite la sélection) ; clic = aller au mot ;
 * Maj+clic = étendre la sélection.
 */
export function Document({ project, cuts, time, selected, filter, showDeleted, onSelectCut, sel, onSel, seek }: Props) {
  // Sélection au glissé : ancre au mousedown, extension au survol tant que le bouton est enfoncé.
  const drag = useRef<{ anchor: number; moved: boolean } | null>(null);
  useEffect(() => {
    const up = () => (drag.current = null);
    window.addEventListener("mouseup", up);
    return () => window.removeEventListener("mouseup", up);
  }, []);
  const activeRef = useRef<HTMLSpanElement>(null);
  const box = useRef<HTMLDivElement>(null);

  // Les blancs gardés (pauses naturelles) ne s'affichent que dans le filtre « Blancs » : ailleurs, ils encombrent.
  const visible = (c: Cut) =>
    (filter === "all" && c.active) || (filter === "claude" && c.by === "claude") || (filter === "pause" && c.kind === "pause");

  // Suite d'éléments dans l'ordre : mots, coupes de mots, blancs. Texte coupé affiché : chaque mot coupé
  // reste un mot (barré), qu'on peut sélectionner et remettre en partie, suivi d'une petite étiquette ;
  // masqué : un marqueur compact à la place des mots.
  const items = useMemo(() => {
    const wordCut = new Map(cuts.filter((c) => c.words).map((c) => [c.words![0], c]));
    const pauses = cuts.filter((c) => c.kind === "pause").sort((a, b) => a.baseStart - b.baseStart);
    const out: ({ type: "word"; i: number; cut?: Cut } | { type: "cut"; cut: Cut; tag?: boolean })[] = [];
    let pi = 0;
    for (let i = 0; i < project.words.length; i++) {
      const w = project.words[i]!;
      while (pauses[pi] && pauses[pi]!.baseStart < w.start) out.push({ type: "cut", cut: pauses[pi++]! });
      const c = wordCut.get(i);
      if (c) {
        if (showDeleted) {
          for (let k = c.words![0]; k <= c.words![1]; k++) out.push({ type: "word", i: k, cut: c });
          out.push({ type: "cut", cut: c, tag: true });
        } else out.push({ type: "cut", cut: c });
        i = c.words![1];
        continue;
      }
      out.push({ type: "word", i });
    }
    while (pauses[pi]) out.push({ type: "cut", cut: pauses[pi++]! });
    return out;
  }, [project.words, cuts, showDeleted]);

  const activeWord = project.words.findIndex((w) => !w.cut && time >= w.start && time < w.end);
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
      <div className="mx-auto max-w-[700px] select-none text-[17px] leading-[2.1]">
        {groupSelection(items.map((it) => {
          if (it.type === "cut") {
            const c = it.cut;
            if (!visible(c)) return null;
            if (it.tag && !c.active) return null;
            const dur = c.end - c.start;
            return (
              <button
                key={`cut-${c.key}`}
                className="chip"
                data-suggested={c.suggested}
                data-inactive={!c.active}
                aria-current={selected === c.key}
                aria-label={`${kindLabel(c.kind)}, ${secs(Math.max(0, dur))}${c.suggested ? ", suggestion de Claude" : ""}${c.active ? "" : ", gardé"}`}
                title={c.reason || undefined}
                onClick={() => onSelectCut(c.key)}
              >
                {!it.tag && (
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="6" cy="6" r="3" /><circle cx="6" cy="18" r="3" /><path d="M20 4 8.12 15.88" /><path d="M14.47 14.48 20 20" /><path d="M8.12 8.12 12 12" />
                  </svg>
                )}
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
            ? `line-through ${it.cut.suggested ? "text-info" : "text-muted"} ${selected === it.cut.key ? "bg-accent-soft" : ""}`
            : "";
          const label = w.recovered && !w.text.trim() ? `≈ ${secs(w.end - w.start)}` : w.text.trim();
          return (
            <Fragment key={`t${i}`}>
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
                  drag.current = { anchor: i, moved: false };
                  onSel([i, i]);
                  seek(w.start);
                }}
                onMouseEnter={() => {
                  const d = drag.current;
                  if (!d) return;
                  d.moved = true;
                  onSel([Math.min(d.anchor, i), Math.max(d.anchor, i)]);
                }}
                data-word={i}
                className={`cursor-text rounded-[2px] ${cutCls} ${w.recovered ? "italic text-recovered underline decoration-dotted" : ""} ${
                  inSel ? "" : i === activeWord ? "bg-[rgba(233,196,106,0.45)]" : "hover:bg-hover"
                }`}
              >
                {label}
              </span>
              {w.breakAfter && <span className="px-0.5 text-faint" aria-hidden="true">|</span>}
              {!lastInSel && " "}
            </Fragment>
          );
        }), items, sel)}
      </div>
      <p className="mx-auto mt-6 max-w-[700px] text-xs text-muted">
        Glisser sur le texte pour le sélectionner, puis le retirer ou le corriger dans la colonne de droite (⌫ retire, ← → déplacent, Maj étend). Clic : aller au mot.
      </p>
    </div>
  );
}

/**
 * Regroupe les éléments rendus de la sélection dans UNE boîte (bordure et fond d'accent), comme les
 * marqueurs de coupe : on voit d'un coup d'œil ce qui est sélectionné. La boîte suit les retours à la ligne.
 */
function groupSelection(nodes: React.ReactNode[], items: ({ type: "word"; i: number } | { type: "cut" })[], sel: [number, number] | null) {
  if (!sel) return nodes;
  const out: React.ReactNode[] = [];
  let box: React.ReactNode[] = [];
  let inside = false;
  items.forEach((it, k) => {
    if (it.type === "word" && it.i === sel[0]) inside = true;
    if (inside) box.push(nodes[k]);
    else out.push(nodes[k]);
    if (it.type === "word" && it.i === sel[1] && inside) {
      inside = false;
      out.push(
        <span key="selection" className="selbox">
          {box}
        </span>,
        " ",
      );
      box = [];
    }
  });
  if (box.length) out.push(<span key="selection" className="selbox">{box}</span>);
  return out;
}
