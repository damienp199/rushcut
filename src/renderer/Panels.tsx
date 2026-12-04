import type { ProjectStatus } from "../engine/pipeline";
import { Bar } from "./Activity";

/**
 * Exporter, en haut à droite de l'en-tête : l'action qui termine le montage. Pendant l'export (qui continue
 * même si l'on change de vidéo ou ferme l'app), le bouton devient une barre avec ✕ ; après un échec, Réessayer,
 * l'erreur en infobulle.
 */
export function ExportButton({ status, onExport }: { status: ProjectStatus; onExport(): void }) {
  const t = status.task?.tache === "export" ? status.task : null;
  if (t && !t.erreur)
    return (
      <div className="flex w-[132px] items-center gap-1" title={`Export · ${Math.round(t.progression * 100)} %`}>
        <span className="flex-1">
          <Bar ratio={t.progression} label="Export" thick />
        </span>
        <button className="btn btn-icon" aria-label="Annuler l'export" title="Annuler l'export" onClick={() => window.rushcut.cancel(status.source)}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </div>
    );
  return (
    <button className="btn btn-primary w-[132px] justify-center" onClick={onExport} title={t?.erreur ?? "_final.mp4 dans le dossier du projet"}>
      {t?.erreur ? "Réessayer" : "Exporter"}
    </button>
  );
}
