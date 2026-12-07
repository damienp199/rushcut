import { useEffect, useRef, useState } from "react";
import type { Cut } from "../core/cutlist";
import type { ShownNote } from "./EditorNotes";
import { clampView, MIN_SPAN, type View } from "../core/view";

const api = window.rushcut;
const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

/** Largeur en pixels d'un élément, suivie au redimensionnement. */
export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

interface Props {
  source: string;
  duration: number;
  cuts: Cut[];
  time: number;
  selected: string | null;
  onSelect(key: string): void;
  view: View;
  onView(v: View): void;
  /** Mots sélectionnés (temps source), en fond d'accent comme sur la forme d'onde. */
  selection: { start: number; end: number } | null;
  /** Notes de revue : une épingle numérotée à leur instant ; un clic ouvre la note. */
  notes: ShownNote[];
  currentNote: string | null;
  onOpenNote(n: ShownNote): void;
}

/**
 * Toute la vidéo brute : forme d'onde, passages retirés (cliquables), la sélection en fond d'accent et, encadrée, la portion montrée
 * par le cadrage. On glisse le cadre pour défiler, ses bords pour zoomer ; un clic ailleurs y centre le cadre.
 */
export function MiniCarte({ source, duration, cuts, time, selected, onSelect, view, onView, selection, notes, currentNote, onOpenNote }: Props) {
  const [box, width] = useWidth<HTMLDivElement>();
  const bars = Math.max(1, Math.floor(width / 2));
  const [peaks, setPeaks] = useState<number[]>([]);
  useEffect(() => {
    let alive = true;
    if (width) api.waveform(source, 0, duration, bars).then((p) => alive && setPeaks(p));
    return () => {
      alive = false;
    };
  }, [source, duration, bars]);

  const pct = (t: number) => `${((t / duration) * 100).toFixed(3)}%`;
  const drag = useRef<{ part: "l" | "r" | "body"; grab: number } | null>(null);
  const at = (x: number) => {
    const r = box.current!.getBoundingClientRect();
    return Math.min(duration, Math.max(0, ((x - r.left) / r.width) * duration));
  };
  const onDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("[data-cut]")) return;
    const part = (e.target as HTMLElement).closest<HTMLElement>("[data-part]")?.dataset.part as "l" | "r" | "body" | undefined;
    const t = at(e.clientX);
    e.currentTarget.setPointerCapture(e.pointerId);
    if (part) drag.current = { part, grab: t - view.from };
    else {
      const span = view.to - view.from;
      onView(clampView({ from: t - span / 2, to: t + span / 2 }, duration));
      drag.current = { part: "body", grab: span / 2 };
    }
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const t = at(e.clientX);
    const span = view.to - view.from;
    if (d.part === "body") onView(clampView({ from: t - d.grab, to: t - d.grab + span }, duration));
    if (d.part === "l") onView(clampView({ from: Math.min(t, view.to - MIN_SPAN), to: view.to }, duration));
    if (d.part === "r") onView(clampView({ from: view.from, to: Math.max(t, view.from + MIN_SPAN) }, duration));
  };

  return (
    <div
      ref={box}
      aria-label="Mini-carte"
      className="relative h-9 shrink-0 cursor-pointer overflow-hidden rounded-[4px] border border-line bg-bg select-none"
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={() => (drag.current = null)}
    >
      <div className="pointer-events-none absolute inset-x-0 inset-y-1 flex items-center">
        {(peaks.length ? peaks : []).map((v, k) => (
          <div key={k} className="flex-1" style={{ height: `${Math.max(4, v * 100)}%`, background: "var(--wave)" }} />
        ))}
      </div>
      <div
        data-part="body"
        className="absolute top-0 bottom-0 cursor-grab bg-hover active:cursor-grabbing"
        style={{ left: pct(view.from), width: pct(view.to - view.from) }}
      />
      {cuts
        .filter((c) => c.active)
        .map((c) => (
          <button
            key={c.key}
            data-cut
            aria-label={`Passage retiré à ${fmt(c.start)}`}
            onClick={() => onSelect(c.key)}
            className={`absolute top-0 bottom-0 min-w-[2px] cursor-pointer border-0 bg-bg/75 p-0 ${c.key === selected ? "shadow-[inset_0_0_0_2px_var(--accent)]" : ""}`}
            style={{ left: pct(c.start), width: pct(Math.max(0, c.end - c.start)) }}
          />
        ))}
      {selection && (
        <div
          className="pointer-events-none absolute top-0 bottom-0 z-[4] min-w-[2px] bg-accent-soft"
          style={{ left: pct(selection.start), width: pct(Math.max(0, selection.end - selection.start)) }}
        />
      )}
      {/* Le cadre par-dessus les passages retirés : il reste entier. */}
      <div className="pointer-events-none absolute top-0 bottom-0 z-[5] rounded-[3px] border-2 border-muted" style={{ left: pct(view.from), width: pct(view.to - view.from) }} />
      <div data-part="l" className="absolute top-0 bottom-0 z-10 w-2 -translate-x-1/2 cursor-ew-resize" style={{ left: pct(view.from) }} />
      <div data-part="r" className="absolute top-0 bottom-0 z-10 w-2 -translate-x-1/2 cursor-ew-resize" style={{ left: pct(view.to) }} />
      <div className="pointer-events-none absolute top-0 bottom-0 z-10 w-[2px] bg-ink" style={{ left: pct(time) }} />
      {notes.map((x) => (
        <button
          key={x.id}
          data-cut
          className={`absolute top-1/2 z-20 flex h-4 min-w-4 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full px-1 text-[10px] leading-none font-semibold ${x.done ? "bg-faint text-bg" : "bg-accent text-on-accent"} ${currentNote === x.id ? "ring-2 ring-accent/40" : ""}`}
          style={{ left: pct(x.at) }}
          aria-label={`Note ${x.n}`}
          title={x.text || undefined}
          onClick={() => onOpenNote(x)}
        >
          {x.n}
        </button>
      ))}
    </div>
  );
}
