import { useEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { autoBounds, closeSilence, cutSilence, frontierNeighbour, keptBounds, moveFrontier } from "../core/bounds";
import type { Cut } from "../core/cutlist";
import type { Project } from "../core/project";
import { fitView, followView, panView, zoomView, type View } from "../core/view";
import { secs } from "./Document";
import { useWidth } from "./MiniCarte";

const api = window.rushcut;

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
  /** ▶ / Espace : la sélection si elle existe, sinon depuis la tête de lecture ; pause si ça joue. */
  onListen(): void;
  isPlaying: boolean;
  /** Temps de lecture et durée retirée, à côté de ▶. */
  clock: ReactNode;
  loop: boolean;
  onToggleLoop(): void;
  rate: number;
  onRate(r: number): void;
  /** Position de lecture (temps source) : la tête de lecture suit l'écoute. */
  time: number;
  /** Clic sur la forme d'onde : la lecture se place là (et continue si elle jouait). */
  onSeek(t: number): void;
  playing(): boolean;
  /** Portion de la vidéo brute affichée, partagée avec la mini-carte. */
  view: View;
  onView: Dispatch<SetStateAction<View>>;
  /** La vue suit la lecture ; zoomer ou défiler à la main la décroche, recadrer ou « Écouter » la raccroche. */
  follow: { current: boolean };
  /** La mini-carte, posée juste au-dessus de la forme d'onde. */
  map: ReactNode;
}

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
 * Le cadrage : l'audio de la vidéo brute, recadré sur chaque sélection ; ⌘+ / ⌘− ou pincement pour zoomer,
 * deux doigts pour défiler, ⇧Z pour recadrer, ⌥ + molette pour l'amplitude. La seule commande de lecture de l'écran (▶, temps, boucle ⌘L,
 * vitesse L), puis la forme
 * d'onde où chaque mot est un bloc entre deux frontières. Tout ce qui est hors d'un bloc est retiré ; on déplace une frontière à la
 * souris, ou avec ← → au clavier (Maj : une image).
 */
export function Cadrage(props: Props) {
  const { project, target, update, loop, onToggleLoop, rate, onRate, view, onView } = props;
  const duration = project.duration;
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

  // Zone éditée : le cadrage s'y recadre à chaque sélection (⇧Z : à nouveau).
  let regionStart = cursors.length ? Math.min(...cursors.map(at)) : (cut?.start ?? 0);
  let regionEnd = cursors.length ? Math.max(...cursors.map(at)) : (cut?.end ?? 0);
  if (cut && !keptSel.length) {
    regionStart = Math.min(regionStart, cut.start);
    regionEnd = Math.max(regionEnd, cut.end);
  }
  const hasRegion = cursors.length > 0 || !!cut;
  const fit = () => {
    if (!hasRegion) return;
    props.follow.current = true;
    onView(fitView(regionStart, regionEnd, duration));
  };
  const targetKey = `${sel?.join("-")}|${cut?.key}`;
  useEffect(() => {
    fit();
  }, [targetKey]);
  // Pendant la lecture, la vue suit la tête de lecture.
  useEffect(() => {
    if (props.follow.current && props.playing()) onView((v) => followView(v, props.time, duration));
  }, [props.time]);

  const { from, to } = view;
  const span = Math.max(0.1, to - from);
  /** Largeur à l'écran d'une durée. */
  const px = (d: number) => (d / span) * width;
  const pct = (t: number) => `${(((Math.min(to, Math.max(from, t)) - from) / span) * 100).toFixed(3)}%`;
  const wpct = (a: number, b: number) => `${((Math.max(0, Math.min(to, b) - Math.max(from, a)) / span) * 100).toFixed(3)}%`;

  const [box, width] = useWidth<HTMLDivElement>();
  const bars = Math.max(1, Math.floor(width / 3));
  const [peaks, setPeaks] = useState<number[]>([]);
  useEffect(() => {
    let alive = true;
    if (width) api.waveform(project.source, from, to, bars).then((p) => alive && setPeaks(p));
    return () => {
      alive = false;
    };
  }, [project.source, from, to, bars]);

  // Molette : pincement ou ⌘ zoome autour du pointeur, ⌥ règle l'amplitude, sinon on défile.
  const [gain, setGain] = useState(1);
  const viewRef = useRef(view);
  viewRef.current = view;
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const v = viewRef.current;
      const r = el.getBoundingClientRect();
      const s = v.to - v.from;
      if (e.altKey) return setGain((g) => Math.min(16, Math.max(1, g * Math.exp(-e.deltaY * 0.01))));
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      const next = e.ctrlKey || e.metaKey ? zoomView(v, Math.exp(e.deltaY * 0.01), v.from + ((e.clientX - r.left) / r.width) * s, duration) : panView(v, (d / r.width) * s, duration);
      // Plusieurs crans peuvent arriver avant le prochain rendu : chacun part du précédent.
      viewRef.current = next;
      props.follow.current = false;
      onView(next);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [duration]);

  // Clavier : ⌘+ / ⌘− autour de la tête de lecture (ou du centre), ⇧Z recadre sur la sélection.
  const keys = useRef({ zoom: (_f: number) => {}, fit: () => {} });
  keys.current = {
    zoom: (f) => {
      props.follow.current = false;
      onView((v) => zoomView(v, f, props.time >= v.from && props.time <= v.to ? props.time : (v.from + v.to) / 2, duration));
    },
    fit,
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT") return;
      if (e.metaKey && (e.key === "=" || e.key === "+")) (e.preventDefault(), keys.current.zoom(0.5));
      if (e.metaKey && e.key === "-") (e.preventDefault(), keys.current.zoom(2));
      if (e.shiftKey && !e.metaKey && !e.ctrlKey && e.key.toLowerCase() === "z") (e.preventDefault(), keys.current.fit());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const visible = words.map((w, i) => ({ w, i })).filter(({ w, i }) => (w.cut ? w.end : bounds[i]!.end) > from && (w.cut ? w.start : bounds[i]!.start) < to);
  const kept = visible.filter(({ w }) => !w.cut);
  const inKept = (t: number) => kept.some(({ i }) => t >= bounds[i]!.start && t <= bounds[i]!.end);
  const inSel = (i: number) => (sel ? i >= sel[0] && i <= sel[1] : cut?.words ? i >= cut.words[0] && i <= cut.words[1] : false);
  const gaps = kept.slice(0, -1).map(({ i }, k) => ({ a: bounds[i]!.end, b: bounds[kept[k + 1]!.i]!.start })).filter((g) => g.b - g.a > 0.005);

  // Glisser une frontière.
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
      <div className="flex items-center gap-1.5 tabular-nums">
        <button
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink text-bg hover:opacity-90"
          onClick={props.onListen}
          aria-label={props.isPlaying ? "Pause (Espace)" : "Lecture (Espace)"}
          title={props.isPlaying ? "Pause (Espace)" : "Lecture (Espace)"}
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            {props.isPlaying ? <path d="M6 4h4v16H6zM14 4h4v16h-4z" /> : <path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5Z" transform="translate(1 0)" />}
          </svg>
        </button>
        <span className="ml-1.5 flex items-center gap-1.5 whitespace-nowrap">{props.clock}</span>
        <button
          className="btn btn-icon toggle ml-auto"
          aria-pressed={loop}
          aria-label="Boucle (⌘L)"
          title="Boucle (⌘L)"
          onClick={onToggleLoop}
        >
          <Icon d={LOOP} size={16} />
        </button>
        <button className="btn btn-icon toggle text-xs font-semibold" aria-pressed={rate === 2} aria-label="Vitesse ×2 (L)" title="Vitesse ×2 (L)" onClick={() => onRate(rate === 2 ? 1 : 2)}>
          ×{rate}
        </button>
        {cursors.length > 0 && (
          <button className="btn btn-icon" onClick={reset} aria-label="Réinitialiser les frontières" title="Réinitialiser les frontières">
            <Icon d={UNDO} size={16} />
          </button>
        )}
      </div>

      {props.map}
      <div
        ref={box}
        className="relative h-[150px] cursor-text overflow-hidden rounded-md border border-line bg-bg"
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('[role="slider"]')) return;
          const r = e.currentTarget.getBoundingClientRect();
          props.onSeek(from + ((e.clientX - r.left) / r.width) * span);
        }}
      >
        {kept.map(({ i }) => (
          <div
            key={`b${i}`}
            className={`absolute top-3.5 bottom-8 border-x border-line ${inSel(i) ? "bg-accent-soft" : "bg-hover"}`}
            style={{ left: pct(bounds[i]!.start), width: wpct(bounds[i]!.start, bounds[i]!.end) }}
          />
        ))}
        {gaps.map((g, k) => (
          <div
            key={`g${k}`}
            className="absolute top-3.5 bottom-8 flex items-end justify-center overflow-hidden pb-0.5 text-[10px] font-semibold tabular-nums whitespace-nowrap text-muted"
            style={{ left: pct(g.a), width: wpct(g.a, g.b), background: "repeating-linear-gradient(135deg, var(--hover) 0 4px, transparent 4px 8px)" }}
            title={`Retiré : ${secs(g.b - g.a)}`}
          >
            {px(g.b - g.a) >= 36 ? `−${secs(g.b - g.a)}` : ""}
          </div>
        ))}
        {loop && cursors.length > 0 && (
          <div className="absolute top-1.5 h-1.5 rounded-t-[4px] border-2 border-b-0 border-accent" style={{ left: pct(loopFrom), width: wpct(loopFrom, loopTo) }} />
        )}
        <div className="pointer-events-none absolute inset-x-0.5 top-3.5 bottom-8 flex items-center gap-px">
          {(peaks.length === bars ? peaks : Array.from({ length: bars }, () => 0.04)).map((v, k) => {
            const t = from + ((k + 0.5) / bars) * span;
            const used = inKept(t);
            return <div key={k} className="flex-1 rounded-[1px]" style={{ height: `${Math.max(3, Math.min(1, v * gain) * 100)}%`, background: used ? "var(--wave)" : "var(--wave-cut)", opacity: used ? 1 : 0.35 }} />;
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
              className="absolute top-2.5 bottom-7 z-10 flex w-3.5 -translate-x-1/2 cursor-ew-resize justify-center outline-none"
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
              className="absolute bottom-9 z-20 flex h-6 w-7 -translate-x-1/2 items-center justify-center rounded-md border border-dashed border-faint bg-bg text-muted hover:border-accent hover:text-accent"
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
          <div className="pointer-events-none absolute top-0 bottom-7 z-[15] w-[2px] -translate-x-1/2 bg-ink" style={{ left: pct(props.time) }} />
        )}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-7 border-t border-line text-xs leading-7">
          {visible.map(({ w, i }) => {
            const a = w.cut ? w.start : bounds[i]!.start;
            const b = w.cut ? w.end : bounds[i]!.end;
            if (px(b - a) < 20) return null;
            return (
              <span
                key={`l${i}`}
                className={`absolute truncate px-0.5 text-center ${w.cut ? "text-faint line-through" : inSel(i) ? "font-semibold text-ink" : "text-muted"}`}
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
