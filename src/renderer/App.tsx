import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { Project } from "../core/project";
import { videoState } from "../core/videostate";
import type { ProjectStatus } from "../engine/pipeline";
import { Bar } from "./Activity";
import { Editor } from "./Editor";
import { Review } from "./Review";
import { SettingsView } from "./SettingsView";
import { VideoNav, VideoPalette, videoTitle } from "./Videos";

const api = window.rushcut;

/**
 * Un seul écran, sans liste à côté : la vidéo ouverte, dans la vue qui convient à son état (montage, revue de
 * l'export, préparation, échec). Les autres vidéos sont dans la palette (⌘O, ou clic sur le titre) ; sans vidéo
 * ouverte, la palette reste affichée. L'état vient du disque (ADR 0018).
 */
export function App() {
  const [projects, setProjects] = useState<ProjectStatus[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [project, setProject] = useState<Project | null>(null);
  /** La vidéo ouverte s'affiche en revue de son export plutôt qu'en montage. */
  const [review, setReview] = useState(false);
  const [palette, setPalette] = useState(false);
  const [settings, setSettings] = useState(false);

  useEffect(() => {
    api.status().then(setProjects);
    return api.onStatus(setProjects);
  }, []);
  const current = projects.find((p) => p.source === selected) ?? null;

  // Seul le dernier clic compte (un chargement plus lent ne remplace pas un choix plus récent).
  const latest = useRef<string | null>(null);
  const open = useCallback(async (p: ProjectStatus, edit = false) => {
    latest.current = p.source;
    setPalette(false);
    setSettings(false);
    const s = videoState(p);
    const inReview = !edit && (s === "a-valider" || s === "terminee");
    const loaded = p.ready && !inReview ? await api.load(p.source) : null;
    if (latest.current !== p.source) return;
    // Retoucher : le montage est rouvert, donc l'export ne lui correspond plus ; la vidéo repasse à monter.
    if (edit && loaded) await api.save(loaded);
    setSelected(p.source);
    setReview(inReview);
    setProject(loaded);
  }, []);
  // Préparation terminée sur la vidéo affichée : elle s'ouvre.
  useEffect(() => {
    if (current?.ready && !project && !review) open(current);
  }, [current?.ready]);
  // Clic sur la notification de fin d'export : la revue de cette vidéo.
  const projectsRef = useRef(projects);
  projectsRef.current = projects;
  useEffect(
    () =>
      api.onOpenVideo((source) => {
        const p = projectsRef.current.find((x) => x.source === source);
        if (p) open(p);
      }),
    [open],
  );

  // ⌘O : la palette ; Échap ferme les réglages.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.metaKey && e.key.toLowerCase() === "o") {
        e.preventDefault();
        setPalette((v) => !v);
      }
      if (e.key === "Escape" && settings) setSettings(false);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [settings]);

  // Valider range le dossier ailleurs : on retrouve la vidéo à son nouveau chemin. Validée, elle se ferme.
  const validate = async (p: ProjectStatus, done: boolean, version?: string) => {
    const moved = await api.validate(p.source, done, version);
    if (done) {
      latest.current = null;
      setSelected(null);
      setProject(null);
      setReview(false);
      return;
    }
    latest.current = moved;
    setSelected(moved);
    setReview(false);
    setProject(await api.load(moved));
  };

  const nav = <VideoNav projects={projects} current={current} onPalette={() => setPalette(true)} />;
  const showPalette = palette || (!current && !settings);
  /** En-tête des vues autres que le montage (qui a le sien, avec annuler / rétablir). */
  const header = (right?: ReactNode) => (
    <header className="drag flex h-11 shrink-0 items-center gap-3 border-b border-line bg-bar pr-3 pl-[76px]">
      {nav}
      <span className="ml-auto">{right}</span>
    </header>
  );

  return (
    <div className="flex h-full flex-col bg-bg text-ink">
      {settings ? (
        <>
          {header()}
          <div className="min-h-0 flex-1">
            <SettingsView />
          </div>
        </>
      ) : !current ? (
        <>
          {header()}
          <div className="drag flex-1" />
        </>
      ) : review && current.final ? (
        <>
          {header()}
          <Review status={current} onValidate={(done, version) => validate(current, done, version)} onRetouch={() => open(current, true)} />
        </>
      ) : project ? (
        <Editor key={project.source} initial={project} nav={nav} status={current} onReview={() => setReview(true)} />
      ) : current.task?.erreur ? (
        <>
          {header()}
          <div className="drag flex flex-1 flex-col items-center justify-center gap-4">
            <div className="text-[21px] font-semibold">{videoTitle(current)}</div>
            <button onClick={() => api.prepare(current.source)} className="no-drag btn btn-primary">
              Réessayer
            </button>
            <pre className="max-w-xl whitespace-pre-wrap text-xs text-accent">{current.task.erreur}</pre>
          </div>
        </>
      ) : (
        <>
          {header()}
          <div className="drag flex flex-1 flex-col items-center justify-center gap-4">
            <div className="text-[21px] font-semibold">{videoTitle(current)}</div>
            {!current.ready && (
              <div className="w-80">
                <Bar ratio={current.task?.progression ?? 0} label="Préparation" thick />
              </div>
            )}
          </div>
        </>
      )}
      {showPalette && (
        <VideoPalette
          projects={projects}
          current={selected}
          dismissable={!!current}
          onOpen={(p) => open(p)}
          onClose={() => setPalette(false)}
          onSettings={() => (setPalette(false), setSettings(true))}
        />
      )}
    </div>
  );
}
