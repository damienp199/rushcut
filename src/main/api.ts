import type { Project } from "../core/project";
import type { ChatAnswer, ChatTurn } from "./claude";
import type { ProjectStatus } from "../engine/pipeline";
import type { Config } from "../engine/workspace";
import type { Look } from "../core/project";
import type { Revue } from "../core/revue";

/** API exposée à l'interface par le preload (window.rushcut). */
export interface RushcutApi {
  /** Projets du dossier, avec leur tâche en cours et leur dernier export. */
  status(): Promise<ProjectStatus[]>;
  onStatus(cb: (status: ProjectStatus[]) => void): () => void;
  /** Réglages de l'app : dossiers, look. */
  config(): Promise<Config>;
  setLook(look: Look): Promise<Config>;
  /** Choisit le dossier des projets ou l'inbox (sélecteur du système). */
  chooseFolder(kind: "dossier" | "inbox"): Promise<Config>;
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
  /**
   * Valide un projet exporté (rangé dans _final/) ou le remet en cours ; renvoie le nouveau chemin de sa vidéo.
   * `version` : valider cet export plus ancien plutôt que le dernier ; les autres sont supprimés.
   */
  validate(source: string, done: boolean, version?: string): Promise<string>;
  /** Notes de revue et publication du projet (rushcut/revue.json), vides s'il n'y en a pas. */
  loadRevue(source: string): Promise<Revue>;
  /** Enregistre la revue (et publication.md) ; ne touche pas au montage, la vidéo reste à valider. */
  saveRevue(source: string, revue: Revue): Promise<void>;
  /** (Re)génère la publication, comme une tâche : progression par onStatus, annulation par cancel. */
  publish(source: string): Promise<void>;
  /** Annule la tâche en cours d'un projet. */
  cancel(source: string): Promise<void>;
  /** Assemble (ou réutilise) le montage continu ; renvoie sa clé et son URL pour l'aperçu. */
  montage(project: Project): Promise<{ key: string; url: string }>;
  reveal(path: string): Promise<void>;
  openWorkspace(): Promise<void>;
  /** Chat : Claude voit les briques, la sélection et la note de revue ouverte, et renvoie des opérations à appliquer. */
  askClaude(project: Project, message: string, sel: [number, number] | null, note: string | null, history: ChatTurn[]): Promise<ChatAnswer>;
  /** Interrompt la demande à Claude en cours. */
  stopClaude(): Promise<void>;
  /** Ouvrir une vidéo (clic sur la notification de fin d'export). */
  onOpenVideo(cb: (source: string) => void): () => void;
  /** Le projet ouvert a été modifié hors de l'app (par Claude). */
  onProjectChanged(cb: (project: Project) => void): () => void;
}
