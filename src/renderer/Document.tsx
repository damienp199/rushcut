import { Fragment, useEffect, useMemo, useRef, useState } from "react";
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
  update(fn: (p: Project) => Project): void;
  seek(t: number): void;
}

const KIND_LABEL: Record<string, string> = {
  pause: "blanc",
  "faux-départ": "faux départ",
  "prise ratée": "prise ratée",
  manuel: "manuelle",
};
export const kindLabel = (k: string) => KIND_LABEL[k] ?? k;
export const secs = (v: number) => `${v.toFixed(v < 10 ? 2 : 1).replace(".", ",")} s`;

/**
 * Le document : la transcription, où chaque coupe est un marqueur compact (« ✂ tic · 0,35 s ») qu'on
 * sélectionne pour la régler. Le texte coupé reste consultable (interrupteur « Afficher le texte coupé »).
 * Mots : clic = aller au mot ; Maj+clic = sélectionner ; Suppr = couper ; double-clic = corriger ;
 * ⌥+clic = fin de sous-titre.
 */
export function Document({ project, cuts, time, selected, filter, showDeleted, onSelectCut, update, seek }: Props) {
  const [sel, setSel] = useState<[number, number] | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || !sel) return;
      if (e.key === "Backspace" || e.key === "Delete") {
        e.preventDefault();
        const [a, b] = sel;
        update((p) => {
          const range = p.words.slice(a, b + 1);
          const cut = !range.every((w) => w.cut);
          range.forEach((w) => {
            w.cut = cut;
            delete w.cutType;
            delete w.cutReason;
          });
          return p;
        });
        setSel(null);
      }
      if (e.key === "Escape") setSel(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sel, update]);

  return (
    <div ref={box} className="min-h-0 flex-1 overflow-y-auto px-8 py-6">
      <div className="mx-auto max-w-[700px] select-text text-[17px] leading-[2.1]">
        {items.map((it) => {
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
          if (editing === i) {
            return (
              <input
                key={`t${i}`}
                autoFocus
                defaultValue={w.text.trim()}
                className="field mx-0.5 w-32"
                onBlur={() => setEditing(null)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setEditing(null);
                  if (e.key === "Enter") {
                    const text = " " + e.currentTarget.value.trim();
                    update((p) => {
                      p.words[i]!.text = text;
                      return p;
                    });
                    setEditing(null);
                  }
                }}
              />
            );
          }
          const inSel = sel !== null && i >= sel[0] && i <= sel[1];
          // Mot coupé affiché : barré, bleu-vert si c'est une suggestion de Claude, fond léger si sa coupe est sélectionnée.
          const cutCls = it.cut
            ? `line-through ${it.cut.suggested ? "text-info" : "text-muted"} ${selected === it.cut.key ? "bg-accent-soft" : ""}`
            : "";
          const label = w.recovered && !w.text.trim() ? `≈ ${secs(w.end - w.start)}` : w.text.trim();
          return (
            <Fragment key={`t${i}`}>
              <span
                ref={i === activeWord ? activeRef : undefined}
                onClick={(e) => {
                  if (e.altKey)
                    update((p) => {
                      p.words[i]!.breakAfter = !p.words[i]!.breakAfter;
                      return p;
                    });
                  else if (e.shiftKey && sel) setSel([Math.min(sel[0], i), Math.max(sel[1], i)]);
                  else {
                    setSel([i, i]);
                    seek(w.start);
                  }
                }}
                onDoubleClick={() => setEditing(i)}
                className={`cursor-pointer rounded-[2px] ${cutCls} ${w.recovered ? "italic text-recovered underline decoration-dotted" : ""} ${
                  inSel ? "bg-accent-soft" : ""
                } ${i === activeWord ? "bg-[rgba(233,196,106,0.45)]" : "hover:bg-hover"}`}
              >
                {label}
              </span>
              {w.breakAfter && <span className="mx-0.5 text-faint" aria-hidden="true">|</span>}{" "}
            </Fragment>
          );
        })}
      </div>
      <p className="mx-auto mt-6 max-w-[700px] text-xs text-muted">
        Clic : aller au mot · Maj+clic : sélectionner · Suppr : couper ou remettre · Double-clic : corriger · ⌥+clic : fin de sous-titre
      </p>
    </div>
  );
}
