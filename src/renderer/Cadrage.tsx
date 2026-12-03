import { useEffect, useRef, useState } from "react";
import { cursorRange, keptBounds } from "../core/bounds";
import type { Cut } from "../core/cutlist";
import type { Project } from "../core/project";
import { secs } from "./Document";

const api = window.rushcut;

/** Ce qu'édite la bande : des mots sélectionnés, ou un passage retiré (blanc, mots retirés). */
export type BandTarget = { sel: [number, number] | null; cut: Cut | null };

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

const fmtMs = (v: number) => (v === 0 ? "±0 ms" : `${v > 0 ? "+" : "−"}${Math.abs(Math.round(v))} ms`);

/** En dessous, l'air entre deux mots n'est pas montré comme un blanc (s). */
const MIN_BLANK = 0.06;

/** Un élément de la vidéo telle qu'elle se joue : la voix d'un mot, ou un blanc entre deux mots gardés. */
type Brick =
  | { kind: "word"; i: number; from: number; to: number; out: number }
  | { kind: "blank"; i: number; k: number; dur: number; out: number; parts: [[number, number], [number, number]] };

/** Raccord entre deux mots gardés voisins dans le montage (sans blanc entre eux). */
interface Join {
  i: number;
  k: number;
  out: number;
}

/**
 * La bande du bas : l'audio de la sélection, tel qu'il se joue. Des briques bout à bout : la voix de chaque mot
 * gardé, et les blancs entre eux. Chaque frontière a la même poignée : un raccord (entre deux mots) se décale
 * des deux côtés à la fois, un bord de blanc déplace la fin du mot d'avant ou le début du mot d'après
 * (− / +, ou glisser). Un blanc se supprime ; on ne l'allonge pas.
 */
export function Cadrage(props: Props) {
  const { project, target, update, loop, onToggleLoop, rate, onRate } = props;
  const words = project.words;
  const n = words.length;
  const bounds = keptBounds(project);
  const { sel, cut } = target;

  // Mots gardés affichés : la sélection (ou le passage retiré) et quelques mots de contexte.
  const kept: number[] = [];
  for (let i = 0; i < n; i++) if (!words[i]!.cut) kept.push(i);
  const anchorA = sel ? sel[0] : cut ? Math.max(0, cut.left) : 0;
  const anchorB = sel ? sel[1] : cut ? Math.min(n - 1, cut.right) : 0;
  let first = kept.findIndex((i) => i >= anchorA);
  let last = kept.length - 1 - [...kept].reverse().findIndex((i) => i <= anchorB);
  if (first < 0) first = kept.length - 1;
  if (last < first) last = first;
  const CONTEXT = 5;
  const shown = kept.slice(Math.max(0, first - CONTEXT), Math.min(kept.length, last + CONTEXT + 1));

  // Briques et raccords, en temps de montage (relatif au début de la portion affichée).
  const bricks: Brick[] = [];
  const joins: Join[] = [];
  let out = 0;
  shown.forEach((i, idx) => {
    const w = words[i]!;
    const b = bounds[i]!;
    const prev = shown[idx - 1];
    if (prev !== undefined) {
      const pb = bounds[prev]!;
      const pw = words[prev]!;
      const airAfter: [number, number] = [pw.end, Math.max(pw.end, pb.end)];
      const airBefore: [number, number] = [Math.min(w.start, b.start), w.start];
      const dur = airAfter[1] - airAfter[0] + (airBefore[1] - airBefore[0]);
      if (dur >= MIN_BLANK) {
        bricks.push({ kind: "blank", i: prev, k: i, dur, out, parts: [airAfter, airBefore] });
        out += dur;
      } else joins.push({ i: prev, k: i, out });
    }
    const from = Math.max(b.start, Math.min(w.start, b.end));
    const to = Math.max(from, Math.min(b.end, w.end));
    bricks.push({ kind: "word", i, from, to, out });
    out += to - from;
  });
  const total = Math.max(0.1, out);
  const pct = (t: number) => `${((t / total) * 100).toFixed(3)}%`;

  // Sélection dans la bande : un raccord ou un blanc. Par défaut, celui qui suit la sélection de texte.
  const pairKey = (i: number, k: number) => `${i}-${k}`;
  const defaultPair = (() => {
    if (cut && cut.left >= 0 && cut.right < n) return pairKey(cut.left, cut.right);
    const after = shown.find((i) => i > anchorB);
    const before = [...shown].reverse().find((i) => i <= anchorB);
    return before !== undefined && after !== undefined ? pairKey(before, after) : null;
  })();
  const [picked, setPicked] = useState<string | null>(defaultPair);
  useEffect(() => setPicked(defaultPair), [defaultPair]);

  const roll = (j: Join, ms: number) =>
    update((p) => {
      const r = cursorRange(p, j.i, "end");
      const r2 = cursorRange(p, j.k, "start");
      const kb = keptBounds(p);
      const d = Math.max(r.lo - kb[j.i]!.end, r2.lo - kb[j.k]!.start, Math.min(r.hi - kb[j.i]!.end, r2.hi - kb[j.k]!.start, ms / 1000));
      p.words[j.i]!.endOffset += Math.round(d * 1000);
      p.words[j.k]!.startOffset += Math.round(d * 1000);
      return p;
    });
  // Bord d'un blanc : l'allonger (ms > 0) ou le raccourcir de ce côté ; au-delà de zéro, on entre dans le mot.
  const grow = (b: Extract<Brick, { kind: "blank" }>, side: "left" | "right", ms: number) =>
    update((p) => {
      delete p.words[b.i]!.hold;
      const kb = keptBounds(p);
      if (side === "left") {
        const r = cursorRange(p, b.i, "end");
        const t = Math.min(r.hi, Math.max(r.lo, kb[b.i]!.end + ms / 1000));
        p.words[b.i]!.endOffset += Math.round((t - kb[b.i]!.end) * 1000);
      } else {
        const r = cursorRange(p, b.k, "start");
        const t = Math.min(r.hi, Math.max(r.lo, kb[b.k]!.start - ms / 1000));
        p.words[b.k]!.startOffset += Math.round((t - kb[b.k]!.start) * 1000);
      }
      return p;
    });

  // Bord d'un blanc : une frontière, déplacée comme un raccord (+ = plus tard).
  const moveEdge = (b: Extract<Brick, { kind: "blank" }>, side: "left" | "right", ms: number) => grow(b, side, side === "left" ? ms : -ms);

  // Glisser une poignée : raccord (les deux côtés ensemble) ou bord de blanc (allonge vers où l'on tire).
  const lane = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; applied: number; apply(ms: number): void } | null>(null);
  const startDrag = (key: string, apply: (ms: number) => void) => (e: React.PointerEvent) => {
    setPicked(key);
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, applied: 0, apply };
  };
  const onDrag = (e: React.PointerEvent) => {
    const d = drag.current;
    const el = lane.current;
    if (!d || !el) return;
    const ms = Math.round((((e.clientX - d.x) / el.getBoundingClientRect().width) * total * 1000) / 5) * 5;
    if (ms === d.applied) return;
    d.apply(ms - d.applied);
    d.applied = ms;
  };
  const endDrag = () => (drag.current = null);

  // Forme d'onde de la portion source qui couvre les briques.
  const srcFrom = Math.min(...bricks.map((b) => (b.kind === "word" ? b.from : b.parts[0][0])));
  const srcTo = Math.max(...bricks.map((b) => (b.kind === "word" ? b.to : b.parts[1][1])));
  const N = Math.min(3000, Math.max(200, Math.round((srcTo - srcFrom) / 0.01)));
  const [peaks, setPeaks] = useState<number[]>([]);
  useEffect(() => {
    let alive = true;
    api.waveform(project.source, srcFrom, srcTo, N).then((p) => alive && setPeaks(p));
    return () => {
      alive = false;
    };
  }, [project.source, srcFrom.toFixed(2), srcTo.toFixed(2), N]);
  const peakAt = (t: number) => peaks[Math.min(peaks.length - 1, Math.max(0, Math.floor(((t - srcFrom) / Math.max(0.01, srcTo - srcFrom)) * peaks.length)))] ?? 0.04;
  const barsFor = (from: number, to: number) => {
    const count = Math.max(1, Math.round(((to - from) / total) * 160));
    return Array.from({ length: count }, (_, k) => peakAt(from + ((k + 0.5) / count) * (to - from)));
  };

  // Tête de lecture : la position source, placée dans la brique qui la contient.
  const playhead = (() => {
    const t = props.time;
    for (const b of bricks) {
      if (b.kind === "word" && t >= b.from && t <= b.to) return b.out + (t - b.from);
      if (b.kind === "blank") {
        const [a, c] = b.parts;
        if (t >= a[0] && t <= a[1]) return b.out + (t - a[0]);
        if (t >= c[0] && t <= c[1]) return b.out + (a[1] - a[0]) + (t - c[0]);
      }
    }
    return null;
  })();

  const inSel = (i: number) => (sel ? i >= sel[0] && i <= sel[1] : false);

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
        <span className="ml-auto text-muted tabular-nums">{secs(total)}</span>
      </div>

      <div className="relative h-[200px] rounded-md border border-line bg-bg px-3">
        <div ref={lane} className="relative h-full">
          {bricks.map((b) =>
            b.kind === "word" ? (
              <div key={`w${b.i}`} className="absolute top-10 h-[110px]" style={{ left: pct(b.out), width: pct(b.to - b.from) }}>
                <div className={`flex h-full items-center gap-px px-px ${inSel(b.i) ? "bg-accent-soft" : "bg-hover"}`}>
                  {barsFor(b.from, b.to).map((v, k) => (
                    <div key={k} className="min-w-px flex-1 rounded-[1px]" style={{ height: `${Math.max(3, v * 100)}%`, background: "var(--wave)" }} />
                  ))}
                </div>
                <div className={`absolute top-[116px] w-full truncate text-center text-xs ${inSel(b.i) ? "font-semibold text-ink" : "text-muted"}`}>{words[b.i]!.text.trim() || "≈"}</div>
              </div>
            ) : (
              <div
                key={`b${b.i}`}
                className="absolute top-10 flex h-[110px] items-center justify-center overflow-hidden border-y border-dashed border-faint"
                style={{ left: pct(b.out), width: pct(b.dur) }}
                title={`Blanc · ${secs(b.dur)}`}
              >
                <span className="absolute inset-x-0.5 top-1/2 h-0.5 bg-line" />
                {b.dur / total >= 0.05 && <span className="relative px-0.5 text-[10px] whitespace-nowrap tabular-nums text-faint">{secs(b.dur)}</span>}
              </div>
            ),
          )}
          {joins.map((j) => (
            <button
              key={`j${j.i}`}
              className="group absolute top-8 z-[2] h-[126px] w-3.5 -translate-x-1/2 cursor-ew-resize"
              style={{ left: pct(j.out) }}
              onPointerDown={startDrag(pairKey(j.i, j.k), (ms) => roll(j, ms))}
              onPointerMove={onDrag}
              onPointerUp={endDrag}
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                  e.preventDefault();
                  e.stopPropagation();
                  roll(j, (e.key === "ArrowRight" ? 1 : -1) * (e.shiftKey ? 33 : 10));
                }
              }}
              aria-label={`Raccord entre « ${words[j.i]!.text.trim()} » et « ${words[j.k]!.text.trim()} »`}
              title={`Raccord · ${fmtMs(words[j.i]!.endOffset)}`}
            >
              <span className={`absolute inset-y-0 left-1/2 w-[2px] -translate-x-1/2 bg-info ${picked === pairKey(j.i, j.k) ? "" : "opacity-35 group-hover:opacity-70"}`} />
            </button>
          ))}
          {bricks.map((b) =>
            b.kind !== "blank"
              ? null
              : (["left", "right"] as const).map((side) => {
                  const key = `${pairKey(b.i, b.k)}${side === "left" ? "<" : ">"}`;
                  const on = picked === key;
                  return (
                    <button
                      key={key}
                      className="group absolute top-8 z-[3] h-[126px] w-3.5 -translate-x-1/2 cursor-ew-resize"
                      style={{ left: pct(side === "left" ? b.out : b.out + b.dur) }}
                      onPointerDown={startDrag(key, (ms) => moveEdge(b, side, ms))}
                      onPointerMove={onDrag}
                      onPointerUp={endDrag}
                      onKeyDown={(e) => {
                        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                          e.preventDefault();
                          e.stopPropagation();
                          moveEdge(b, side, (e.key === "ArrowRight" ? 1 : -1) * (e.shiftKey ? 33 : 10));
                        }
                      }}
                      aria-label={side === "left" ? `Fin de « ${words[b.i]!.text.trim()} »` : `Début de « ${words[b.k]!.text.trim()} »`}
                      title={`${side === "left" ? "Fin" : "Début"} · ${fmtMs(side === "left" ? words[b.i]!.endOffset : words[b.k]!.startOffset)}`}
                    >
                      <span className={`absolute inset-y-0 left-1/2 w-[2px] -translate-x-1/2 bg-info ${on ? "" : "opacity-35 group-hover:opacity-70"}`} />
                    </button>
                  );
                }),
          )}
          {playhead !== null && <div className="pointer-events-none absolute top-0 bottom-0 z-[15] w-[2px] -translate-x-1/2 bg-ink" style={{ left: pct(playhead) }} />}
        </div>
      </div>
    </section>
  );
}
