import type { Cut } from "../core/cutlist";
import { LOOKS, type Look, type Project } from "../core/project";
import type { Issue } from "../core/verify";

const api = window.rushcut;
const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
type Update = (fn: (p: Project) => Project) => void;

/** Réglages de toute la vidéo, sous l'aperçu : accroche, look. */
export function VideoSettings({ project, update, enhancing }: { project: Project; update: Update; enhancing: boolean }) {
  const s = project.settings;
  const set = <K extends keyof Project["settings"]>(k: K, v: Project["settings"][K]) => update((p) => ({ ...p, settings: { ...p.settings, [k]: v } }));
  return (
    <section aria-label="Vidéo" className="flex flex-col gap-2.5 border-t border-line pt-3.5">
      <label className="flex flex-col gap-1">
        <span className="text-muted">Accroche</span>
        <input
          className="field"
          placeholder="Aucune"
          value={project.hook}
          onChange={(e) => {
            const hook = e.target.value;
            update((p) => ({ ...p, hook }));
          }}
          onKeyDown={(e) => e.stopPropagation()}
        />
      </label>
      <div className="flex min-h-7 items-center gap-2">
        <span className="flex-1 text-muted">Look</span>
        <select className={`field w-[120px] ${enhancing ? "animate-pulse" : ""}`} aria-label="Look" title={enhancing ? "Application du look…" : undefined} value={s.look} onChange={(e) => set("look", e.target.value as Look)}>
          {LOOKS.map((l) => (
            <option key={l}>{l}</option>
          ))}
        </select>
      </div>
    </section>
  );
}

/** Mode Export : rendu final et vérification. */
export function ExportPanel(props: {
  duration: number;
  render: { progress: number; output?: string; issues?: Issue[]; error?: string } | null;
  onRender(): void;
  onSeek(t: number): void;
}) {
  const { duration, render, onRender, onSeek } = props;
  const running = render && !render.output && !render.error;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-8 py-6">
      <div className="mx-auto flex max-w-[700px] flex-col gap-4">
        <div>
          <h1 className="m-0 mb-1 text-[21px] font-semibold">Export</h1>
          <p className="m-0 text-[15px] text-muted">MP4 · {fmt(duration)} · −14 LUFS</p>
        </div>
        {running ? (
          <div className="flex flex-col gap-2">
            <div className="h-2 overflow-hidden rounded-full bg-bar">
              <div className="h-full bg-accent transition-all" style={{ width: `${render.progress * 100}%` }} />
            </div>
            <span className="text-muted">Rendu en cours… {Math.round(render.progress * 100)} %</span>
          </div>
        ) : (
          <button className="btn btn-primary self-start" onClick={onRender}>
            Lancer l'export
          </button>
        )}
        {render?.output && (
          <div className="flex flex-col gap-2 rounded-md bg-[rgba(42,157,143,0.1)] px-4 py-3">
            <span className="font-semibold text-success">Exporté</span>
            <button className="btn self-start" onClick={() => api.reveal(render.output!)}>
              Afficher dans le Finder
            </button>
            {render.issues && render.issues.length === 0 && <span className="text-muted">Vérifié : aucun raccord suspect.</span>}
          </div>
        )}
        {render?.issues && render.issues.length > 0 && (
          <div className="flex flex-col gap-1 rounded-md bg-[rgba(244,162,97,0.12)] px-4 py-3">
            <span className="font-semibold">À écouter : mots introuvables dans la vidéo finale</span>
            {render.issues.map((i) => (
              <button key={i.at} className="self-start text-left underline decoration-[rgba(0,0,0,0.3)]" onClick={() => i.sourceAt !== undefined && onSeek(i.sourceAt)}>
                {fmt(i.at)} — « {i.missing.join(" ")} »
              </button>
            ))}
          </div>
        )}
        {render?.error && <pre className="m-0 max-h-40 overflow-auto whitespace-pre-wrap text-xs text-accent">{render.error}</pre>}
      </div>
    </div>
  );
}

/** Vue d'ensemble : toute la vidéo, les coupes et la position de lecture. */
export function Minimap({ duration, cuts, time, selected, onSelect }: { duration: number; cuts: Cut[]; time: number; selected: string | null; onSelect(key: string): void }) {
  const pct = (t: number) => `${((t / duration) * 100).toFixed(3)}%`;
  return (
    <div aria-label="Vue d'ensemble des passages retirés" className="relative mx-4 mb-3 h-7 shrink-0 overflow-hidden rounded-[4px] border border-line bg-sunken">
      {cuts
        .filter((c) => c.active)
        .map((c) => (
          <button
            key={c.key}
            aria-label={`Passage retiré à ${fmt(c.start)}`}
            onClick={() => onSelect(c.key)}
            className="absolute top-1.5 bottom-1.5 min-w-[2px] cursor-pointer rounded-[1px] border-0 p-0"
            style={{
              left: pct(c.start),
              width: pct(Math.max(0, c.end - c.start)),
              background: c.key === selected ? "var(--accent)" : c.by === "claude" ? "var(--info)" : "var(--text-faint)",
            }}
          />
        ))}
      <div className="pointer-events-none absolute top-0 bottom-0 w-[2px] bg-ink" style={{ left: pct(time) }} />
    </div>
  );
}
