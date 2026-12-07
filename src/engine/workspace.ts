import { reference, type Reference } from "../core/learning";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from "node:path";
import { Look, parseProject, type Project } from "../core/project";
import { publicationMarkdown } from "../core/publication";
import { parseRevue, type Revue } from "../core/revue";

const VIDEO_EXT = new Set([".mp4", ".mov", ".m4v", ".mkv", ".webm"]);
const FINAL = "_final";
const INBOX = "_inbox";
const DONE = "_final";
/** Une vidéo d'inbox/ inchangée depuis ce délai a fini d'être copiée (ms). */
const SETTLED = 5000;

/**
 * Réglages de l'app, dans ~/.config/rushcut/config.json (l'app et la ligne de commande les partagent) :
 * le look de toutes les vidéos (cinéma par défaut), et deux dossiers :
 * - le dossier des projets (défaut ~/Desktop/montage) : un dossier par projet, déplaçable tel quel (ADR 0017) :
 *   <projet>/<vidéo originale>   <projet>/<vidéo>_final.mp4   <projet>/rushcut/ (projet.json, cache/) ;
 * - l'inbox, où l'on dépose les vidéos (défaut <dossier des projets>/_inbox, en tête dans le Finder).
 * RUSHCUT_DIR impose le dossier des projets et ignore la configuration (tests).
 * Tous les chemins d'un projet se déduisent de sa vidéo originale, qui est à la racine de son dossier.
 */
export interface Config {
  dossier: string;
  inbox: string;
  look: Look;
}
const configFile = () => join(homedir(), ".config", "rushcut", "config.json");

export function config(): Config {
  if (process.env.RUSHCUT_DIR) return { dossier: process.env.RUSHCUT_DIR, inbox: join(process.env.RUSHCUT_DIR, INBOX), look: "cinema" };
  let c: Partial<Config> = {};
  try {
    c = JSON.parse(readFileSync(configFile(), "utf8"));
  } catch {
    // Pas encore de configuration : valeurs par défaut.
  }
  const dossier = c.dossier ?? join(homedir(), "Desktop", "montage");
  const look = Look.safeParse(c.look);
  return { dossier, inbox: c.inbox ?? join(dossier, INBOX), look: look.success ? look.data : "cinema" };
}

export function setConfig(f: Partial<Config>): Config {
  const next = { ...config(), ...f };
  mkdirSync(dirname(configFile()), { recursive: true });
  writeFileSync(configFile(), JSON.stringify(next, null, 2) + "\n");
  return next;
}

export const workspaceDir = () => config().dossier;
export const inboxDir = () => config().inbox;

export const projectRoot = (source: string) => dirname(source);
/** Dossier système du projet : projet.json et ce qui ne se régénère pas. */
export const projectDir = (source: string) => join(projectRoot(source), "rushcut");
/** Ce qui se régénère (son extrait, source améliorée, montage de l'aperçu) : supprimable. */
export const cacheDir = (source: string) => join(projectDir(source), "cache");
/** Fichiers temporaires d'un traitement, effacés après usage. */
export const workDir = (source: string) => join(cacheDir(source), "travail");
export const audioFile = (source: string) => join(cacheDir(source), "audio.wav");
export const projectFile = (source: string) => join(projectDir(source), "projet.json");
export const outputFile = (source: string) => join(projectRoot(source), `${basename(source, extname(source))}${FINAL}.mp4`);
/** Exports d'avant le dernier, gardés jusqu'à la validation (un fichier par export, nommé d'après sa date). */
export const versionsDir = (source: string) => join(projectDir(source), "versions");

/** Range l'export actuel parmi les versions, avant qu'un nouvel export le remplace. */
export function archiveOutput(source: string): void {
  const out = outputFile(source);
  if (!existsSync(out)) return;
  mkdirSync(versionsDir(source), { recursive: true });
  const stamp = statSync(out).mtime.toISOString().replace(/[:.]/g, "-");
  renameSync(out, join(versionsDir(source), `${stamp}.mp4`));
}

/** Versions gardées, de la plus récente à la plus ancienne. */
export function outputVersions(source: string): { file: string; date: string }[] {
  const dir = versionsDir(source);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".mp4"))
    .map((f) => ({ file: join(dir, f), date: statSync(join(dir, f)).mtime.toISOString() }))
    .sort((a, b) => b.date.localeCompare(a.date));
}

export interface VideoEntry {
  id: string;
  source: string;
  name: string;
  status: "brut" | "prêt" | "rendu";
  /** Validé : rangé dans _final/. */
  done: boolean;
}

/** Vidéo originale d'un dossier de projet : la vidéo de sa racine qui n'est pas un export. */
export function originalIn(root: string): string | null {
  const name = readdirSync(root).find((f) => VIDEO_EXT.has(extname(f).toLowerCase()) && !basename(f, extname(f)).endsWith(FINAL) && !f.startsWith("."));
  return name ? join(root, name) : null;
}

/** Projets validés : rangés, dossier entier, dans _final/ du dossier des projets. */
export const doneDir = () => join(workspaceDir(), DONE);

/** Vidéo originale d'un projet désigné par son nom, son dossier ou sa vidéo. */
export function findSource(arg: string): string {
  for (const p of [resolve(arg), join(workspaceDir(), arg), join(doneDir(), arg)]) {
    if (!existsSync(p)) continue;
    if (statSync(p).isFile()) return p;
    const s = originalIn(p);
    if (s) return s;
  }
  throw new Error(`Projet introuvable : ${arg}`);
}

/** Projets : dossiers qui contiennent rushcut/, à la racine du dossier des projets (en cours) et dans _final/ (validés). */
export function listVideos(): VideoEntry[] {
  mkdirSync(workspaceDir(), { recursive: true });
  mkdirSync(inboxDir(), { recursive: true });
  const found: { source: string; mtime: number; done: boolean }[] = [];
  for (const [dir, done] of [[workspaceDir(), false], [doneDir(), true]] as const) {
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir)) {
      const root = join(dir, name);
      if (name.startsWith(".") || root === inboxDir() || !existsSync(join(root, "rushcut"))) continue;
      const source = originalIn(root);
      if (source) found.push({ source, mtime: statSync(source).mtimeMs, done });
    }
  }
  return found
    .sort((a, b) => b.mtime - a.mtime)
    .map(({ source, done }) => ({
      id: basename(projectRoot(source)),
      source,
      name: basename(projectRoot(source)),
      status: existsSync(outputFile(source)) ? "rendu" : existsSync(projectFile(source)) ? "prêt" : "brut",
      done,
    }));
}

/** Déplace tout le dossier d'un projet dans `to` (nom libre trouvé au besoin) ; renvoie le nouveau chemin de sa vidéo. */
function moveProject(source: string, to: string): string {
  const name = basename(projectRoot(source));
  mkdirSync(to, { recursive: true });
  let root = join(to, name);
  for (let i = 2; existsSync(root); i++) root = join(to, `${name} ${i}`);
  renameSync(projectRoot(source), root);
  return join(root, basename(source));
}

/**
 * Valide un projet exporté : son dossier part dans _final/. `version` : une version plus ancienne, qui
 * reprend la place du dernier export. Les autres versions ne servent plus : supprimées (place disque).
 */
export function validateProject(source: string, version?: string): string {
  if (version && version !== outputFile(source)) {
    if (!existsSync(version) || !version.startsWith(versionsDir(source))) throw new Error("Version introuvable");
    renameSync(version, outputFile(source));
  }
  if (!existsSync(outputFile(source))) throw new Error("Pas encore exporté : rien à valider");
  rmSync(versionsDir(source), { recursive: true, force: true });
  return moveProject(source, doneDir());
}

/** Remet un projet validé en cours : son dossier revient à la racine. */
export function reopenProject(source: string): string {
  return moveProject(source, workspaceDir());
}

/** Vidéos déposées dans inbox/, copiées ou en cours de copie. */
export function inboxVideos(): string[] {
  if (!existsSync(inboxDir())) return [];
  return readdirSync(inboxDir())
    .filter((f) => !f.startsWith(".") && VIDEO_EXT.has(extname(f).toLowerCase()))
    .map((f) => join(inboxDir(), f))
    .filter((f) => statSync(f).isFile());
}

/** Importe les vidéos d'inbox/ dont la copie est finie. */
export function importInbox(now = Date.now()): string[] {
  return inboxVideos()
    .filter((f) => now - statSync(f).mtimeMs > SETTLED)
    .map(importVideo);
}

/** Déplace une vidéo dans un nouveau dossier de projet (nommé d'après elle) ; renvoie son nouveau chemin. */
export function importVideo(file: string): string {
  const stem = basename(file, extname(file));
  let root = join(workspaceDir(), stem);
  for (let i = 2; existsSync(root); i++) root = join(workspaceDir(), `${stem} ${i}`);
  mkdirSync(join(root, "rushcut"), { recursive: true });
  const source = join(root, basename(file));
  try {
    renameSync(file, source);
  } catch (e) {
    // Inbox sur un autre disque : copie puis suppression.
    if ((e as NodeJS.ErrnoException).code !== "EXDEV") throw e;
    copyFileSync(file, source);
    rmSync(file);
  }
  return source;
}

/** Sur disque, les chemins sont relatifs au dossier du projet ; en mémoire, absolus. */
export function readProject(file: string): Project {
  const root = dirname(dirname(file));
  const p = parseProject(JSON.parse(readFileSync(file, "utf8")));
  const abs = (f: string) => (isAbsolute(f) ? f : join(root, f));
  return { ...p, source: abs(p.source) };
}

export function loadProject(source: string): Project {
  return readProject(projectFile(source));
}

export function saveProject(project: Project): void {
  const root = projectRoot(project.source);
  const rel = (f: string) => relative(root, f);
  const onDisk = { ...project, source: rel(project.source) };
  mkdirSync(projectDir(project.source), { recursive: true });
  writeFileSync(projectFile(project.source), JSON.stringify(onDisk, null, 2) + "\n");
}

/** Photo des décisions de la passe Claude (core/learning.ts), à côté du projet. */
export function referenceFile(source: string): string {
  return join(projectDir(source), "reference.json");
}

export function saveReference(project: Project, montage: string): void {
  writeFileSync(referenceFile(project.source), JSON.stringify(reference(project, montage), null, 2));
}

export function loadReference(source: string): Reference | null {
  const f = referenceFile(source);
  return existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as Reference) : null;
}

/** Notes de revue et publication (ADR 0025) : à côté de projet.json, sans jamais le toucher. */
export const revueFile = (source: string) => join(projectDir(source), "revue.json");

export function loadRevue(source: string): Revue {
  const f = revueFile(source);
  return parseRevue(existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : undefined);
}

/** Copie lisible de la publication, à côté du _final.mp4 (part avec lui dans _final/) ; réécrite, jamais relue. */
export const publicationFile = (source: string) => join(projectRoot(source), "publication.md");

export function saveRevue(source: string, revue: Revue): void {
  mkdirSync(projectDir(source), { recursive: true });
  writeFileSync(revueFile(source), JSON.stringify(revue, null, 2) + "\n");
  if (revue.publication) writeFileSync(publicationFile(source), publicationMarkdown(revue.publication));
  else rmSync(publicationFile(source), { force: true });
}
