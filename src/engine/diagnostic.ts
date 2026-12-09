import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { run } from "./run";

/**
 * Vérifications que seul `rushcut diagnostic` lance (ADR 0031) : trop lentes pour chaque tâche, elles départagent
 * les causes d'une tâche plantée ou bloquée chez le client (Chrome, plantage d'un programme, veille, iCloud).
 */

/** Chrome rend-il une image ? Avec le GPU (le réglage du rendu), puis sans (swangle) : un échec du premier seul accuse le GPU. */
export async function chromeCheck(repoRoot: string): Promise<string> {
  const out = join(mkdtempSync(join(tmpdir(), "rushcut-diag-")), "d.png");
  const lines: string[] = [];
  for (const [label, gl] of [["avec GPU", []], ["sans GPU (swangle)", ["--gl=swangle"]]] as const) {
    const start = Date.now();
    try {
      await run("pnpm", ["exec", "remotion", "still", "src/video/index.tsx", "Diagnostic", out, "--log=error", ...gl], { cwd: repoRoot, timeout: 120_000 });
      lines.push(`${label} : OK en ${((Date.now() - start) / 1000).toFixed(0)} s`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      lines.push(`${label} : ÉCHEC\n${msg.split("\n").slice(0, 12).join("\n")}`);
    }
  }
  return lines.join("\n");
}

/** Rapports de plantage macOS des 7 derniers jours pour les programmes du pipeline, avec leur cause. */
export function crashReports(): string {
  const dir = join(homedir(), "Library", "Logs", "DiagnosticReports");
  if (!existsSync(dir)) return "aucun";
  const since = Date.now() - 7 * 86_400_000;
  const found = readdirSync(dir)
    .filter((f) => /chrome-headless|whisper|^node|ffmpeg|ffprobe|electron|rushcut|claude|remotion/i.test(f) && /\.(ips|crash|diag)$/.test(f))
    .map((f) => ({ f, t: statSync(join(dir, f)).mtimeMs }))
    .filter((r) => r.t > since)
    .sort((a, b) => b.t - a.t)
    .slice(0, 10);
  if (found.length === 0) return "aucun";
  return found
    .map(({ f }) => {
      const text = readFileSync(join(dir, f), "utf8").slice(0, 200_000);
      const pick = (key: string) => text.match(new RegExp(`"${key}" : (\\{[^}]*\\}|"[^"]*")`))?.[1]?.replace(/\s+/g, " ");
      return [f, ...["exception", "termination", "asi"].flatMap((k) => (pick(k) ? [`  ${k} : ${pick(k)}`] : []))].join("\n");
    })
    .join("\n");
}

/** Mises en veille et réveils du Mac (deux derniers jours) : une tâche « bloquée » a pu être endormie. */
export function sleepLog(): string {
  try {
    const log = execFileSync("pmset", ["-g", "log"], { encoding: "utf8", timeout: 30_000, maxBuffer: 200_000_000 });
    const since = Date.now() - 2 * 86_400_000;
    const lines = log
      .split("\n")
      .filter((l) => /^\S+ \S+ \S+ (Sleep|Wake) {2}/.test(l) && Date.parse(l.slice(0, 25).replace(" ", "T").replace(" ", "")) > since)
      .map((l) => l.replace(/\s+/g, " ").slice(0, 160));
    return lines.slice(-10).join("\n") || "aucune";
  } catch {
    return "inconnu";
  }
}

/** Dossier sous iCloud (Bureau et Documents synchronisés, ou iCloud Drive) : fichiers déchargés ou synchronisés en cours de lecture. */
export function icloudState(dossier: string): string {
  const home = homedir();
  const desktopSynced = existsSync(join(home, "Library", "Mobile Documents", "com~apple~CloudDocs", "Desktop"));
  if (dossier.startsWith(join(home, "Library", "Mobile Documents"))) return "dans iCloud Drive";
  if (desktopSynced && (dossier.startsWith(join(home, "Desktop")) || dossier.startsWith(join(home, "Documents"))))
    return "sur le Bureau ou dans Documents, synchronisés par iCloud";
  return "hors iCloud";
}

/** Fichiers du navigateur de rendu déchargés par iCloud : Chrome s'arrête au démarrage (« icudtl.dat not found in bundle »). */
export function evictedBrowserFiles(repoRoot: string): number {
  try {
    return execFileSync("ls", ["-lOR", join(repoRoot, "node_modules", ".remotion")], { encoding: "utf8", maxBuffer: 50_000_000 })
      .split("\n")
      .filter((l) => l.includes("dataless")).length;
  } catch {
    return 0;
  }
}

/** Fichier déchargé par iCloud (« dataless ») : sa lecture attend le téléchargement. */
export function evicted(file: string): boolean {
  try {
    return execFileSync("ls", ["-lO", file], { encoding: "utf8" }).includes("dataless");
  } catch {
    return false;
  }
}
