import { existsSync, statSync } from "node:fs";
import { clearDone, clearNotes, exportPassages } from "../core/revue";
import { outputSize } from "../core/style";
import { autoEdit } from "./autoedit";
import { note } from "./journal";
import { modelPath, vadModelPath } from "./config";
import { prepare } from "./prepare";
import { generatePublication } from "./publication";
import { render, type RenderResult } from "./render";
import { Busy, cancelTask, importLock, readTask, running, runTask, type Task } from "./tasks";
import { importInbox, inboxVideos, listVideos, loadProject, loadRevue, outputFile, outputVersions, projectDir, projectFile, reopenProject, saveRevue, validateProject } from "./workspace";

/**
 * Les actions du pipeline, telles que l'app et la ligne de commande les lancent (ADR 0018) : chacune tourne
 * comme une tâche (rushcut/tache.json), donc visible de partout et jamais lancée deux fois sur un projet.
 */

/** Part de la préparation atteinte au début de chaque étape (estimée : transcription et passe Claude dominent). */
const PREPARE_WEIGHTS: Record<string, number> = {
  "Analyse de la vidéo": 0,
  "Extraction du son": 0.01,
  Transcription: 0.04,
  "Alignement précis des mots": 0.4,
  "Détection des blancs": 0.52,
  "Récupération des passages non transcrits": 0.56,
  Raccords: 0.66,
  Prêt: 0.68,
};

/** Transcription, alignement, blancs, puis passe Claude. L'image et le son ne sont finis qu'à l'export. */
export async function prepareProject(source: string, repoRoot: string): Promise<void> {
  await runTask(source, "preparation", async (progress) => {
    const p = await prepare(source, {
      model: modelPath(repoRoot),
      repoRoot,
      vadModel: vadModelPath(repoRoot),
      onStep: (s) => progress(PREPARE_WEIGHTS[s] ?? 0, s),
    });
    progress(0.7, "Montage par Claude");
    // Sans Claude, le montage reste utilisable (sous-titres par la règle des N mots).
    await autoEdit(p, repoRoot).catch((e) => note(`Passe Claude échouée, montage par défaut : ${e instanceof Error ? e.message : e}`));
  }, repoRoot);
}

/**
 * projet.json enregistré → <vidéo>_final.mp4. Le texte est alors définitif : Claude prépare la publication en même
 * temps que le rendu, si elle n'existe pas encore (ADR 0025) ; un échec ne bloque pas l'export.
 * Les notes faites ont été traitées par ce montage : retirées. Ses passages gardés sont rangés avec la revue : les
 * notes prises sur cet export s'y placent même si le montage est retouché ensuite.
 */
export async function exportProject(source: string, repoRoot: string): Promise<RenderResult> {
  return runTask(source, "export", async (progress) => {
    const p = loadProject(source);
    const publication = loadRevue(source).publication
      ? Promise.resolve(null)
      : generatePublication(p, repoRoot).catch((e) => (note(`Publication échouée : ${e instanceof Error ? e.message : e}`), null));
    const out = await render(p, repoRoot, (r) => progress(r, "Rendu"));
    const generated = await publication;
    const revue = loadRevue(source);
    saveRevue(source, { ...clearDone(revue.publication || !generated ? revue : { ...revue, publication: generated }), exporte: exportPassages(p) });
    return out;
  }, repoRoot);
}

/**
 * (Re)génère la publication, même si elle existe déjà : de nouvelles propositions après une grosse retouche.
 * Un échec ne laisse pas d'erreur sur le projet (la vidéo n'est pas en échec) : la revue propose de réessayer.
 */
export async function publishProject(source: string, repoRoot: string): Promise<void> {
  try {
    await runTask(source, "publication", async (progress) => {
      progress(0.1, "Publication par Claude");
      const publication = await generatePublication(loadProject(source), repoRoot);
      saveRevue(source, { ...loadRevue(source), publication });
    }, repoRoot);
  } catch (e) {
    if (!(e instanceof Busy)) cancelTask(source);
    throw e;
  }
}

/**
 * Importe les vidéos d'inbox/ (en attendant la fin de leur copie), puis prépare, une à une, chaque projet pas
 * encore prêt (dont ceux qu'une préparation interrompue a laissés). Renvoie les projets préparés.
 */
export async function importAll(repoRoot: string, log: (s: string) => void = () => {}): Promise<string[]> {
  const release = importLock();
  if (!release) {
    log("import déjà en cours");
    return [];
  }
  try {
    return await importLoop(repoRoot, log);
  } finally {
    release();
  }
}

async function importLoop(repoRoot: string, log: (s: string) => void): Promise<string[]> {
  const done: string[] = [];
  for (;;) {
    const imported = importInbox();
    for (const s of imported) log(`importé : ${s}`);
    const todo = listVideos().find((v) => {
      const t = readTask(v.source);
      // projet.json s'écrit avant la passe Claude et l'amélioration : seule la tâche dit si la préparation est finie.
      const pending = t?.tache === "preparation" ? t.erreur === "Interrompu" : !t && !existsSync(projectFile(v.source));
      return pending && !done.includes(v.source);
    });
    if (todo) {
      log(`préparation : ${todo.name}`);
      try {
        await prepareProject(todo.source, repoRoot);
      } catch (e) {
        log(`échec : ${todo.name} : ${e instanceof Error ? e.message : e}`);
      }
      done.push(todo.source);
      continue;
    }
    // Copie encore en cours dans inbox/ : on attend qu'elle finisse.
    if (inboxVideos().length === 0) return done;
    await new Promise((r) => setTimeout(r, 2000));
  }
}

/** État d'un projet, tel que l'app l'affiche et que `rushcut status` le donne. */
export interface ProjectStatus {
  name: string;
  source: string;
  /** Préparation finie (projet.json écrit, plus de tâche de préparation) : le projet s'ouvre. */
  ready: boolean;
  /** Validé : dossier rangé dans _final/, section Terminées. */
  done: boolean;
  task: Task | null;
  /** Dernier export, et les exports d'avant (du plus récent au plus ancien), gardés jusqu'à la validation. */
  final: { file: string; date: string; versions: { file: string; date: string }[] } | null;
  /** Accroche du projet (titre affiché), vide s'il n'en a pas encore. */
  hook: string;
  /** Sortie en paysage (16:9) plutôt qu'en portrait. */
  wide: boolean;
  /** Dernière modification du montage (projet.json) : un export plus ancien ne correspond plus. */
  edited: string | null;
}

export function status(): ProjectStatus[] {
  return listVideos().map((v) => {
    const task = readTask(v.source);
    const out = outputFile(v.source);
    const file = projectFile(v.source);
    let hook = "";
    let wide = false;
    try {
      const p = loadProject(v.source);
      hook = p.hook.trim();
      const size = outputSize(p);
      wide = size.width > size.height;
    } catch {
      // Pas encore de projet (préparation) ou fichier en cours d'écriture : titre = nom du fichier.
    }
    return {
      name: v.name,
      source: v.source,
      ready: existsSync(projectFile(v.source)) && task?.tache !== "preparation",
      done: v.done,
      task,
      final: existsSync(out) ? { file: out, date: statSync(out).mtime.toISOString(), versions: outputVersions(v.source) } : null,
      hook,
      wide,
      edited: existsSync(file) ? statSync(file).mtime.toISOString() : null,
    };
  });
}

/**
 * Valide un projet exporté (dossier rangé dans _final/), ou le remet en cours ; jamais pendant une tâche.
 * `version` : c'est cet export plus ancien qu'on garde.
 */
export function validate(source: string, done = true, version?: string): string {
  if (running(readTask(source))) throw new Error("Une tâche tourne sur ce projet");
  if (!done) return reopenProject(source);
  const moved = validateProject(source, version);
  // La vidéo terminée ne garde pas de note ; sa publication part avec elle.
  saveRevue(moved, clearNotes(loadRevue(moved)));
  return moved;
}
