import { join } from "node:path";
import { readPcm16 } from "./prepare";
import { projectDir } from "./workspace";

const cache = new Map<string, Int16Array>();

/**
 * Forme d'onde d'un passage de la source (pour l'éditeur de raccord) : n crêtes entre 0 et 1,
 * lues dans projets/<id>/audio.wav (16 kHz mono).
 */
export function waveform(source: string, from: number, to: number, n: number): number[] {
  const wav = join(projectDir(source), "audio.wav");
  let pcm = cache.get(wav);
  if (!pcm) {
    pcm = readPcm16(wav);
    cache.set(wav, pcm);
  }
  const a = Math.max(0, Math.floor(from * 16000));
  const b = Math.min(pcm.length, Math.floor(to * 16000));
  const size = Math.max(1, Math.floor((b - a) / n));
  const out: number[] = [];
  for (let k = 0; k < n; k++) {
    let peak = 0;
    for (let i = a + k * size; i < Math.min(b, a + (k + 1) * size); i++) peak = Math.max(peak, Math.abs(pcm[i]!));
    out.push(peak / 32768);
  }
  const max = Math.max(0.05, ...out);
  return out.map((v) => v / max);
}
