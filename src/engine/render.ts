import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { playbackSource, type Project } from "../core/project";
import type { Issue } from "../core/verify";
import { modelPath } from "./config";
import { segments } from "../core/timeline";
import { buildMontage } from "./montage";
import { startMediaServer } from "./media-server";
import { run } from "./run";
import { verify } from "./verify";
import { outputFile, projectDir } from "./workspace";

export interface RenderResult {
  output: string;
  /** Coupes suspectes trouvées par la vérification. */
  issues: Issue[];
}

/**
 * projet.json → MP4 final dans edit/.
 * 1. Montage continu (engine/montage.ts) : vidéo coupée, son final.
 * 2. Remotion rend la composition src/video dessus (cadrages, sous-titres animés, accroche) ; on y remet le son du montage.
 * 3. Vérification : retranscription de la vidéo finale, coupes suspectes signalées.
 * onProgress reçoit une valeur entre 0 et 1.
 */
export async function render(p: Project, repoRoot: string, onProgress?: (ratio: number) => void): Promise<RenderResult> {
  if (segments(p).length === 0) throw new Error("Rien à rendre : tout est coupé.");
  const dir = projectDir(p.source);
  const out = outputFile(p.source);
  mkdirSync(dirname(out), { recursive: true });

  // Le montage continu porte déjà la vidéo coupée et le son final (fondus, volume) : Remotion y ajoute
  // cadrages, sous-titres et accroche, puis on remet le son du montage tel quel.
  const montage = await buildMontage(p);
  onProgress?.(0.05);
  const server = await startMediaServer();
  try {
    const props = join(dir, "props.json");
    writeFileSync(props, JSON.stringify({ project: p, src: server.url(playbackSource(p)), montage: server.url(montage.file) }));
    const raw = join(dir, "rendu-brut.mp4");
    await run(
      "pnpm",
      ["exec", "remotion", "render", "src/video/index.tsx", "Main", raw, `--props=${props}`, "--log=info", "--crf=20", "--muted"],
      (chunk) => {
        const m = [...chunk.matchAll(/(\d+)\/(\d+)/g)].pop();
        if (m && onProgress) onProgress(0.05 + Math.min(0.85, (Number(m[1]) / Number(m[2])) * 0.85));
      },
      repoRoot,
    );
    await run("ffmpeg", [
      "-v", "error", "-y",
      "-i", raw,
      "-i", montage.file,
      "-map", "0:v", "-map", "1:a",
      "-c", "copy",
      "-shortest",
      "-movflags", "+faststart",
      out,
    ]);
  } finally {
    server.close();
  }
  rmSync(join(dir, "rendu-brut.mp4"), { force: true });
  onProgress?.(0.93);
  const issues = await verify(p, out, modelPath(repoRoot));
  onProgress?.(1);
  return { output: out, issues };
}
