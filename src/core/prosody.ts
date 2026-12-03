import type { Project } from "./project";

/**
 * Raccord d'intonation. Coller deux phrases aussi serré que deux mots d'une même phrase s'entend :
 * l'intonation de la fin de A ne prolonge pas le début de B. Comme un monteur, on laisse plus d'air
 * aux frontières de phrase (l'oreille « remet à zéro » l'intonation) et on serre à l'intérieur d'une phrase.
 */

/** Écart de hauteur de voix (demi-tons) au-delà duquel un raccord en pleine phrase est traité comme une frontière. */
export const PITCH_JUMP = 4;

/**
 * Air à garder (s) quand le blanc qui suit le mot i est retiré : serré en pleine phrase, plus large après une
 * virgule, une fin de phrase, ou un saut d'intonation mesuré dans ce blanc.
 */
export function airAfter(p: Project, i: number): number {
  const w = p.words[i];
  const text = w?.text.trim() ?? "";
  let keep = p.settings.padding * 2;
  if (/[.?!…]["»)]?$/.test(text)) keep = p.settings.pauseSentence;
  else if (/[,;:]["»)]?$/.test(text)) keep = p.settings.pauseComma;
  const next = p.words[i + 1];
  if (w && next) {
    const jump = p.silences.find((s) => s.start < next.start && s.end > w.end)?.pitchJump;
    if (jump !== undefined && jump >= PITCH_JUMP) keep = Math.max(keep, p.settings.pauseSentence);
  }
  return keep;
}

/**
 * Hauteur de voix (Hz) d'un extrait PCM, par autocorrélation normalisée sur des trames de 40 ms.
 * Médiane des trames voisées ; null si l'extrait n'est pas voisé.
 */
export function estimatePitch(samples: Int16Array, sampleRate: number, from: number, to: number): number | null {
  const frame = Math.round(0.04 * sampleRate);
  const minLag = Math.floor(sampleRate / 400);
  const maxLag = Math.ceil(sampleRate / 60);
  const a = Math.max(0, Math.floor(from * sampleRate));
  const b = Math.min(samples.length, Math.floor(to * sampleRate));
  const found: number[] = [];
  for (let start = a; start + frame + maxLag <= b; start += Math.round(frame / 2)) {
    let energy = 0;
    for (let i = 0; i < frame; i++) energy += samples[start + i]! ** 2;
    if (energy / frame < 200 ** 2) continue; // trop faible : souffle, silence
    let bestLag = 0;
    let best = 0;
    for (let lag = minLag; lag <= maxLag; lag++) {
      let num = 0;
      let e2 = 0;
      for (let i = 0; i < frame; i++) {
        num += samples[start + i]! * samples[start + i + lag]!;
        e2 += samples[start + i + lag]! ** 2;
      }
      const r = num / Math.sqrt(energy * e2 || 1);
      if (r > best) {
        best = r;
        bestLag = lag;
      }
    }
    if (best >= 0.6) found.push(sampleRate / bestLag);
  }
  if (found.length === 0) return null;
  found.sort((x, y) => x - y);
  return found[Math.floor(found.length / 2)]!;
}

/** Écart en demi-tons entre deux hauteurs. */
export const semitones = (f1: number, f2: number) => Math.abs(12 * Math.log2(f2 / f1));
