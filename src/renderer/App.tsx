import { useEffect, useRef, useState } from "react";
import type { Project } from "../core/project";
import type { ProjectStatus } from "../engine/pipeline";
import { Bar, Exports, FoldersSettings } from "./Activity";
import { Editor } from "./Editor";

const api = window.rushcut;
const SESSION = Date.now();

/**
 * Un seul écran : à gauche les projets du dossier, à droite le projet ouvert. Un projet en préparation ne s'ouvre
 * pas (barre sous son nom) ; s'il échoue, il s'ouvre sur son erreur. L'état vient du disque (ADR 0018).
 */
export function App() {
  const [projects, setProjects] = useState<ProjectStatus[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [project, setProject] = useState<Project | null>(null);
  const [listOpen, setListOpen] = useState(true);

  useEffect(() => {
    api.status().then(setProjects);
    return api.onStatus(setProjects);
  }, []);
  const current = projects.find((p) => p.source === selected) ?? null;

  // Seul le dernier clic compte (un chargement plus lent ne remplace pas un choix plus récent).
  const latest = useRef<string | null>(null);
  const open = async (p: ProjectStatus) => {
    latest.current = p.source;
    const loaded = p.ready ? await api.load(p.source) : null;
    if (latest.current !== p.source) return;
    setSelected(p.source);
    setProject(loaded);
  };
  // Préparation terminée sur le projet affiché : il s'ouvre.
  useEffect(() => {
    if (current?.ready && !project) open(current);
  }, [current?.ready]);

  const preparing = (p: ProjectStatus) => !p.ready && !p.task?.erreur;
  const ordered = [...projects.filter(preparing), ...projects.filter((p) => !preparing(p))];

  return (
    <div className="flex h-full bg-bg text-ink">
      {listOpen && (
        <aside aria-label="Vidéos" className="flex w-60 shrink-0 flex-col border-r border-line bg-sunken">
          <div className="drag flex h-11 items-end justify-between px-3 pb-2">
            <span className="pl-16 font-semibold">Vidéos</span>
            <span className="flex items-center">
              <Exports projects={projects} since={SESSION} onOpen={open} />
              <FoldersSettings />
            </span>
          </div>
          <div className="flex-1 overflow-y-auto px-2 pb-2">
            {ordered.map((p) =>
              preparing(p) ? (
                <div key={p.source} aria-disabled="true" className="mb-0.5 flex flex-col gap-1.5 rounded-md px-2.5 py-2">
                  <span className="truncate font-medium text-faint">{p.name}</span>
                  <Bar ratio={p.task?.progression ?? 0} label="Préparation" />
                </div>
              ) : (
                <button
                  key={p.source}
                  onClick={() => open(p)}
                  aria-current={selected === p.source}
                  className={`mb-0.5 flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left ${selected === p.source ? "bg-hover" : "hover:bg-hover"}`}
                >
                  <span className={`truncate font-medium ${p.ready ? "" : "text-faint"}`}>{p.name}</span>
                  {!p.ready && <span className="ml-auto h-2 w-2 shrink-0 rounded-full bg-accent" title="Échec de la préparation" />}
                </button>
              ),
            )}
          </div>
        </aside>
      )}

      <main className="min-w-0 flex-1">
        {(!current || (!project && current.ready)) && <div className="drag h-full" />}
        {current && preparing(current) && (
          <div className="drag flex h-full flex-col items-center justify-center gap-4">
            <div className="text-[21px] font-semibold">{current.name}</div>
            <div className="w-80">
              <Bar ratio={current.task?.progression ?? 0} label="Préparation" thick />
            </div>
          </div>
        )}
        {current && !project && current.task?.erreur && (
          <div className="drag flex h-full flex-col items-center justify-center gap-4">
            <div className="text-[21px] font-semibold">{current.name}</div>
            <button onClick={() => api.prepare(current.source)} className="no-drag btn btn-primary">
              Réessayer
            </button>
            <pre className="max-w-xl whitespace-pre-wrap text-xs text-accent">{current.task.erreur}</pre>
          </div>
        )}
        {current && project && (
          <Editor key={project.source} initial={project} title={current.name} status={current} listOpen={listOpen} onToggleList={() => setListOpen((o) => !o)} />
        )}
      </main>
    </div>
  );
}
