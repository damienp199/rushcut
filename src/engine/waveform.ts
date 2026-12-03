import { join } from "node:path";
import { readPcm16 } from "./prepare";
import { projectDir } from "./workspace";

const RATE = 16000;
/** Échantillons par crête précalculée (4 ms) : au-delà, on lit les crêtes plutôt que le son. */
const BLOCK = 64;

interface Audio {
  pcm: Int16Array;
  /** Crête de chaque bloc de BLOCK échantillons, entre 0 et 1. */
  blocks: Float32Array;
  /** Crête de toute la vidéo : la forme d'onde garde la même échelle quel que soit le zoom. */
  max: number;
}
const cache = new Map<string, Audio>();

function load(wav: string): Audio {
  let a = cache.get(wav);
  if (a) return a;
  const pcm = readPcm16(wav);
  const blocks = new Float32Array(Math.ceil(pcm.length / BLOCK));
  let max = 0;
  for (let b = 0; b < blocks.length; b++) {
    let peak = 0;
    for (let i = b * BLOCK; i < Math.min(pcm.length, (b + 1) * BLOCK); i++) peak = Math.max(peak, Math.abs(pcm[i]!));
    blocks[b] = peak / 32768;
    max = Math.max(max, blocks[b]!);
  }
  a = { pcm, blocks, max: Math.max(0.05, max) };
  cache.set(wav, a);
  return a;
}

/**
 * Forme d'onde d'un passage de la source : n crêtes entre 0 et 1, à l'échelle de toute la vidéo,
 * lues dans projets/<id>/audio.wav (16 kHz mono).
 */
export function waveform(source: string, from: number, to: number, n: number): number[] {
  const { pcm, blocks, max } = load(join(projectDir(source), "audio.wav"));
  const a = Math.max(0, from * RATE);
  const b = Math.min(pcm.length, to * RATE);
  const per = (b - a) / n;
  const out: number[] = [];
  for (let k = 0; k < n; k++) {
    const s = Math.floor(a + k * per);
    const e = Math.max(s + 1, Math.floor(a + (k + 1) * per));
    let peak = 0;
    if (per >= BLOCK) {
      for (let j = Math.floor(s / BLOCK); j < Math.min(blocks.length, Math.ceil(e / BLOCK)); j++) peak = Math.max(peak, blocks[j]!);
    } else {
      for (let i = s; i < Math.min(pcm.length, e); i++) peak = Math.max(peak, Math.abs(pcm[i]!) / 32768);
    }
    out.push(Math.min(1, peak / max));
  }
  return out;
}
