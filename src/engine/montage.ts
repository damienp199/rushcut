import { existsSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { playbackSource, type Project } from "../core/project";
import { FPS } from "../core/style";
import { frameSegments, montageKey, segments } from "../core/timeline";
import { run } from "./run";
import { projectDir } from "./workspace";

/** Fondu enchaîné du son à chaque coupe (s). */
const XF = 0.03;

export interface Montage {
  key: string;
  file: string;
}

/**
 * Assemble les morceaux gardés en UNE vidéo continue (projets/<id>/montage-<clé>.mp4) :
 * l'aperçu la lit d'un trait (pas de bascule entre lecteurs à chaque coupe) et le rendu en part.
 * Vidéo coupée à l'image près ; son en fondu enchaîné de 30 ms à chaque coupe (chaque morceau déborde
 * de 15 ms de part et d'autre, la durée et la synchro restent exactes), volume normalisé.
 * Réutilisé tel quel si les coupes n'ont pas changé.
 */
export async function buildMontage(p: Project): Promise<Montage> {
  const dir = projectDir(p.source);
  const media = playbackSource(p);
  const segs = segments(p);
  const key = montageKey(media, segs, FPS);
  const file = join(dir, `montage-${key}.mp4`);
  if (existsSync(file)) return { key, file };

  const parts = frameSegments(segs, FPS);
  if (parts.length === 0) throw new Error("Rien à monter : tout est coupé.");
  const n = parts.length;
  const graph = [
    `[0:v]fps=${FPS},split=${n}${parts.map((_, i) => `[v${i}]`).join("")}`,
    `[0:a]asplit=${n}${parts.map((_, i) => `[a${i}]`).join("")}`,
  ];
  let lead = 0;
  parts.forEach(({ from, to, srcFrom }, i) => {
    graph.push(`[v${i}]trim=start_frame=${srcFrom}:end_frame=${srcFrom + to - from},setpts=PTS-STARTPTS[vs${i}]`);
    const start = Math.max(0, srcFrom / FPS - XF / 2);
    const pre = srcFrom / FPS - start;
    if (i === 0) lead = pre;
    const len = pre + (to - from) / FPS + XF / 2;
    graph.push(`[a${i}]atrim=start=${start.toFixed(4)}:duration=${len.toFixed(4)},asetpts=PTS-STARTPTS[as${i}]`);
  });
  graph.push(`${parts.map((_, i) => `[vs${i}]`).join("")}concat=n=${n}:v=1:a=0[vout]`);
  let last = "as0";
  for (let i = 1; i < n; i++) {
    graph.push(`[${last}][as${i}]acrossfade=d=${XF}:c1=tri:c2=tri[x${i}]`);
    last = `x${i}`;
  }
  graph.push(
    `[${last}]atrim=start=${lead.toFixed(4)},asetpts=PTS-STARTPTS,` +
      `loudnorm=I=${p.settings.loudness}:TP=-1.5:LRA=11,aresample=48000[aout]`,
  );
  const graphFile = join(dir, "montage.txt");
  writeFileSync(graphFile, graph.join(";\n"));

  const tmp = join(dir, `montage-${key}.tmp.mp4`);
  const encoder =
    process.platform === "darwin"
      ? ["-c:v", "h264_videotoolbox", "-b:v", "16M"]
      : ["-c:v", "libx264", "-preset", "veryfast", "-crf", "16"];
  await run("ffmpeg", [
    "-v", "error", "-y",
    "-i", media,
    "-/filter_complex", graphFile,
    "-map", "[vout]", "-map", "[aout]",
    ...encoder, "-pix_fmt", "yuv420p", "-g", String(FPS / 2),
    "-c:a", "aac", "-b:a", "192k",
    "-shortest", "-movflags", "+faststart",
    "-f", "mp4", tmp,
  ]);
  // Remplace atomiquement, puis supprime les anciens montages de ce projet.
  for (const f of readdirSync(dir)) if (/^montage-[0-9a-f]{8}\.mp4$/.test(f) && f !== `montage-${key}.mp4`) rmSync(join(dir, f), { force: true });
  await run("mv", [tmp, file]);
  return { key, file };
}
