import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { noteRun } from "./journal";

/**
 * Programmes en cours : une tâche annulée les arrête tous, avec tous leurs descendants (Remotion lance Chrome
 * dans son propre groupe de processus : tuer le groupe du programme ne suffit pas).
 */
const children = new Set<ChildProcess>();
function track(child: ChildProcess) {
  children.add(child);
  child.on("close", () => children.delete(child));
}
export function killChildren() {
  const roots = [...children].map((c) => c.pid).filter((p): p is number => !!p);
  if (roots.length === 0) return;
  const parent = new Map<number, number>();
  for (const line of execFileSync("ps", ["-Ao", "pid=,ppid="], { encoding: "utf8" }).trim().split("\n")) {
    const [pid, ppid] = line.trim().split(/\s+/).map(Number);
    parent.set(pid!, ppid!);
  }
  const doomed = new Set(roots);
  for (let grew = true; grew; ) {
    grew = false;
    for (const [pid, ppid] of parent) if (doomed.has(ppid) && !doomed.has(pid)) (doomed.add(pid), (grew = true));
  }
  for (const pid of doomed) {
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      // Déjà terminé.
    }
  }
}

export interface RunResult {
  stdout: string;
  stderr: string;
}

export interface RunOptions {
  /** Reçoit la sortie standard au fil de l'eau. */
  onStdout?: (chunk: string) => void;
  cwd?: string;
  /** Arrête le programme (et ses descendants). */
  signal?: AbortSignal;
  /** Délai maximum (ms) : au-delà, le programme est arrêté et run échoue. */
  timeout?: number;
  /** Lignes de sortie trop bavardes pour le journal (elles y sont retirées). */
  noise?: RegExp;
}

export class Timeout extends Error {}

/** Arrête un programme lancé détaché : tout son groupe de processus avec lui. */
function stopGroup(child: ChildProcess, sig: NodeJS.Signals = "SIGTERM") {
  try {
    if (child.pid) process.kill(-child.pid, sig);
  } catch {
    // Déjà terminé.
  }
}

/** Lance un programme et attend sa fin ; chaque lancement est noté au journal de la tâche (ADR 0031). */
export function run(cmd: string, args: string[], { onStdout, cwd, signal, timeout, noise }: RunOptions = {}): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const quiet = (s: string) => (noise ? s.split("\n").filter((l) => l.trim() && !noise.test(l)).join("\n") : s);
    const log = (outcome: string) => noteRun(cmd, args, Date.now() - start, outcome, quiet(stdout), quiet(stderr));
    const child = spawn(cmd, args, { env: withHomebrewPath(process.env), cwd, stdio: ["ignore", "pipe", "pipe"], detached: true });
    track(child);
    signal?.addEventListener("abort", () => stopGroup(child));
    let timedOut = false;
    // Délai dépassé : on échoue tout de suite, même si le programme bloqué tarde à s'arrêter.
    const timer = timeout
      ? setTimeout(() => {
          timedOut = true;
          stopGroup(child);
          setTimeout(() => stopGroup(child, "SIGKILL"), 5000).unref();
          log(`arrêté après ${timeout / 1000} s sans réponse`);
          reject(new Timeout(`${cmd} n'a pas répondu en ${Math.round(timeout / 60000)} min`));
        }, timeout)
      : undefined;
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d: Buffer) => {
      const s = d.toString();
      stdout += s;
      onStdout?.(s);
    });
    child.stderr.on("data", (d: Buffer) => (stderr += d.toString()));
    child.on("error", (e) => {
      clearTimeout(timer);
      log(`impossible à lancer (${e.message})`);
      reject(e);
    });
    child.on("close", (code, sig) => {
      clearTimeout(timer);
      if (timedOut) return;
      log(`code ${code ?? sig}`);
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${cmd} a échoué (code ${code ?? sig})\n${stderr.slice(-2000)}`));
    });
  });
}

/** Délai maximum d'une demande à Claude : une passe de montage prend une à deux minutes. */
export const CLAUDE_TIMEOUT = 10 * 60_000;

/**
 * Demande à Claude Code (`claude -p`), réponse texte. Un Claude Code déconnecté, ou installé en Intel sur un Mac
 * Apple Silicon, ne répond jamais : passé le délai, une erreur dit quoi vérifier.
 */
export async function askClaudeCode(prompt: string, cwd: string, signal?: AbortSignal): Promise<string> {
  try {
    const { stdout } = await run("claude", ["-p", prompt, "--output-format", "json"], { cwd, signal, timeout: CLAUDE_TIMEOUT });
    return String((JSON.parse(stdout) as { result?: string }).result ?? "");
  } catch (e) {
    if (e instanceof Timeout) throw new Error(`Claude n'a pas répondu en ${CLAUDE_TIMEOUT / 60000} min : lancer « claude » dans le Terminal pour vérifier qu'il est connecté`);
    throw e;
  }
}

/** Une app lancée depuis le Dock n'hérite pas du PATH du terminal : on ajoute les emplacements habituels. */
export function withHomebrewPath(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const extra = ["/opt/homebrew/bin", "/usr/local/bin", `${env.HOME}/.local/bin`];
  return { ...env, PATH: [...extra, env.PATH ?? ""].join(":") };
}

/** Comme run, mais renvoie la sortie standard brute (binaire). */
export function runRaw(cmd: string, args: string[]): Promise<{ stdout: Buffer }> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const child = spawn(cmd, args, { env: withHomebrewPath(process.env), stdio: ["ignore", "pipe", "pipe"], detached: true });
    track(child);
    const chunks: Buffer[] = [];
    let stderr = "";
    child.stdout.on("data", (d: Buffer) => chunks.push(d));
    child.stderr.on("data", (d: Buffer) => (stderr += d.toString()));
    child.on("error", reject);
    child.on("close", (code) => {
      noteRun(cmd, args, Date.now() - start, `code ${code}`, "", stderr);
      if (code === 0) resolve({ stdout: Buffer.concat(chunks) });
      else reject(new Error(`${cmd} a échoué (code ${code})\n${stderr.slice(-2000)}`));
    });
  });
}
