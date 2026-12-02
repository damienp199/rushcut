import { useCallback, useEffect, useState } from "react";
import type { Project } from "../core/project";
import type { VideoEntry } from "../engine/workspace";
import { Editor } from "./Editor";

const api = window.rushcut;

export function App() {
  const [videos, setVideos] = useState<VideoEntry[]>([]);
  const [selected, setSelected] = useState<VideoEntry | null>(null);
  const [project, setProject] = useState<Project | null>(null);
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
    <div className="flex h-full">
      <aside className="flex w-64 shrink-0 flex-col border-r border-neutral-800 bg-neutral-900">
        <div className="drag flex h-12 items-end justify-between px-4 pb-2">
          <span className="pl-16 text-sm font-semibold tracking-wide">Rushcut</span>
          <button className="no-drag text-xs text-neutral-400 hover:text-white" onClick={() => api.openWorkspace()}>
            Dossier
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-2">
          {videos.length === 0 && (
            <p className="p-3 text-xs text-neutral-500">Dépose une vidéo dans montage/brut pour commencer.</p>
          )}
          {videos.map((v) => (
            <button
              key={v.id}
              onClick={() => open(v)}
              className={`mb-1 w-full rounded-md px-3 py-2 text-left text-sm ${
                selected?.id === v.id ? "bg-neutral-700" : "hover:bg-neutral-800"
              }`}
            >
              <div className="truncate">{v.name}</div>
              <div
                className={`text-xs ${
                  v.status === "rendu" ? "text-emerald-400" : v.status === "prêt" ? "text-amber-400" : "text-neutral-500"
                }`}
              >
                {v.status}
              </div>
            </button>
          ))}
        </div>
      </aside>

      <main className="min-w-0 flex-1">
        {!selected && (
          <div className="flex h-full items-center justify-center text-neutral-500">Choisis une vidéo à gauche.</div>
        )}
        {selected && !project && (
          <div className="flex h-full flex-col items-center justify-center gap-4">
            <div className="text-lg">{selected.name}</div>
            {step ? (
              <div className="text-sm text-neutral-400">{step}…</div>
            ) : (
              <button onClick={prepare} className="rounded-lg bg-white px-5 py-2.5 font-medium text-black hover:bg-neutral-200">
                Préparer le montage
              </button>
            )}
            <p className="max-w-sm text-center text-xs text-neutral-500">
              Transcription et détection des blancs. Environ 10 secondes par minute de vidéo.
            </p>
            {error && <pre className="max-w-xl whitespace-pre-wrap text-xs text-red-400">{error}</pre>}
          </div>
        )}
        {selected && project && <Editor key={selected.id} initial={project} onRendered={refresh} />}
      </main>
    </div>
  );
}
