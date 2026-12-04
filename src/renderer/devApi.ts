/**
 * Mode développement dans un navigateur (sans Electron) : simule window.rushcut avec un projet d'exemple
 * (dev-public/dev-fixture.json, hors git) pour travailler l'interface. Sans effet dans l'app.
 */
import type { RushcutApi } from "../main/api";
import type { ProjectStatus } from "../engine/pipeline";
import { parseProject, type Look, type Project } from "../core/project";
import { FPS } from "../core/style";
import { montageKey, segments } from "../core/timeline";

if (!("rushcut" in window)) {
  const fixture = fetch("/dev-fixture.json").then((r) => r.json()).then(parseProject);
  const noop = () => () => {};
  let devConfig = { dossier: "~/Desktop/montage", inbox: "~/Desktop/montage/_inbox", look: "cinema" as const as Look };
  // États simulés : le projet d'exemple, une vidéo en préparation, un export qui avance.
  let projects: ProjectStatus[] = [];
  const listeners = new Set<(s: ProjectStatus[]) => void>();
  const emit = () => listeners.forEach((cb) => cb(projects));
  const task = (tache: "preparation" | "export", progression: number) => ({ tache, progression, etape: "", pid: 0, debut: "" });
  const tick = (source: string) => {
    const timer = setInterval(() => {
      projects = projects.map((p) => {
        if (p.source !== source || !p.task) return p;
        const progression = p.task.progression + 0.02;
        if (progression < 1) return { ...p, task: { ...p.task, progression } };
        clearInterval(timer);
        return p.task.tache === "export" ? { ...p, task: null, final: { file: "/dev/final.mp4", date: new Date().toISOString(), versions: [] } } : { ...p, task: null, ready: true };
      });
      emit();
    }, 300);
  };
  const ready = fixture.then((p) => {
    projects = [
      { name: "nouvelle-video", source: "/dev/nouvelle.mp4", ready: false, done: false, task: task("preparation", 0.1), final: null, hook: "", wide: false, edited: null },
      { name: "20261130-DgW9pcxiF9t", source: p.source, ready: true, done: false, task: null, final: null, hook: p.hook.trim(), wide: false, edited: null },
      { name: "IMG_1443", source: "/dev/IMG_1443.mp4", ready: true, done: false, task: null, final: { file: "/dev/final.mp4", date: new Date().toISOString(), versions: [{ file: "/dev/v2.mp4", date: new Date(Date.now() - 3600e3).toISOString() }, { file: "/dev/v1.mp4", date: new Date(Date.now() - 86400e3).toISOString() }] }, hook: "Le flow, c'est une échelle", wide: false, edited: null },
      { name: "IMG_1421", source: "/dev/IMG_1421.mp4", ready: false, done: false, task: { ...task("preparation", 0.3), erreur: "whisper introuvable" }, final: null, hook: "", wide: false, edited: null },
      { name: "IMG_1300", source: "/dev/IMG_1300.mp4", ready: true, done: true, task: null, final: { file: "/dev/final.mp4", date: new Date().toISOString(), versions: [] }, hook: "Une vidéo terminée", wide: false, edited: null },
    ];
    tick("/dev/nouvelle.mp4");
  });
  const api: RushcutApi = {
    status: async () => (await ready, projects),
    onStatus: (cb) => (listeners.add(cb), () => listeners.delete(cb)),
    config: async () => devConfig,
    setLook: async (look) => (devConfig = { ...devConfig, look }),
    chooseFolder: async () => devConfig,
    exportVideo: async (p: Project) => {
      projects = projects.map((x) => (x.source === p.source ? { ...x, task: task("export", 0) } : x));
      emit();
      tick(p.source);
    },
    retryExport: async () => {},
    validate: async (source, done) => {
      projects = projects.map((x) => (x.source === source ? { ...x, done } : x));
      emit();
      return source;
    },
    cancel: async (source) => {
      projects = projects.map((x) => (x.source === source ? { ...x, task: null } : x));
      emit();
    },
    mediaUrl: async () => "/montage.mp4",
    waveform: async (_s, _f, _t, n) => Array.from({ length: n }, (_, i) => 0.15 + Math.abs(Math.sin(i * 0.7) * Math.cos(i * 0.13)) * 0.85),
    prepare: async () => {},
    load: async (source) => (source === (await fixture).source ? fixture : null),
    save: async () => {},
    reveal: async () => {},
    openWorkspace: async () => {},
    montage: async (p: Project) => ({ key: montageKey(p.source, segments(p), FPS), url: "/montage.mp4" }),
    // Mode développement : Claude n'est pas appelé ; une demande sur une sélection la met en mot clé.
    askClaude: async (_p: Project, _m: string, sel: [number, number] | null) => ({
      reply: "(mode développement)",
      ops: sel ? [{ op: "mot_cle" as const, de: sel[0], a: sel[1], oui: true }] : [],
    }),
    stopClaude: async () => {},
    onProjectChanged: noop,
    onOpenVideo: noop,
  };
  (window as unknown as { rushcut: RushcutApi }).rushcut = api;
}
