import { useEffect, useRef, useState } from "react";
import type { Cut } from "../core/cutlist";
import { secs } from "./Document";

const api = window.rushcut;

/** Fenêtre affichée autour de la coupe (s), barres de forme d'onde. */
const WINDOW = 3;
const BARS = 150;

interface Props {
  source: string;
  cut: Cut;
  /** Réglage d'une poignée, en ms par rapport au réglage automatique. */
  onAdjust(field: "start" | "end", ms: number): void;
}

/**
 * Éditeur de raccord (à la manière de l'éditeur de précision de Final Cut) : la forme d'onde 1,5 s de
 * part et d'autre de la coupe, la partie retirée hachurée, deux poignées à glisser : fin du plan A et
 * début du plan B.
 */
export function Raccord({ source, cut, onAdjust }: Props) {
  const center = (cut.baseStart + cut.baseEnd) / 2;
  const from = Math.max(0, center - WINDOW / 2);
  const span = WINDOW;
  const [peaks, setPeaks] = useState<number[]>([]);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ field: "start" | "end"; x0: number; ms0: number } | null>(null);

  useEffect(() => {
    let alive = true;
    api.waveform(source, from, from + span, BARS).then((p) => alive && setPeaks(p));
    return () => {
      alive = false;
    };
  }, [source, from, span]);

  const pct = (t: number) => `${(((t - from) / span) * 100).toFixed(3)}%`;
  const a = cut.start;
  const b = cut.end;

  const onPointerDown = (field: "start" | "end") => (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { field, x0: e.clientX, ms0: cut.adjust[field] };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    const el = box.current;
    if (!d || !el) return;
    const msPerPx = (span * 1000) / el.getBoundingClientRect().width;
    onAdjust(d.field, Math.round((d.ms0 + (e.clientX - d.x0) * msPerPx) / 5) * 5);
  };
  const onPointerUp = () => (drag.current = null);

  const handle = (field: "start" | "end", t: number, label: string) => (
    <div
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuetext={`${cut.adjust[field] >= 0 ? "+" : "−"}${Math.abs(cut.adjust[field])} ms`}
      onPointerDown={onPointerDown(field)}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 33 : 10;
        if (e.key === "ArrowLeft") onAdjust(field, cut.adjust[field] - step);
        if (e.key === "ArrowRight") onAdjust(field, cut.adjust[field] + step);
      }}
      className="absolute top-0 bottom-0 z-10 flex w-4 -translate-x-1/2 cursor-ew-resize justify-center"
      style={{ left: pct(t) }}
    >
      <div className="h-full w-[2px] bg-info" />
      <div className={`absolute top-1 whitespace-nowrap rounded-[4px] bg-info px-1.5 text-[11px] font-semibold leading-[18px] text-white ${field === "start" ? "right-2.5" : "left-2.5"}`}>
        {label}
      </div>
    </div>
  );

  return (
    <section aria-label="Éditeur de raccord" className="flex flex-col gap-2 border-t border-line bg-sunken px-4 pt-3 pb-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">Raccord</span>
        <span className="min-w-0 truncate text-muted">
          « {cut.before || "début"} » → « {cut.after || "fin"} »
        </span>
        <span className="ml-auto text-xs text-muted tabular-nums">Glisser une poignée · ← → au clavier (Maj : une image)</span>
      </div>
      <div ref={box} className="relative h-24 overflow-hidden rounded-md border border-line bg-bg">
        <div className="absolute inset-x-0.5 inset-y-2.5 flex items-center gap-px">
          {(peaks.length ? peaks : Array.from({ length: BARS }, () => 0.04)).map((v, k) => {
            const t = from + ((k + 0.5) / BARS) * span;
            const removed = cut.active && t >= a && t <= b;
            return (
              <div
                key={k}
                className="flex-1 rounded-[1px]"
                style={{ height: `${Math.max(3, v * 100)}%`, background: removed ? "var(--wave-cut)" : "var(--wave)", opacity: removed ? 0.55 : 1 }}
              />
            );
          })}
        </div>
        {cut.active && (
          <>
            <div
              className="absolute top-0 bottom-0"
              style={{
                left: pct(a),
                width: `${(((b - a) / span) * 100).toFixed(3)}%`,
                background: "repeating-linear-gradient(135deg, rgba(0,0,0,0.045) 0 6px, transparent 6px 12px)",
              }}
            />
            <div className="absolute bottom-1 text-center text-[11px] font-semibold text-info" style={{ left: pct(a), width: `${(((b - a) / span) * 100).toFixed(3)}%` }}>
              {secs(Math.max(0, b - a))} retirées
            </div>
            {handle("start", a, "fin de A")}
            {handle("end", b, "début de B")}
          </>
        )}
        {!cut.active && <div className="absolute inset-0 flex items-center justify-center text-muted">Blanc gardé : rien n'est retiré ici</div>}
      </div>
      <div className="flex justify-between text-[11px] text-muted tabular-nums" aria-hidden="true">
        <span>−1,5 s</span><span>−1,0</span><span>−0,5</span><span>raccord</span><span>+0,5</span><span>+1,0</span><span>+1,5 s</span>
      </div>
    </section>
  );
}
