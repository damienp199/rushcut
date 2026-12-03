import { reference, type Reference } from "../core/learning";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, extname, join, relative, sep } from "node:path";
import { parseProject, type Project } from "../core/project";

const VIDEO_EXT = new Set([".mp4", ".mov", ".m4v", ".mkv", ".webm"]);

/**
 * Dossier de travail : brut/ (vidéos à monter), edit/ (rendus), projets/ (un dossier par vidéo).
 * Par défaut ~/Desktop/montage, ou RUSHCUT_DIR.
 */
export function workspaceDir(): string {
  return process.env.RUSHCUT_DIR ?? join(homedir(), "Desktop", "montage");
}

export const paths = {
  brut: () => join(workspaceDir(), "brut"),
  edit: () => join(workspaceDir(), "edit"),
  projects: () => join(workspaceDir(), "projets"),
};

/** Identifiant stable d'une vidéo : son chemin relatif à brut/, sans extension, « / » → « - ». */
export function videoId(source: string): string {
  const rel = relative(paths.brut(), source);
  return rel.slice(0, rel.length - extname(rel).length).split(sep).join("-");
}

export function projectDir(source: string): string {
  return join(paths.projects(), videoId(source));
}

export function projectFile(source: string): string {
  return join(projectDir(source), "projet.json");
}

export function outputFile(source: string): string {
  return join(paths.edit(), `${videoId(source)}.mp4`);
}

export interface VideoEntry {
  id: string;
  source: string;
  name: string;
  status: "brut" | "prêt" | "rendu";
}

export function listVideos(): VideoEntry[] {
  for (const d of [paths.brut(), paths.edit(), paths.projects()]) mkdirSync(d, { recursive: true });
  const found: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      if (name.startsWith(".")) continue;
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (VIDEO_EXT.has(extname(name).toLowerCase())) found.push(full);
    }
  };
  walk(paths.brut());
  return found
    .map((source) => ({
      id: videoId(source),
      source,
      name: relative(paths.brut(), source),
      status: existsSync(outputFile(source))
        ? ("rendu" as const)
        : existsSync(projectFile(source))
          ? ("prêt" as const)
          : ("brut" as const),
      mtime: statSync(source).mtimeMs,
    }))
    .sort((a, b) => b.mtime - a.mtime)
    .map(({ mtime: _m, ...v }) => v);
}

export function loadProject(source: string): Project {
  return parseProject(JSON.parse(readFileSync(projectFile(source), "utf8")));
}

export function saveProject(project: Project): void {
  mkdirSync(projectDir(project.source), { recursive: true });
  writeFileSync(projectFile(project.source), JSON.stringify(project, null, 2) + "\n");
}

export { basename };

/** Photo des décisions de la passe Claude (core/learning.ts), à côté du projet. */
export function referenceFile(source: string): string {
  return join(projectDir(source), "reference.json");
}

export function saveReference(project: Project): void {
  writeFileSync(referenceFile(project.source), JSON.stringify(reference(project), null, 2));
}

export function loadReference(source: string): Reference | null {
  const f = referenceFile(source);
  return existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as Reference) : null;
}
