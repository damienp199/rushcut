import { estimatePitch, semitones } from "../core/prosody";
import type { Silence } from "../core/project";
import { readPcm16 } from "./prepare";

/** Fenêtre analysée de part et d'autre d'un blanc (s). */
const WINDOW = 0.25;

/**
 * Pour chaque blanc, écart de hauteur de voix entre la fin de la parole qui le précède et la reprise qui le suit.
 * Un grand écart signale un raccord d'intonation difficile : on y garde plus d'air (core/prosody.ts).
 */
export function measurePitchJumps(silences: Silence[], wav: string, duration: number): void {
  const pcm = readPcm16(wav);
  for (const s of silences) {
    delete s.pitchJump;
    if (s.start <= 0 || s.end >= duration) continue;
    const a = estimatePitch(pcm, 16000, s.start - WINDOW, s.start);
    const b = estimatePitch(pcm, 16000, s.end, s.end + WINDOW);
    if (a && b) s.pitchJump = Math.round(semitones(a, b) * 10) / 10;
  }
}
