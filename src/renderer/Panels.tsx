import type { ProjectStatus } from "../engine/pipeline";
import { Bar } from "./Activity";

const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

/**
 * Export, sous l'aperçu : le bouton devient une barre pendant l'export (qui continue même si l'on
 * change de vidéo ou ferme l'app) ; dessous, l'erreur du dernier essai.
 */
export function ExportBox({ status, onExport }: { status: ProjectStatus; onExport(): void }) {
  const t = status.task?.tache === "export" ? status.task : null;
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
    </section>
  );
}
