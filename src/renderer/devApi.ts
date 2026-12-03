/**
 * Mode développement dans un navigateur (sans Electron) : simule window.rushcut avec un projet d'exemple
 * (dev-public/dev-fixture.json, hors git) pour travailler l'interface. Sans effet dans l'app.
 */
import type { RushcutApi } from "../main/api";
import { parseProject, playbackSource, type Project } from "../core/project";
import { FPS } from "../core/style";
import { montageKey, segments } from "../core/timeline";

if (!("rushcut" in window)) {
  const fixture = fetch("/dev-fixture.json").then((r) => r.json()).then(parseProject);
  const noop = () => () => {};
  const api: RushcutApi = {
    listVideos: async () => {
      const p = await fixture;
      return [{ id: "dev", source: p.source, name: "client/20261130-DgW9pcxiF9t.mp4", status: "prêt" }];
    },
    mediaUrl: async () => "/montage.mp4",
    waveform: async (_s, _f, _t, n) => Array.from({ length: n }, (_, i) => 0.15 + Math.abs(Math.sin(i * 0.7) * Math.cos(i * 0.13)) * 0.85),
    prepare: async () => fixture,
    load: async () => fixture,
    save: async () => {},
    render: async () => ({ output: "/dev/rendu.mp4", issues: [] }),
    reveal: async () => {},
    openWorkspace: async () => {},
    enhance: async (p: Project) => p,
    montage: async (p: Project) => ({ key: montageKey(playbackSource(p), segments(p), FPS), url: "/montage.mp4" }),
    autoEdit: async (p: Project) => p,
    // Mode développement : Claude n'est pas appelé ; une demande sur une sélection la met en mot clé.
    askClaude: async (_p: Project, _m: string, sel: [number, number] | null) => ({
      reply: "(mode développement)",
      ops: sel ? [{ op: "mot_cle" as const, de: sel[0], a: sel[1], oui: true }] : [],
    }),
    onProjectChanged: noop,
    onPrepareStep: noop,
    onRenderProgress: noop,
  };
  (window as unknown as { rushcut: RushcutApi }).rushcut = api;
}
