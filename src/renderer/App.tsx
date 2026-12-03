import { useEffect, useRef, useState } from "react";
import type { Project } from "../core/project";
import type { ProjectStatus } from "../engine/pipeline";
import { Bar, Exports, GEAR } from "./Activity";
import { SettingsView } from "./SettingsView";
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
  const [settings, setSettings] = useState(false);
  useEffect(() => {
    if (!settings) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setSettings(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [settings]);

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
    setSettings(false);
  };
  // Préparation terminée sur le projet affiché : il s'ouvre.
  useEffect(() => {
    if (current?.ready && !project) open(current);
  }, [current?.ready]);

  const preparing = (p: ProjectStatus) => !p.ready && !p.task?.erreur;
  const ordered = [...projects.filter(preparing), ...projects.filter((p) => !preparing(p))];
  const done = projects.filter((p) => p.done);

  // Valider range le dossier ailleurs : le projet ouvert suit son nouveau chemin.
  const validate = async (p: ProjectStatus, yes: boolean) => {
    const moved = await api.validate(p.source, yes);
    if (selected !== p.source) return;
    latest.current = moved;
    setSelected(moved);
    setProject(await api.load(moved));
  };

  const row = (p: ProjectStatus) =>
    preparing(p) ? (
      <div key={p.source} aria-disabled="true" className="mb-0.5 flex flex-col gap-1.5 rounded-md px-2.5 py-2">
        <span className="truncate font-medium text-faint">{p.name}</span>
        <Bar ratio={p.task?.progression ?? 0} label="Préparation" />
      </div>
    ) : (
      <div key={p.source} className={`group mb-0.5 flex items-center rounded-md ${selected === p.source ? "bg-hover" : "hover:bg-hover"}`}>
        <button onClick={() => open(p)} aria-current={selected === p.source} className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-2 text-left">
          <span className={`truncate font-medium ${p.ready ? "" : "text-faint"}`}>{p.name}</span>
          {!p.ready && <span className="ml-auto h-2 w-2 shrink-0 rounded-full bg-accent" title="Échec de la préparation" />}
        </button>
        {p.ready && !p.task && (p.done || p.final) && (
          <button
            className="btn btn-icon mr-1 shrink-0 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
            aria-label={p.done ? "Remettre en cours" : "Valider"}
            title={p.done ? "Remettre en cours" : "Valider"}
            onClick={() => validate(p, !p.done)}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={p.done ? "M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11" : "M20 6 9 17l-5-5"} />
            </svg>
          </button>
        )}
      </div>
    );

  return (
    <div className="flex h-full bg-bg text-ink">
      {listOpen && (
        <aside aria-label="Vidéos" className="flex w-60 shrink-0 flex-col border-r border-line bg-sunken">
          <div className="drag flex h-11 items-end justify-between px-3 pb-2">
            <span className="pl-16 font-semibold">Vidéos</span>
            <span className="flex items-center">
              <Exports projects={projects} since={SESSION} onOpen={open} />
              <button className={`btn btn-icon ${settings ? "text-ink" : ""}`} aria-label="Réglages" aria-pressed={settings} title="Réglages" onClick={() => setSettings((v) => !v)}>
                {GEAR}
              </button>
            </span>
          </div>
          <div className="flex-1 overflow-y-auto px-2 pb-2">
            {ordered.filter((p) => !p.done).map(row)}
            {done.length > 0 && (
              <>
                <h2 className="m-0 mt-4 mb-1 px-2.5 text-xs font-semibold tracking-wide text-muted uppercase">Terminées</h2>
                {done.map(row)}
              </>
            )}
          </div>
        </aside>
      )}

      <main className="min-w-0 flex-1">
        {settings && <SettingsView />}
        <div className={settings ? "hidden" : "h-full"}>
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
        </div>
      </main>
    </div>
  );
}
