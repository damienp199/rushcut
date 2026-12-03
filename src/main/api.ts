import type { Project } from "../core/project";
import type { ChatAnswer, ChatTurn } from "./claude";
import type { RenderResult } from "../engine/render";
import type { VideoEntry } from "../engine/workspace";

/** API exposée à l'interface par le preload (window.rushcut). */
export interface RushcutApi {
  listVideos(): Promise<VideoEntry[]>;
  /** URL http locale d'une vidéo (pour l'aperçu Remotion). */
  mediaUrl(path: string): Promise<string>;
  /** Forme d'onde d'un passage de la source : n crêtes entre 0 et 1. */
  waveform(source: string, from: number, to: number, n: number): Promise<number[]>;
  prepare(source: string): Promise<Project>;
  load(source: string): Promise<Project | null>;
  save(project: Project): Promise<void>;
  render(project: Project): Promise<RenderResult>;
  /** Regénère la source améliorée (après un changement de look). */
  enhance(project: Project): Promise<Project>;
  /** Assemble (ou réutilise) le montage continu ; renvoie sa clé et son URL pour l'aperçu. */
  montage(project: Project): Promise<{ key: string; url: string }>;
  /** Relance la passe de montage Claude (densité, durée cible du projet). */
  autoEdit(project: Project): Promise<Project>;
  reveal(path: string): Promise<void>;
  openWorkspace(): Promise<void>;
  /** Chat : Claude voit les briques et la sélection, et renvoie des opérations à appliquer. */
  askClaude(project: Project, message: string, sel: [number, number] | null, history: ChatTurn[]): Promise<ChatAnswer>;
  /** Le projet ouvert a été modifié hors de l'app (par Claude). */
  onProjectChanged(cb: (project: Project) => void): () => void;
  onPrepareStep(cb: (step: string) => void): () => void;
  onRenderProgress(cb: (ratio: number) => void): () => void;
}
