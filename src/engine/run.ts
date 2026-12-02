import { spawn } from "node:child_process";

export interface RunResult {
  stdout: string;
  stderr: string;
}

/** Lance un programme et attend sa fin. onStdout reçoit la sortie au fil de l'eau. */
export function run(
  cmd: string,
  args: string[],
  onStdout?: (chunk: string) => void,
  cwd?: string,
): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { env: withHomebrewPath(process.env), cwd, stdio: ["ignore", "pipe", "pipe"] });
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
    const child = spawn(cmd, args, { env: withHomebrewPath(process.env), stdio: ["ignore", "pipe", "pipe"] });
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
