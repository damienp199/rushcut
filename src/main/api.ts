import type { Project } from "../core/project";
import type { ChatAnswer, ChatTurn } from "./claude";
import type { ProjectStatus } from "../engine/pipeline";
import type { Folders } from "../engine/workspace";

/** API exposée à l'interface par le preload (window.rushcut). */
export interface RushcutApi {
  /** Projets du dossier, avec leur tâche en cours et leur dernier export. */
  status(): Promise<ProjectStatus[]>;
  onStatus(cb: (status: ProjectStatus[]) => void): () => void;
  folders(): Promise<Folders>;
  /** Choisit le dossier des projets ou l'inbox (sélecteur du système). */
  chooseFolder(kind: keyof Folders): Promise<Folders>;
  /** URL http locale d'une vidéo (pour l'aperçu Remotion). */
  mediaUrl(path: string): Promise<string>;
  /** Forme d'onde d'un passage de la source : n crêtes entre 0 et 1. */
  waveform(source: string, from: number, to: number, n: number): Promise<number[]>;
  /** Relance la préparation (après un échec). */
  prepare(source: string): Promise<void>;
  load(source: string): Promise<Project | null>;
  save(project: Project): Promise<void>;
  /** Enregistre le projet et lance son export ; la progression arrive par onStatus. */
  exportVideo(project: Project): Promise<void>;
  /** Relance l'export enregistré d'un projet (après un échec). */
  retryExport(source: string): Promise<void>;
  /** Annule la tâche en cours d'un projet. */
  cancel(source: string): Promise<void>;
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
}
