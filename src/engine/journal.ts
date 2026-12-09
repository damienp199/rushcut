import { AsyncLocalStorage } from "node:async_hooks";
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, readdirSync, readFileSync, statfsSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { arch, totalmem } from "node:os";
import { join } from "node:path";
import { withHomebrewPath } from "./run";
import { projectDir } from "./workspace";

/**
 * Journal d'un projet (rushcut/journal.log, ADR 0031) : chaque tâche y écrit la fiche de la machine, puis chaque
 * programme lancé (commande, durée, code, sortie) et les échecs rattrapés. Il sert au diagnostic chez le client
 * (`rushcut diagnostic`), là où on ne peut pas reproduire.
 */
export const journalFile = (source: string) => join(projectDir(source), "journal.log");

/** Au-delà, on ne garde que la fin : les dernières tâches suffisent. */
const MAX_SIZE = 2_000_000;
/** Part gardée de chaque sortie de programme (la fin, où sont les erreurs). */
const MAX_OUTPUT = 100_000;
const HEADER = "\n===== ";

const current = new AsyncLocalStorage<string>();

const time = () => new Date().toISOString();
const tail = (s: string, n: number) => (s.length > n ? `[…${s.length - n} caractères omis]\n${s.slice(-n)}` : s);

/** Écrit dans le journal de la tâche en cours ; sans tâche (app, tests), ne fait rien. */
export function note(text: string): void {
  const f = current.getStore();
  if (!f) return;
  try {
    appendFileSync(f, `[${time()}] ${text.trimEnd()}\n`);
  } catch {
    // Le journal ne doit jamais faire échouer une tâche.
  }
}

/** Un programme lancé, terminé ou non : sa commande (arguments longs abrégés), sa durée, son code, sa sortie. */
export function noteRun(cmd: string, args: string[], ms: number, outcome: string, stdout: string, stderr: string): void {
  if (!current.getStore()) return;
  const shown = args.map((a) => (a.length > 200 ? `${a.slice(0, 200)}…(${a.length} car.)` : a));
  const out = [stdout.trim() && `-- stdout\n${tail(stdout.trim(), MAX_OUTPUT)}`, stderr.trim() && `-- stderr\n${tail(stderr.trim(), MAX_OUTPUT)}`];
  note([`$ ${cmd} ${shown.join(" ")}`, `→ ${outcome} en ${(ms / 1000).toFixed(1)} s`, ...out].filter(Boolean).join("\n"));
}

/** Ouvre le journal du projet pour la durée de fn : en-tête de tâche, fiche machine, puis l'issue de la tâche. */
export async function withJournal<T>(source: string, title: string, repoRoot: string | undefined, fn: () => Promise<T>): Promise<T> {
  const f = journalFile(source);
  try {
    if (existsSync(f) && statSync(f).size > MAX_SIZE) {
      const kept = readFileSync(f, "utf8").slice(-MAX_SIZE / 2);
      writeFileSync(f, kept.slice(Math.max(0, kept.indexOf(HEADER))));
    }
    appendFileSync(f, `${HEADER}${time()} ${title}\n${machine(repoRoot)}\n${"Disque (projet)".padEnd(17)}${free(projectDir(source))}\n`);
  } catch {
    return fn();
  }
  const start = Date.now();
  return current.run(f, async () => {
    // Battement toutes les 30 s : un trou bien plus long, c'est le processus suspendu (Mac en veille).
    let beat = Date.now();
    const heart = setInterval(() => {
      const gap = Date.now() - beat;
      if (gap > 120_000) note(`Pause de ${Math.round(gap / 1000)} s sans activité : Mac en veille ?`);
      beat = Date.now();
    }, 30_000);
    heart.unref();
    try {
      const result = await fn();
      note(`Fin : réussi en ${((Date.now() - start) / 1000).toFixed(0)} s`);
      return result;
    } catch (e) {
      note(`Fin : échec en ${((Date.now() - start) / 1000).toFixed(0)} s\n${e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
      throw e;
    } finally {
      clearInterval(heart);
    }
  });
}

/** Dernière tâche du journal d'un projet (depuis son en-tête), ou rien. */
export function lastEntry(source: string): string | null {
  const f = journalFile(source);
  if (!existsSync(f)) return null;
  const text = readFileSync(f, "utf8");
  const i = text.lastIndexOf(HEADER);
  return text.slice(i < 0 ? 0 : i + 1).trim() || null;
}

function sh(cmd: string, args: string[], timeout = 5000): string {
  try {
    return execFileSync(cmd, args, { encoding: "utf8", timeout, env: withHomebrewPath(process.env), stdio: ["ignore", "pipe", "pipe"] }).trim();
  } catch (e) {
    const err = e as { code?: string; signal?: string };
    return err.code === "ENOENT" ? "absent" : err.signal ? `ne répond pas (${timeout / 1000} s)` : "erreur";
  }
}

const gb = (bytes: number) => `${(bytes / 1024 ** 3).toFixed(1)} Go`;

function free(dir: string): string {
  try {
    const s = statfsSync(dir);
    return `${gb(s.bavail * s.bsize)} libres`;
  } catch {
    return "inconnu";
  }
}

/**
 * Fiche de la machine : ce qui diffère d'un Mac à l'autre et a déjà cassé une tâche (versions de Node et de Claude
 * Code, Claude Code en Intel sous Rosetta, mémoire, disque).
 */
export function machine(repoRoot?: string): string {
  const lines: [string, string][] = [
    ["macOS", `${sh("sw_vers", ["-productVersion"])} (${sh("sysctl", ["-n", "hw.model"])})`],
    ["Puce", sh("sysctl", ["-n", "machdep.cpu.brand_string"])],
    ["Mémoire", `${gb(totalmem())}, ${sh("memory_pressure", ["-Q"]).match(/percentage: (\d+%)/)?.[1] ?? "?"} libre`],
    ["Node", `${process.version} ${arch()}${sh("sysctl", ["-n", "sysctl.proc_translated"]) === "1" ? " sous Rosetta" : ""} (${process.execPath})`],
    ["pnpm", sh("pnpm", ["-v"])],
    ["ffmpeg", sh("ffmpeg", ["-version"]).split("\n")[0] ?? ""],
  ];
  const claude = sh("/bin/sh", ["-c", "command -v claude"]);
  lines.push(["Claude Code", claude.startsWith("/") ? `${sh("claude", ["--version"], 15000)} ; ${sh("file", ["-bL", claude])} (${claude})` : "absent"]);
  if (repoRoot) {
    const dirty = sh("git", ["-C", repoRoot, "status", "--porcelain"]);
    lines.push(["Rushcut", `${sh("git", ["-C", repoRoot, "rev-parse", "--short", "HEAD"])}${dirty && dirty !== "erreur" ? " (modifié localement)" : ""}`]);
    try {
      const require = createRequire(join(repoRoot, "package.json"));
      lines.push(["Remotion", (require("@remotion/cli/package.json") as { version: string }).version]);
    } catch {
      lines.push(["Remotion", "absent"]);
    }
    const chrome = join(repoRoot, "node_modules", ".remotion", "chrome-headless-shell");
    lines.push(["Chrome (rendu)", existsSync(chrome) ? readdirSync(chrome).join(", ") : "pas encore téléchargé"]);
    lines.push(["Disque (app)", free(repoRoot)]);
  }
  return lines.map(([k, v]) => `${k.padEnd(17)}${v}`).join("\n");
}
