import { useEffect, useRef, useState } from "react";
import { autoBounds, closeSilence, cutSilence, frontierNeighbour, keptBounds, moveFrontier } from "../core/bounds";
import type { Cut } from "../core/cutlist";
import type { Project } from "../core/project";
import { secs } from "./Document";

const api = window.rushcut;
const BARS = 200;

/** Ce qu'édite la bande : des mots sélectionnés, ou un passage retiré (blanc, mots retirés). */
export type BandTarget = { sel: [number, number] | null; cut: Cut | null };

interface Cursor {
  word: number;
  edge: "start" | "end";
}

interface Props {
  project: Project;
  target: BandTarget;
  update(fn: (p: Project) => Project): void;
  onListen(): void;
  loop: boolean;
  onToggleLoop(): void;
  rate: number;
  onRate(r: number): void;
  /** Position de lecture (temps source) : la tête de lecture suit l'écoute. */
  time: number;
  /** Clic sur la forme d'onde : la lecture se place là (et continue si elle jouait). */
  onSeek(t: number): void;
}

const Kbd = ({ children }: { children: React.ReactNode }) => (
  <kbd className="rounded-[4px] border border-line bg-bg px-1 font-[inherit] text-[11px] leading-4 font-medium text-muted">{children}</kbd>
);

const Icon = ({ d, size = 15 }: { d: string[]; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d.map((x) => (
      <path key={x} d={x} />
    ))}
  </svg>
);
const UNDO = ["M3 12a9 9 0 1 0 3-6.7L3 8", "M3 3v5h5"];
const LOOP = ["m17 2 4 4-4 4", "M3 11v-1a4 4 0 0 1 4-4h14", "m7 22-4-4 4-4", "M21 13v1a4 4 0 0 1-4 4H3"];

const UNFOLD = ["M16 12h6", "M8 12H2", "M12 2v2", "M12 8v2", "M12 14v2", "M12 20v2", "m19 15 3-3-3-3", "m5 9-3 3 3 3"];
const FOLD = ["M2 12h6", "M22 12h-6", "M12 2v2", "M12 8v2", "M12 14v2", "M12 20v2", "m19 9-3 3 3 3", "m5 15 3-3-3-3"];
const fmtMs = (v: number) => (v === 0 ? "±0 ms" : `${v > 0 ? "+" : "−"}${Math.abs(Math.round(v))} ms`);

/**
 * La bande du bas : l'audio de la sélection. L'écoute, la boucle (⌘L) et la vitesse (L), puis la forme
 * d'onde où chaque mot est un bloc entre deux frontières. Tout ce qui est hors d'un bloc est retiré ; on déplace une frontière à la
 * souris, ou avec ← → au clavier (Maj : une image).
 */
export function Cadrage(props: Props) {
  const { project, target, update, loop, onToggleLoop, rate, onRate } = props;
  const words = project.words;
  const n = words.length;
  const bounds = keptBounds(project);
  const auto = autoBounds(project);
  const { sel, cut } = target;

  // Frontières éditables : celles des mots gardés de la sélection, ou celles qui bordent le passage retiré.
  const cursors: Cursor[] = [];
  const keptSel = sel ? Array.from({ length: sel[1] - sel[0] + 1 }, (_, k) => sel[0] + k).filter((i) => !words[i]!.cut) : [];
  if (keptSel.length) {
    for (const i of keptSel) cursors.push({ word: i, edge: "start" }, { word: i, edge: "end" });
    // Un silence coupé au bord de la sélection a deux poignées : on montre aussi celle du mot voisin.
    const first = keptSel[0]!;
    const last = keptSel[keptSel.length - 1]!;
    const before = frontierNeighbour(project, first, "start", bounds);
    const after = frontierNeighbour(project, last, "end", bounds);
    if (before.j >= 0 && !before.shared && before.j === first - 1) cursors.unshift({ word: before.j, edge: "end" });
    if (after.j >= 0 && !after.shared && after.j === last + 1) cursors.push({ word: after.j, edge: "start" });
  } else if (cut) {
    if (cut.left >= 0) cursors.push({ word: cut.left, edge: "end" });
    if (cut.right < n) cursors.push({ word: cut.right, edge: "start" });
  }

  const [active, setActive] = useState(0);
  const activeKey = cursors.map((c) => `${c.word}${c.edge}`).join(",");
  useEffect(() => {
    setActive(0);
  }, [activeKey]);

  const at = (c: Cursor) => (c.edge === "start" ? bounds[c.word]!.start : bounds[c.word]!.end);
  const offset = (c: Cursor) => (c.edge === "start" ? words[c.word]!.startOffset : words[c.word]!.endOffset);
  const setOffset = (c: Cursor, ms: number) =>
    update((p) => {
      const b = autoBounds(p)[c.word]!;
      moveFrontier(p, c.word, c.edge, (c.edge === "start" ? b.start : b.end) + ms / 1000);
      return p;
    });
  const reset = () =>
    update((p) => {
      for (const c of cursors) {
        if (c.edge === "start") p.words[c.word]!.startOffset = 0;
        else p.words[c.word]!.endOffset = 0;
      }
      return p;
    });

  // Fenêtre affichée : la zone éditée et un peu de contexte.
  let regionStart = cursors.length ? Math.min(...cursors.map(at)) : (cut?.start ?? 0);
  let regionEnd = cursors.length ? Math.max(...cursors.map(at)) : (cut?.end ?? 0);
  if (cut && !keptSel.length) {
    regionStart = Math.min(regionStart, cut.start);
    regionEnd = Math.max(regionEnd, cut.end);
  }
  const pad = Math.max(0.6, (3 - (regionEnd - regionStart)) / 2);
  const from = Math.max(0, regionStart - pad);
  const to = Math.min(project.duration, regionEnd + pad);
  const span = Math.max(0.1, to - from);
  const pct = (t: number) => `${(((Math.min(to, Math.max(from, t)) - from) / span) * 100).toFixed(3)}%`;
  const wpct = (a: number, b: number) => `${((Math.max(0, Math.min(to, b) - Math.max(from, a)) / span) * 100).toFixed(3)}%`;

  const [peaks, setPeaks] = useState<number[]>([]);
  useEffect(() => {
    let alive = true;
    api.waveform(project.source, from, to, BARS).then((p) => alive && setPeaks(p));
    return () => {
      alive = false;
    };
  }, [project.source, from.toFixed(2), to.toFixed(2)]);

  const visible = words.map((w, i) => ({ w, i })).filter(({ w, i }) => (w.cut ? w.end : bounds[i]!.end) > from && (w.cut ? w.start : bounds[i]!.start) < to);
  const kept = visible.filter(({ w }) => !w.cut);
  const inKept = (t: number) => kept.some(({ i }) => t >= bounds[i]!.start && t <= bounds[i]!.end);
  const inSel = (i: number) => (sel ? i >= sel[0] && i <= sel[1] : cut?.words ? i >= cut.words[0] && i <= cut.words[1] : false);
  const gaps = kept.slice(0, -1).map(({ i }, k) => ({ a: bounds[i]!.end, b: bounds[kept[k + 1]!.i]!.start })).filter((g) => g.b - g.a > 0.005);

  // Glisser une frontière.
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ c: Cursor; x0: number; v0: number } | null>(null);
  const onDown = (k: number) => (e: React.PointerEvent) => {
    setActive(k);
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { c: cursors[k]!, x0: e.clientX, v0: offset(cursors[k]!) };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    const el = box.current;
    if (!d || !el) return;
    const msPerPx = (span * 1000) / el.getBoundingClientRect().width;
    setOffset(d.c, Math.round((d.v0 + (e.clientX - d.x0) * msPerPx) / 5) * 5);
  };
  const onUp = () => (drag.current = null);
  const step = (c: Cursor, dir: 1 | -1, e: { shiftKey: boolean }) => setOffset(c, offset(c) + dir * (e.shiftKey ? 33 : 10));

  const loopFrom = cursors.length ? Math.min(...cursors.map(at)) : from;
  const loopTo = cursors.length ? Math.max(...cursors.map(at)) : to;

  return (
    <section aria-label="Audio" className="flex shrink-0 flex-col gap-2.5 border-t border-line bg-sunken px-4 pt-3 pb-4">
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn h-[30px]" onClick={props.onListen} title="Lecture / pause">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <polygon points="6 4 20 12 6 20 6 4" />
          </svg>
          Écouter <Kbd>Espace</Kbd>
        </button>
        <button className={`btn h-[30px] ${loop ? "border-accent bg-accent-soft" : ""}`} aria-pressed={loop} onClick={onToggleLoop}>
          <Icon d={LOOP} />
          Boucle <Kbd>⌘L</Kbd>
        </button>
        <span className="btn h-[30px] gap-0.5 py-0 pr-2 pl-[3px]" role="group" aria-label="Vitesse">
          {[1, 2].map((r) => (
            <button
              key={r}
              className={`h-[22px] w-[34px] rounded-[4px] text-xs font-semibold ${rate === r ? "bg-accent-soft text-ink shadow-[inset_0_0_0_1px_var(--accent)]" : "text-muted"}`}
              aria-pressed={rate === r}
              onClick={() => onRate(r)}
            >
              ×{r}
            </button>
          ))}
          <span className="ml-1.5">
            <Kbd>L</Kbd>
          </span>
        </span>
        {cursors.length > 0 && (
          <button className="btn btn-icon ml-auto h-[30px] w-[30px] border border-line bg-raised" onClick={reset} aria-label="Réinitialiser le cadrage" title="Réinitialiser le cadrage">
            <Icon d={UNDO} />
          </button>
        )}
      </div>

      <div
        ref={box}
        className="relative h-[170px] cursor-text overflow-hidden rounded-md border border-line bg-bg"
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('[role="slider"]')) return;
          const r = e.currentTarget.getBoundingClientRect();
          props.onSeek(from + ((e.clientX - r.left) / r.width) * span);
        }}
      >
        {kept.map(({ i }) => (
          <div
            key={`b${i}`}
            className={`absolute top-11 bottom-7 border-x border-line ${inSel(i) ? "bg-accent-soft" : "bg-hover"}`}
            style={{ left: pct(bounds[i]!.start), width: wpct(bounds[i]!.start, bounds[i]!.end) }}
          />
        ))}
        {gaps.map((g, k) => (
          <div
            key={`g${k}`}
            className="absolute top-11 bottom-7 flex items-end justify-center overflow-hidden pb-0.5 text-[10px] font-semibold tabular-nums whitespace-nowrap text-muted"
            style={{ left: pct(g.a), width: wpct(g.a, g.b), background: "repeating-linear-gradient(135deg, var(--hover) 0 4px, transparent 4px 8px)" }}
            title={`Retiré : ${secs(g.b - g.a)}`}
          >
            {g.b - g.a >= 0.12 ? `−${secs(g.b - g.a)}` : ""}
          </div>
        ))}
        {loop && cursors.length > 0 && (
          <div className="absolute top-[34px] h-1.5 rounded-t-[4px] border-2 border-b-0 border-accent" style={{ left: pct(loopFrom), width: wpct(loopFrom, loopTo) }} />
        )}
        <div className="pointer-events-none absolute inset-x-0.5 top-11 bottom-7 flex items-center gap-px">
          {(peaks.length ? peaks : Array.from({ length: BARS }, () => 0.04)).map((v, k) => {
            const t = from + ((k + 0.5) / BARS) * span;
            const used = inKept(t);
            return <div key={k} className="flex-1 rounded-[1px]" style={{ height: `${Math.max(3, v * 100)}%`, background: used ? "var(--wave)" : "var(--wave-cut)", opacity: used ? 1 : 0.35 }} />;
          })}
        </div>
        {cursors.map((c, k) => {
          const on = k === active;
          const delta = offset(c);
          return (
            <div
              key={`${c.word}${c.edge}`}
              role="slider"
              tabIndex={0}
              aria-label={`${c.edge === "start" ? "Début" : "Fin"} de « ${words[c.word]!.text.trim()} »`}
              aria-valuetext={fmtMs(delta)}
              title={`${c.edge === "start" ? "Début" : "Fin"} de « ${words[c.word]!.text.trim()} » · ${fmtMs(delta)}`}
              onPointerDown={onDown(k)}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onFocus={() => setActive(k)}
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft") (e.preventDefault(), e.stopPropagation(), step(c, -1, e));
                if (e.key === "ArrowRight") (e.preventDefault(), e.stopPropagation(), step(c, 1, e));
              }}
              className="absolute top-10 bottom-6 z-10 flex w-3.5 -translate-x-1/2 cursor-ew-resize justify-center outline-none"
              style={{ left: pct(at(c)) }}
            >
              <div className={`h-full w-[2px] bg-info ${on ? "" : "opacity-55"}`} />
              <div className={`absolute -top-1 h-2 w-2 rounded-[2px] bg-info ${on ? "" : "opacity-55"}`} />
            </div>
          );
        })}
        {(() => {
          const c = cursors[Math.min(active, cursors.length - 1)];
          if (!c) return null;
          const nb = frontierNeighbour(project, c.word, c.edge, bounds);
          if (nb.j < 0) return null;
          const canClose = !nb.shared && Math.abs(nb.j - c.word) === 1;
          if (!nb.shared && !canClose) return null;
          return (
            <button
              className="absolute top-[112px] z-20 flex h-6 w-7 -translate-x-1/2 items-center justify-center rounded-md border border-dashed border-faint bg-bg text-muted hover:border-accent hover:text-accent"
              style={{ left: pct(at(c)) }}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => update((p) => ((nb.shared ? cutSilence(p, c.word, c.edge) : closeSilence(p, c.word, c.edge)), p))}
              aria-label={nb.shared ? "Couper un silence ici" : "Refermer le silence"}
              title={nb.shared ? "Couper un silence ici" : "Refermer le silence"}
            >
              <Icon d={nb.shared ? UNFOLD : FOLD} size={14} />
            </button>
          );
        })()}
        {props.time >= from && props.time <= to && (
          <div className="pointer-events-none absolute top-0 bottom-0 z-[15] w-[2px] -translate-x-1/2 bg-ink" style={{ left: pct(props.time) }} />
        )}
        <div className="pointer-events-none absolute inset-x-0 bottom-1 h-[18px] text-xs">
          {visible.map(({ w, i }) => {
            const a = w.cut ? w.start : bounds[i]!.start;
            const b = w.cut ? w.end : bounds[i]!.end;
            return (
              <span
                key={`l${i}`}
                className={`absolute truncate text-center ${w.cut ? "text-faint line-through" : inSel(i) ? "font-semibold text-ink" : "text-muted"}`}
                style={{ left: pct(a), width: wpct(a, b) }}
              >
                {w.text.trim() || "≈"}
              </span>
            );
          })}
        </div>
      </div>
      {void auto}
    </section>
  );
}
