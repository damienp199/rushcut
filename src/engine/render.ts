import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { playbackSource, type Project } from "../core/project";
import type { Issue } from "../core/verify";
import { modelPath } from "./config";
import { FPS } from "../core/style";
import { frameSegments, segments } from "../core/timeline";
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
 * 1. Remotion rend la composition src/video (coupes, zooms, sous-titres animés, accroche).
 * 2. ffmpeg monte le son (fondus aux coupes, volume normalisé) ; le flux vidéo est copié tel quel.
 * 3. Vérification : retranscription de la vidéo finale, coupes suspectes signalées.
 * onProgress reçoit une valeur entre 0 et 1.
 */
export async function render(p: Project, repoRoot: string, onProgress?: (ratio: number) => void): Promise<RenderResult> {
  if (segments(p).length === 0) throw new Error("Rien à rendre : tout est coupé.");
  const dir = projectDir(p.source);
  const out = outputFile(p.source);
  mkdirSync(dirname(out), { recursive: true });

  const server = await startMediaServer();
  try {
    const props = join(dir, "props.json");
    const media = playbackSource(p);
    writeFileSync(props, JSON.stringify({ project: p, src: server.url(media) }));
    const raw = join(dir, "rendu-brut.mp4");
    await run(
      "pnpm",
      ["exec", "remotion", "render", "src/video/index.tsx", "Main", raw, `--props=${props}`, "--log=info", "--crf=20", "--muted"],
      (chunk) => {
        const m = [...chunk.matchAll(/(\d+)\/(\d+)/g)].pop();
        if (m && onProgress) onProgress(Math.min(0.9, (Number(m[1]) / Number(m[2])) * 0.9));
      },
      repoRoot,
    );
    // Son monté par ffmpeg sur les mêmes bornes (calées image) que la vidéo. Fondu enchaîné de 30 ms à chaque
    // coupe : chaque morceau déborde de 15 ms de chaque côté, et les morceaux se superposent sur 30 ms,
    // ce qui garde la durée (et la synchro) intacte. Puis normalisation du volume.
    const parts = frameSegments(segments(p), FPS);
    const xf = 0.03;
    const graph = [`[1:a]asplit=${parts.length}${parts.map((_, i) => `[a${i}]`).join("")}`];
    // lead = débord réel avant le premier morceau (moins de 15 ms s'il commence au tout début de la source).
    let lead = 0;
    parts.forEach(({ from, to, srcFrom }, i) => {
      const start = Math.max(0, srcFrom / FPS - xf / 2);
      const pre = srcFrom / FPS - start;
      if (i === 0) lead = pre;
      const len = pre + (to - from) / FPS + xf / 2;
      graph.push(`[a${i}]atrim=start=${start.toFixed(4)}:duration=${len.toFixed(4)},asetpts=PTS-STARTPTS[s${i}]`);
    });
    let last = "s0";
    for (let i = 1; i < parts.length; i++) {
      graph.push(`[${last}][s${i}]acrossfade=d=${xf}:c1=tri:c2=tri[x${i}]`);
      last = `x${i}`;
    }
    graph.push(`[${last}]atrim=start=${lead.toFixed(4)},asetpts=PTS-STARTPTS,loudnorm=I=${p.settings.loudness}:TP=-1.5:LRA=11,aresample=48000[aout]`);
    const graphFile = join(dir, "son.txt");
    writeFileSync(graphFile, graph.join(";\n"));
    await run("ffmpeg", [
      "-v", "error", "-y",
      "-i", raw,
      "-i", media,
      "-/filter_complex", graphFile,
      "-map", "0:v", "-map", "[aout]",
      "-c:v", "copy",
      "-c:a", "aac", "-b:a", "192k",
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
