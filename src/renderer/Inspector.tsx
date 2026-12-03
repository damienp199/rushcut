import type { Cut } from "../core/cutlist";
import type { Adjust, Project } from "../core/project";
import { kindLabel, secs } from "./Document";

interface Props {
  cut: Cut | null;
  update(fn: (p: Project) => Project): void;
  onListen(): void;
  onAdjust(field: "start" | "end", ms: number): void;
}

const FRAME = 33;
const fmtMs = (v: number) => (v === 0 ? "±0 ms" : `${v > 0 ? "+" : "−"}${Math.abs(v)} ms`);

/** Inspecteur : tout ce qui concerne la coupe sélectionnée (origine, raison, réglage fin, raccord). */
export function Inspector({ cut, update, onListen, onAdjust }: Props) {
  if (!cut)
    return (
      <aside aria-label="Inspecteur" className="flex w-[300px] shrink-0 flex-col gap-3 border-l border-line bg-sunken p-4">
        <span className="font-semibold">Aucune coupe sélectionnée</span>
        <p className="m-0 text-muted">Clique un marqueur ✂ dans le texte pour voir pourquoi il a été coupé et régler le raccord au millième près.</p>
      </aside>
    );

  const setAdjust = (patch: Partial<Adjust>) =>
    update((p) => {
      const cur = p.adjust[cut.key] ?? { start: 0, end: 0 };
      const next = { ...cur, ...patch };
      for (const k of ["air", "fade"] as const) if (next[k] === undefined) delete next[k];
      p.adjust[cut.key] = next;
      return p;
    });

  const accept = () =>
    update((p) => {
      if (cut.words) for (let i = cut.words[0]; i <= cut.words[1]; i++) p.words[i]!.accepted = true;
      return p;
    });
  const toggle = () =>
    update((p) => {
      if (cut.silence !== undefined) {
        const s = p.silences[cut.silence]!;
        s.cut = !s.cut;
        delete s.keptByClaude;
      } else if (cut.words) {
        for (let i = cut.words[0]; i <= cut.words[1]; i++) {
          const w = p.words[i]!;
          w.cut = false;
          delete w.cutType;
          delete w.cutReason;
        }
      }
      return p;
    });

  const origin =
    cut.by === "claude" ? (cut.suggested ? "Suggéré par Claude, à valider" : "Coupé par Claude, validé") : cut.by === "manuel" ? "Coupé à la main" : "Blanc détecté automatiquement";
  const auto = cut.adjust.start === 0 && cut.adjust.end === 0 && !cut.adjust.air && cut.adjust.fade === undefined;

  const nudges = (field: "start" | "end", label: string) => (
    <div className="flex flex-col gap-1.5">
      <span className="text-muted">
        {label} <span className="text-ink tabular-nums">{fmtMs(cut.adjust[field])}</span>
      </span>
      <div className="flex gap-1">
        {[
          [-FRAME, "−1 im.", "une image plus tôt"],
          [-10, "−10", "10 ms plus tôt"],
          [10, "+10", "10 ms plus tard"],
          [FRAME, "+1 im.", "une image plus tard"],
        ].map(([d, txt, aria]) => (
          <button key={txt} className="btn flex-1 justify-center px-1 text-xs tabular-nums" aria-label={`${label}, ${aria}`} onClick={() => onAdjust(field, cut.adjust[field] + (d as number))}>
            {txt}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <aside aria-label="Inspecteur" className="flex w-[300px] shrink-0 flex-col gap-4 overflow-y-auto border-l border-line bg-sunken p-4">
      <div className="flex items-center gap-2">
        <span className="font-semibold">Coupe sélectionnée</span>
        <span className={`ml-auto ${cut.suggested ? "badge badge-info" : "badge"}`}>
          {kindLabel(cut.kind)}
          {cut.suggested ? " · suggestion" : ""}
        </span>
      </div>
      <div className="flex flex-col gap-1">
        <span className="text-xs text-muted">{origin}</span>
        {cut.reason && <p className="m-0 leading-[1.45]">{cut.reason}</p>}
        {cut.text && <p className="m-0 text-muted line-through">{cut.text}</p>}
      </div>

      {cut.active && (
        <div className="flex flex-col gap-2.5 border-t border-line pt-3">
          <div className="flex justify-between">
            <span className="font-medium">Durée retirée</span>
            <span className="tabular-nums">{secs(Math.max(0, cut.end - cut.start))}</span>
          </div>
          {nudges("start", "Fin de A")}
          {nudges("end", "Début de B")}
        </div>
      )}

      {cut.active && (
        <div className="flex flex-col gap-2 border-t border-line pt-3">
          <span className="font-medium">Raccord</span>
          {cut.kind === "pause" && (
            <>
              <span className="text-muted">Air gardé</span>
              <div className="segs" role="group" aria-label="Air gardé">
                {([
                  [undefined, "Auto"],
                  ["serre", "0,12"],
                  ["virgule", "0,20"],
                  ["phrase", "0,30"],
                ] as const).map(([v, txt]) => (
                  <button key={txt} className="seg" aria-pressed={cut.adjust.air === v} onClick={() => setAdjust({ air: v })}>
                    {txt}
                  </button>
                ))}
              </div>
            </>
          )}
          <span className="text-muted">Fondu du son</span>
          <div className="segs" role="group" aria-label="Fondu du son">
            {([
              [undefined, "Auto"],
              [25, "25 ms"],
              [50, "50"],
              [100, "100"],
            ] as const).map(([v, txt]) => (
              <button key={txt} className="seg" aria-pressed={cut.adjust.fade === v} onClick={() => setAdjust({ fade: v })}>
                {txt}
              </button>
            ))}
          </div>
          <span className="text-xs text-muted">Auto : réglé d'après la ponctuation et l'intonation. Un choix ici ne vaut que pour cette coupe.</span>
          {!auto && (
            <button className="btn self-start text-xs" onClick={() => update((p) => (delete p.adjust[cut.key], p))}>
              Revenir au réglage automatique
            </button>
          )}
        </div>
      )}

      <div className="mt-auto flex flex-wrap gap-2 border-t border-line pt-3">
        <button className="btn" onClick={onListen}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <polygon points="6 4 20 12 6 20 6 4" />
          </svg>
          Écouter le raccord
        </button>
        {cut.suggested && (
          <button className="btn" onClick={accept}>
            Accepter
          </button>
        )}
        <button className="btn btn-danger" onClick={toggle}>
          {cut.kind === "pause" ? (cut.active ? "Garder ce blanc" : "Couper ce blanc") : "Restaurer"}
        </button>
      </div>
    </aside>
  );
}
