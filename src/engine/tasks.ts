import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { killChildren } from "./run";
import { projectDir, workspaceDir } from "./workspace";

/**
 * Tâche longue d'un projet (préparation, export, publication), décrite sur disque dans rushcut/tache.json : l'app, la ligne
 * de commande et Claude voient le même état (ADR 0018). Le fichier sert aussi de verrou ; il disparaît à la fin
 * de la tâche, sauf en cas d'échec où il garde l'erreur jusqu'au prochain lancement.
 */
export type TaskKind = "preparation" | "export" | "publication";
export interface Task {
  tache: TaskKind;
  progression: number;
  etape: string;
  pid: number;
  debut: string;
  erreur?: string;
}

export const taskFile = (source: string) => join(projectDir(source), "tache.json");

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Tâche du projet : en cours, échouée, ou interrompue (processus disparu, présentée comme un échec). */
export function readTask(source: string): Task | null {
  const f = taskFile(source);
  if (!existsSync(f)) return null;
  try {
    const t = JSON.parse(readFileSync(f, "utf8")) as Task;
    if (!t.erreur && !alive(t.pid)) return { ...t, erreur: "Interrompu" };
    return t;
  } catch {
    return null;
  }
}

export const running = (t: Task | null): t is Task => !!t && !t.erreur;

export class Busy extends Error {}

/** Lance une tâche sur un projet ; refuse si une autre y tourne déjà. progress(ratio, étape) met l'état à jour. */
export async function runTask<T>(source: string, tache: TaskKind, fn: (progress: (ratio: number, etape?: string) => void) => Promise<T>): Promise<T> {
  if (running(readTask(source))) throw new Busy(`Déjà en cours : ${readTask(source)!.tache}`);
  const task: Task = { tache, progression: 0, etape: "", pid: process.pid, debut: new Date().toISOString() };
  let last = 0;
  const write = (force = false) => {
    // Au plus une écriture toutes les 300 ms : l'app surveille ce fichier.
    if (!force && Date.now() - last < 300) return;
    last = Date.now();
    writeFileSync(taskFile(source), JSON.stringify(task, null, 2));
  };
  write(true);
  // Annulation (cancelTask, ou Ctrl+C) : on arrête les programmes lancés, et le projet revient à son état d'avant.
  const stop = () => {
    killChildren();
    rmSync(taskFile(source), { force: true });
    process.exit(130);
  };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
  try {
    const result = await fn((ratio, etape) => {
      task.progression = Math.max(task.progression, Math.min(1, ratio));
      const changed = etape !== undefined && etape !== task.etape;
      if (etape !== undefined) task.etape = etape;
      write(changed);
    });
    rmSync(taskFile(source), { force: true });
    return result;
  } catch (e) {
    task.erreur = e instanceof Error ? e.message : String(e);
    write(true);
    throw e;
  } finally {
    process.off("SIGTERM", stop);
    process.off("SIGINT", stop);
  }
}

/** Annule la tâche en cours d'un projet (son processus s'arrête et efface tache.json) ; efface une erreur restante. */
export function cancelTask(source: string): boolean {
  const t = readTask(source);
  if (!t) return false;
  if (running(t)) process.kill(t.pid, "SIGTERM");
  else rmSync(taskFile(source), { force: true });
  return true;
}

/** Un seul import à la fois dans le dossier de travail (l'app et Claude peuvent le lancer en même temps). */
export function importLock(): (() => void) | null {
  const f = join(workspaceDir(), ".import.lock");
  if (existsSync(f)) {
    const pid = Number(readFileSync(f, "utf8"));
    if (alive(pid) && pid !== process.pid) return null;
  }
  writeFileSync(f, String(process.pid));
  return () => rmSync(f, { force: true });
}
