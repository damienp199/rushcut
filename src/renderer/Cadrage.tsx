import { useEffect, useRef, useState } from "react";
import { autoBounds, cursorRange, keptBounds } from "../core/bounds";
import type { Cut } from "../core/cutlist";
import type { Project } from "../core/project";
import { kindLabel, secs } from "./Document";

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
  onRemove(): void;
  onRestore(range: [number, number]): void;
  onAccept(cut: Cut): void;
  onHold(cut: Cut, hold: boolean): void;
  onListen(): void;
  loop: boolean;
  onToggleLoop(): void;
  rate: number;
  onRate(r: number): void;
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
const TRASH = ["M3 6h18", "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6", "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"];
const UNDO = ["M3 12a9 9 0 1 0 3-6.7L3 8", "M3 3v5h5"];
const KEEP = ["M8 3H5a2 2 0 0 0-2 2v3", "M21 8V5a2 2 0 0 0-2-2h-3", "M3 16v3a2 2 0 0 0 2 2h3", "M16 21h3a2 2 0 0 0 2-2v-3"];
const LOOP = ["m17 2 4 4-4 4", "M3 11v-1a4 4 0 0 1 4-4h14", "m7 22-4-4 4-4", "M21 13v1a4 4 0 0 1-4 4H3"];

const fmtMs = (v: number) => (v === 0 ? "±0 ms" : `${v > 0 ? "+" : "−"}${Math.abs(Math.round(v))} ms`);

/**
 * La bande d'édition, sous le texte : l'audio de la sélection. Une action principale (retirer, remettre,
 * accepter, garder ce blanc), l'écoute, la boucle (⌘L) et la vitesse (L), puis la forme d'onde où chaque mot
 * est un bloc entre deux frontières. Tout ce qui est hors d'un bloc est retiré ; on déplace une frontière à la
 * souris ou avec ± (Maj : une image).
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
  if (keptSel.length) for (const i of keptSel) cursors.push({ word: i, edge: "start" }, { word: i, edge: "end" });
  else if (cut) {
    if (cut.left >= 0) cursors.push({ word: cut.left, edge: "end" });
    if (cut.right < n) cursors.push({ word: cut.right, edge: "start" });
  }

  const [active, setActive] = useState(0);
  const activeKey = cursors.map((c) => `${c.word}${c.edge}`).join(",");
  useEffect(() => {
    setActive(0);
  }, [activeKey]);
  const cur = cursors[Math.min(active, cursors.length - 1)];

  const at = (c: Cursor) => (c.edge === "start" ? bounds[c.word]!.start : bounds[c.word]!.end);
  const offset = (c: Cursor) => (c.edge === "start" ? words[c.word]!.startOffset : words[c.word]!.endOffset);
  const setOffset = (c: Cursor, ms: number) =>
    update((p) => {
      const b = autoBounds(p)[c.word]!;
      const base = c.edge === "start" ? b.start : b.end;
      const r = cursorRange(p, c.word, c.edge);
      const t = Math.min(r.hi, Math.max(r.lo, base + ms / 1000));
      const v = Math.round((t - base) * 1000);
      if (c.edge === "start") p.words[c.word]!.startOffset = v;
      else p.words[c.word]!.endOffset = v;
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

  // Action principale selon ce qui est sélectionné.
  const allCut = sel ? words.slice(sel[0], sel[1] + 1).every((w) => w.cut) : false;
  let main: React.ReactNode;
  if (sel && !allCut)
    main = (
      <button className="btn h-[30px] min-w-[128px] bg-bg font-semibold" onClick={props.onRemove}>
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
        <button className="btn h-[30px] min-w-[128px] bg-bg font-semibold" onClick={() => props.onRestore(sel)}>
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
      <button className="btn h-[30px] min-w-[128px] bg-bg font-semibold" onClick={() => props.onHold(cut, cut.active)}>
        <Icon d={cut.active ? KEEP : TRASH} />
        {cut.active ? "Garder ce blanc" : "Retirer ce blanc"}
      </button>
    );
  else if (cut?.words)
    main = (
      <button className="btn h-[30px] min-w-[128px] bg-bg font-semibold" onClick={() => props.onRestore(cut.words!)}>
        <Icon d={UNDO} />
        Remettre
      </button>
    );

  const loopFrom = cursors.length ? Math.min(...cursors.map(at)) : from;
  const loopTo = cursors.length ? Math.max(...cursors.map(at)) : to;

  return (
    <section aria-label="Édition" className="flex shrink-0 flex-col gap-2.5 border-t border-line bg-sunken px-4 pt-3 pb-4">
      <div className="flex flex-wrap items-center gap-2">
        {main}
        <span className="mx-1 h-5 w-px bg-line" />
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

      <div ref={box} className="relative h-[170px] overflow-hidden rounded-md border border-line bg-bg">
        {kept.map(({ i }) => (
          <div
            key={`b${i}`}
            className={`absolute top-11 bottom-7 border-x border-line ${inSel(i) ? "bg-accent-soft" : "bg-hover"}`}
            style={{ left: pct(bounds[i]!.start), width: wpct(bounds[i]!.start, bounds[i]!.end) }}
          />
        ))}
        {gaps.map((g, k) => (
          <div key={`g${k}`} className="absolute top-11 bottom-7 flex items-end justify-center overflow-hidden pb-0.5 text-[10px] tabular-nums whitespace-nowrap text-faint" style={{ left: pct(g.a), width: wpct(g.a, g.b) }}>
            {g.b - g.a >= 0.12 ? secs(g.b - g.a) : ""}
          </div>
        ))}
        {loop && cursors.length > 0 && (
          <div className="absolute top-[34px] h-1.5 rounded-t-[4px] border-2 border-b-0 border-accent" style={{ left: pct(loopFrom), width: wpct(loopFrom, loopTo) }} />
        )}
        <div className="pointer-events-none absolute inset-x-0.5 top-11 bottom-7 flex items-center gap-px">
          {(peaks.length ? peaks : Array.from({ length: BARS }, () => 0.04)).map((v, k) => {
            const t = from + ((k + 0.5) / BARS) * span;
            const used = inKept(t);
            return <div key={k} className="flex-1 rounded-[1px]" style={{ height: `${Math.max(3, v * 100)}%`, background: used ? "var(--wave)" : "var(--wave-cut)", opacity: used ? 1 : 0.55 }} />;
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
        {cur && (
          <div
            className="absolute top-1.5 z-20 flex h-[22px] items-center overflow-hidden rounded-md bg-info text-[11px] font-semibold text-white tabular-nums"
            style={{ left: pct(at(cur)), transform: cur.edge === "start" ? "translateX(-100%)" : undefined }}
          >
            <button className="h-[22px] w-[22px] text-[13px] hover:bg-white/20" aria-label="10 ms plus tôt" title="10 ms plus tôt (Maj : une image)" onClick={(e) => step(cur, -1, e)}>
              −
            </button>
            <span className="min-w-[52px] px-0.5 text-center">
              {cur.edge === "start" ? "début" : "fin"} {fmtMs(offset(cur))}
            </span>
            <button className="h-[22px] w-[22px] text-[13px] hover:bg-white/20" aria-label="10 ms plus tard" title="10 ms plus tard (Maj : une image)" onClick={(e) => step(cur, 1, e)}>
              +
            </button>
          </div>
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
