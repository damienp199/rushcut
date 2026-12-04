/** Ce qu'une vidéo attend : de quoi choisir la vue qui s'ouvre et l'icône d'état. */
export type VideoState = "preparation" | "echec" | "export" | "a-monter" | "a-valider" | "terminee";

/** Ce qu'il faut savoir d'un projet pour son état (sous-ensemble de engine/pipeline ProjectStatus). */
export interface StateInput {
  ready: boolean;
  done: boolean;
  task: { tache: string; erreur?: string } | null;
  final: { date: string } | null;
  /** Dernière modification du montage (projet.json). */
  edited: string | null;
}

export function videoState(p: StateInput): VideoState {
  if (p.task?.erreur) return "echec";
  if (!p.ready) return "preparation";
  if (p.task?.tache === "export") return "export";
  if (p.done) return "terminee";
  // À valider seulement si l'export est plus récent que la dernière retouche du montage.
  if (p.final && (!p.edited || Date.parse(p.final.date) >= Date.parse(p.edited))) return "a-valider";
  return "a-monter";
}
