import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { cutFamily } from "../core/editing";
import type { Project } from "../core/project";

interface Props {
  project: Project;
  time: number;
  update(fn: (p: Project) => Project): void;
  seek(t: number): void;
}

type Item = { kind: "word"; index: number; start: number } | { kind: "silence"; index: number; start: number };

/**
 * Transcription cliquable.
 * Clic : aller au mot. Maj+clic : étendre la sélection. Suppr : couper / remettre la sélection.
 * Double-clic : corriger le mot. Clic sur un blanc : le couper / le garder.
 */
export function Transcript({ project, time, update, seek }: Props) {
  const [sel, setSel] = useState<[number, number] | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const activeRef = useRef<HTMLSpanElement>(null);
  const container = useRef<HTMLDivElement>(null);

  const items = useMemo<Item[]>(() => {
    const list: Item[] = [
      ...project.words.map((w, index) => ({ kind: "word" as const, index, start: w.start })),
      ...project.silences.map((s, index) => ({ kind: "silence" as const, index, start: s.start })),
    ];
    return list.sort((a, b) => a.start - b.start);
  }, [project.words, project.silences]);

  const activeWord = project.words.findIndex((w) => time >= w.start && time < w.end);

  useEffect(() => {
    const el = activeRef.current;
    const box = container.current;
    if (!el || !box) return;
    const r = el.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    if (r.top < b.top + 40 || r.bottom > b.bottom - 40) el.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [activeWord]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || !sel) return;
      if (e.key === "Backspace" || e.key === "Delete") {
        e.preventDefault();
        const [a, b] = sel;
        update((p) => {
          const range = p.words.slice(a, b + 1);
          const cut = !range.every((w) => w.cut);
          range.forEach((w) => (w.cut = cut));
          return p;
        });
      }
      if (e.key === "Escape") setSel(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sel, update]);

  const inSel = (i: number) => sel !== null && i >= sel[0] && i <= sel[1];

  return (
    <div ref={container} className="min-h-0 flex-1 overflow-y-auto px-8 pb-8">
      <p className="mb-4 text-xs text-neutral-500">
        <span className="text-red-400/80 line-through">forme</span> / <span className="text-amber-400/80 line-through">fond</span> : coupé par Claude (raison au survol) · <span className="italic text-violet-300">violet</span> / ≈ : parole que la transcription avait sautée (faux départ, bredouillement) · Clic : aller au mot · Maj+clic : sélectionner · Suppr : couper/remettre · Double-clic : corriger · ⌥+clic : couper le
        sous-titre après ce mot (|) · Clic sur ⏸ : garder/couper le blanc · ⌘Z : annuler
      </p>
      <div className="select-none text-[17px] leading-9">
        {items.map((item) => {
          if (item.kind === "silence") {
            const s = project.silences[item.index]!;
            const len = s.end - s.start;
            return (
              <button
                key={`s${item.index}`}
                title={s.cut ? "Blanc coupé — clic pour le garder" : "Blanc gardé — clic pour le couper"}
                onClick={() =>
                  update((p) => {
                    p.silences[item.index]!.cut = !p.silences[item.index]!.cut;
                    return p;
                  })
                }
                className={`mx-1 rounded px-1.5 align-middle text-xs ${
                  s.cut ? "bg-neutral-800 text-neutral-500 line-through" : "bg-sky-900 text-sky-200"
                }`}
              >
                ⏸ {len.toFixed(1)}s
              </button>
            );
          }
          const i = item.index;
          const w = project.words[i]!;
          if (editing === i) {
            return (
              <input
                key={`w${i}`}
                autoFocus
                defaultValue={w.text.trim()}
                className="mx-0.5 w-32 rounded bg-neutral-700 px-1"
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
          return (
            <Fragment key={`w${i}`}>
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
                title={w.cut && w.cutType ? `Coupé par Claude — ${w.cutType}${w.cutReason ? ` : ${w.cutReason}` : ""}` : undefined}
                className={`cursor-pointer rounded px-[1px] ${
                  w.cut ? (cutFamily(w.cutType) === "fond" ? "text-amber-400/70 line-through" : "text-red-400/60 line-through") : ""
                } ${inSel(i) ? "bg-sky-700/60" : ""} ${i === activeWord ? "bg-yellow-300 text-black" : "hover:bg-neutral-800"}`}
              >
                {w.recovered && !w.text.trim() ? (
                  <span className="rounded bg-violet-900/60 px-1.5 text-xs text-violet-200">≈ {(w.end - w.start).toFixed(1)}s</span>
                ) : w.recovered ? (
                  <span className="italic text-violet-300 underline decoration-dotted">{w.text.trim()}</span>
                ) : (
                  w.text.trim()
                )}
              </span>
              {w.breakAfter && !w.cut && <span className="mx-0.5 text-neutral-600">|</span>}{" "}
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}
