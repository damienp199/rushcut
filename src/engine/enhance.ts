import { join } from "node:path";
import type { Look, Project } from "../core/project";
import { config } from "./workspace";
import { runRaw } from "./run";

/** Chemin pour un filtre ffmpeg (échappe ce qui casserait la syntaxe). */
const filterPath = (p: string) => `'${p.replace(/\\/g, "/").replace(/'/g, "\\'").replace(/:/g, "\\:")}'`;

/**
 * Image : balance des blancs automatique partielle (gains mesurés sur la vidéo), niveaux légers,
 * vibrance douce, contraste léger, look (LUT), débruitage léger, netteté modérée.
 * Pas de correction fixe de la peau : elle dépend de la lumière de chaque vidéo.
 */
function videoChain(name: Look, repoRoot: string, wb: [number, number, number]): string {
  const look = name === "naturel" ? [] : [`lut3d=file=${filterPath(join(repoRoot, "luts", `${name}.cube`))}`];
  return [
    `colorchannelmixer=rr=${wb[0].toFixed(3)}:gg=${wb[1].toFixed(3)}:bb=${wb[2].toFixed(3)}`,
    "colorlevels=rimin=0.05:gimin=0.05:bimin=0.05:rimax=0.99:gimax=0.99:bimax=0.99",
    "vibrance=intensity=0.15",
    "eq=contrast=1.02",
    ...look,
    "hqdn3d=1.5:1.5:4:4",
    "unsharp=5:5:0.3",
  ].join(",");
}

/**
 * Gains R, G, B de balance des blancs (« monde gris ») : couleur moyenne de 1 image toutes les 10 s,
 * corrigée à 60 % vers le gris pour garder l'ambiance de la lumière.
 */
async function whiteBalance(source: string): Promise<[number, number, number]> {
  const { stdout } = await runRaw("ffmpeg", ["-v", "error", "-i", source, "-vf", "fps=1/10,scale=1:1:flags=area", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]);
  const n = Math.floor(stdout.length / 3);
  if (n === 0) return [1, 1, 1];
  const avg = [0, 1, 2].map((c) => {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += stdout[i * 3 + c]!;
    return sum / n;
  });
  const grey = (avg[0]! + avg[1]! + avg[2]!) / 3;
  return avg.map((c) => 1 + 0.6 * (grey / Math.max(1, c) - 1)) as [number, number, number];
}

/** Son : graves coupés, débruitage RNNoise, voix égalisée, dé-esseur, compression. Le volume final est normalisé après. */
function audioChain(repoRoot: string): string {
  return [
    "highpass=f=80",
    `arnndn=m=${filterPath(join(repoRoot, "models", "voix.rnnn"))}:mix=0.85`,
    "equalizer=f=250:t=q:w=1:g=-2",
    "equalizer=f=4000:t=q:w=1.2:g=2.5",
    "deesser=i=0.4",
    "acompressor=threshold=-20dB:ratio=3:attack=10:release=150:makeup=2",
  ].join(",");
}

/** Filtres de finition, appliqués à l'export seulement (ADR 0019) : l'édition lit la vidéo brute. */
export interface Finish {
  video: string;
  audio: string;
}

export async function finishFilters(p: Project, repoRoot: string): Promise<Finish> {
  // Le look est un réglage de l'app, le même pour toutes les vidéos.
  return { video: videoChain(config().look, repoRoot, await whiteBalance(p.source)), audio: audioChain(repoRoot) };
}
