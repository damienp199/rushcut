import { useCallback, useEffect, useState } from "react";
import type { Project } from "../core/project";
import type { VideoEntry } from "../engine/workspace";
import { Editor } from "./Editor";

const api = window.rushcut;

const STATUS: Record<VideoEntry["status"], { label: string; cls: string }> = {
  brut: { label: "Brut", cls: "badge" },
  prêt: { label: "En montage", cls: "badge badge-info" },
  rendu: { label: "Exporté", cls: "badge badge-accent" },
};

export function App() {
  const [videos, setVideos] = useState<VideoEntry[]>([]);
  const [selected, setSelected] = useState<VideoEntry | null>(null);
  const [project, setProject] = useState<Project | null>(null);
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(true);

  const refresh = useCallback(() => api.listVideos().then(setVideos), []);
  useEffect(() => {
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [refresh]);
  useEffect(() => api.onPrepareStep(setStep), []);

  const open = async (v: VideoEntry) => {
    setSelected(v);
    setError(null);
    setProject(await api.load(v.source));
  };

  const prepare = async () => {
    if (!selected) return;
    setError(null);
    setStep("Démarrage");
    try {
      setProject(await api.prepare(selected.source));
      refresh();
    } catch (e) {
      setError(String(e));
    } finally {
      setStep(null);
    }
  };

  return (
    <div className="flex h-full bg-bg text-ink">
      {listOpen && (
        <aside aria-label="Vidéos" className="flex w-60 shrink-0 flex-col border-r border-line bg-sunken">
          <div className="drag flex h-11 items-end justify-between px-3 pb-2">
            <span className="pl-16 font-semibold">Vidéos</span>
            <button className="no-drag btn-icon btn" aria-label="Ouvrir le dossier de travail" title="Ouvrir le dossier" onClick={() => api.openWorkspace()}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
              </svg>
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-2 pb-2">
            {videos.length === 0 && <p className="p-3 text-xs text-muted">Dépose une vidéo dans montage/brut pour commencer.</p>}
            {videos.map((v) => (
              <button
                key={v.id}
                onClick={() => open(v)}
                aria-current={selected?.id === v.id}
                className={`mb-0.5 flex w-full flex-col gap-1 rounded-md px-2.5 py-2 text-left ${selected?.id === v.id ? "bg-hover" : "hover:bg-hover"}`}
              >
                <span className="truncate font-medium">{v.name.split("/").pop()}</span>
                <span className="flex items-center gap-2 text-xs text-muted">
                  <span className={STATUS[v.status].cls}>{STATUS[v.status].label}</span>
                  <span className="truncate">{v.name.includes("/") ? v.name.split("/")[0] : ""}</span>
                </span>
              </button>
            ))}
          </div>
        </aside>
      )}

      <main className="min-w-0 flex-1">
        {!selected && (
          <div className="drag flex h-full items-center justify-center text-muted">Choisis une vidéo à gauche.</div>
        )}
        {selected && !project && (
          <div className="drag flex h-full flex-col items-center justify-center gap-4">
            <div className="text-[21px] font-semibold">{selected.name.split("/").pop()}</div>
            {step ? (
              <div className="text-muted">{step}…</div>
            ) : (
              <button onClick={prepare} className="no-drag btn btn-primary">
                Préparer le montage
              </button>
            )}
            <p className="max-w-sm text-center text-xs text-muted">
              Transcription, détection des blancs, amélioration de l'image et du son, première passe de Claude. Environ 1 min pour 3 min de vidéo.
            </p>
            {error && <pre className="max-w-xl whitespace-pre-wrap text-xs text-accent">{error}</pre>}
          </div>
        )}
        {selected && project && (
          <Editor
            key={selected.id}
            initial={project}
            title={selected.name.split("/").pop() ?? ""}
            listOpen={listOpen}
            onToggleList={() => setListOpen((o) => !o)}
            onRendered={refresh}
          />
        )}
      </main>
    </div>
  );
}
