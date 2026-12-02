import type { Interval } from "./timeline";

/** Enveloppe d'énergie de l'audio : un niveau en dB par trame. */
export interface Envelope {
  db: Float32Array;
  /** Durée d'une trame (s). */
  frame: number;
}

/** Plus petit blanc considéré comme coupable (s). */
export const MIN_SILENCE = 0.3;
/** Fenêtre (après la fin de la parole / avant sa reprise) où l'on cherche le point le plus calme (s). */
const SNAP_FROM = 0.02;
const SNAP_TO = 0.12;

/**
 * Blancs = intervalles entre les passages de parole détectés par Silero.
 * Chaque bord est recalé sur le point le plus calme à proximité : on ne mange ni la fin
 * d'une consonne ni le début d'une attaque, sans marge fixe à régler.
 */
export function silencesFromSpeech(speech: Interval[], env: Envelope, duration: number): Interval[] {
  const gaps: Interval[] = [];
  let cursor = 0;
  for (const s of [...speech].sort((a, b) => a.start - b.start)) {
    if (s.start - cursor >= MIN_SILENCE) gaps.push({ start: cursor, end: s.start });
    cursor = Math.max(cursor, s.end);
  }
  if (duration - cursor >= MIN_SILENCE) gaps.push({ start: cursor, end: duration });

  return gaps
    .map((g) => ({
      start: g.start === 0 ? 0 : quietest(env, g.start + SNAP_FROM, Math.min(g.start + SNAP_TO, g.end)),
      end: g.end === duration ? duration : quietest(env, Math.max(g.end - SNAP_TO, g.start), g.end - SNAP_FROM),
    }))
    .filter((g) => g.end - g.start >= MIN_SILENCE / 2);
}

/** Instant le plus calme entre a et b (s). */
export function quietest(env: Envelope, a: number, b: number): number {
  const from = Math.max(0, Math.floor(a / env.frame));
  const to = Math.min(env.db.length - 1, Math.ceil(b / env.frame));
  if (to < from) return (a + b) / 2;
  let best = from;
  for (let i = from; i <= to; i++) if (env.db[i]! < env.db[best]!) best = i;
  return (best + 0.5) * env.frame;
}

/** Enveloppe d'un PCM 16 bits mono. */
export function envelope(samples: Int16Array, sampleRate: number, frame = 0.01): Envelope {
  const size = Math.round(sampleRate * frame);
  const n = Math.floor(samples.length / size);
  const db = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    let sum = 0;
    for (let i = f * size; i < (f + 1) * size; i++) sum += samples[i]! * samples[i]!;
    const rms = Math.sqrt(sum / size) / 32768;
    db[f] = 20 * Math.log10(rms || 1e-6);
  }
  return { db, frame };
}
