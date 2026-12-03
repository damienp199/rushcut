import { LOOKS, type Look, type Project } from "../core/project";
import type { ProjectStatus } from "../engine/pipeline";
import { Bar } from "./Activity";

const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
type Update = (fn: (p: Project) => Project) => void;

/** Réglages de toute la vidéo, sous l'aperçu : accroche, look. */
export function VideoSettings({ project, update }: { project: Project; update: Update }) {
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
        <select className="field w-[120px]" aria-label="Look" title="Appliqué à l'export" value={s.look} onChange={(e) => set("look", e.target.value as Look)}>
          {LOOKS.map((l) => (
            <option key={l}>{l}</option>
          ))}
        </select>
      </div>
    </section>
  );
}

/**
 * Export, sous les réglages de la vidéo : le bouton devient une barre pendant l'export (qui continue même si l'on
 * change de vidéo ou ferme l'app) ; dessous, l'erreur du dernier essai ou les mots que la vérification n'a pas
 * retrouvés dans le dernier export.
 */
export function ExportBox({ status, onExport, onSeek }: { status: ProjectStatus; onExport(): void; onSeek(t: number): void }) {
  const t = status.task?.tache === "export" ? status.task : null;
  const issues = !t && status.final ? status.final.issues : [];
  return (
    <section aria-label="Export" className="flex flex-col gap-2 border-t border-line pt-3.5">
      {t && !t.erreur ? (
        <div className="flex h-[30px] items-center gap-1">
          <span className="flex-1">
            <Bar ratio={t.progression} label="Export" thick />
          </span>
          <button className="btn btn-icon" aria-label="Annuler l'export" title="Annuler l'export" onClick={() => window.rushcut.cancel(status.source)}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
      ) : (
        <button className="btn btn-primary justify-center" onClick={onExport} title="_final.mp4 dans le dossier du projet">
          {t?.erreur ? "Réessayer" : "Exporter"}
        </button>
      )}
      {t?.erreur && <pre className="m-0 max-h-40 overflow-auto whitespace-pre-wrap text-xs text-accent">{t.erreur}</pre>}
      {issues.length > 0 && (
        <div className="flex flex-col gap-1 rounded-md bg-[rgba(244,162,97,0.12)] px-2.5 py-2 text-xs">
          <span className="font-semibold">Mots introuvables</span>
          {issues.map((i) => (
            <button key={i.at} className="self-start text-left underline decoration-[rgba(0,0,0,0.3)]" onClick={() => i.sourceAt !== undefined && onSeek(i.sourceAt)}>
              {fmt(i.at)} — « {i.missing.join(" ")} »
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
