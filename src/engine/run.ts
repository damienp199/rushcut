import { execFileSync, spawn, type ChildProcess } from "node:child_process";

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

/** Lance un programme et attend sa fin. onStdout reçoit la sortie au fil de l'eau ; `signal` l'arrête (et ses descendants). */
export function run(
  cmd: string,
  args: string[],
  onStdout?: (chunk: string) => void,
  cwd?: string,
  signal?: AbortSignal,
): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { env: withHomebrewPath(process.env), cwd, stdio: ["ignore", "pipe", "pipe"], detached: true });
    track(child);
    signal?.addEventListener("abort", () => {
      try {
        // Lancé détaché : tout son groupe de processus s'arrête avec lui.
        if (child.pid) process.kill(-child.pid, "SIGTERM");
      } catch {
        // Déjà terminé.
      }
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d: Buffer) => {
      const s = d.toString();
      stdout += s;
      onStdout?.(s);
    });
    child.stderr.on("data", (d: Buffer) => (stderr += d.toString()));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${cmd} a échoué (code ${code})\n${stderr.slice(-2000)}`));
    });
  });
}

/** Une app lancée depuis le Dock n'hérite pas du PATH du terminal : on ajoute les emplacements habituels. */
export function withHomebrewPath(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const extra = ["/opt/homebrew/bin", "/usr/local/bin", `${env.HOME}/.local/bin`];
  return { ...env, PATH: [...extra, env.PATH ?? ""].join(":") };
}

/** Comme run, mais renvoie la sortie standard brute (binaire). */
export function runRaw(cmd: string, args: string[]): Promise<{ stdout: Buffer }> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { env: withHomebrewPath(process.env), stdio: ["ignore", "pipe", "pipe"], detached: true });
    track(child);
    const chunks: Buffer[] = [];
    let stderr = "";
    child.stdout.on("data", (d: Buffer) => chunks.push(d));
    child.stderr.on("data", (d: Buffer) => (stderr += d.toString()));
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0 ? resolve({ stdout: Buffer.concat(chunks) }) : reject(new Error(`${cmd} a échoué (code ${code})\n${stderr.slice(-2000)}`)),
    );
  });
}
