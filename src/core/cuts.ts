import type { Interval } from "./timeline";

/** Enveloppe d'énergie de l'audio : un niveau en dB par trame. */
export interface Envelope {
  db: Float32Array;
  /** Durée d'une trame (s). */
  frame: number;
}

/** Plus petit blanc considéré comme coupable (s). */
export const MIN_SILENCE = 0.3;
/** Blanc coupé par défaut à partir de cette durée (s) ; en dessous, c'est une pause naturelle de la phrase. */
export const MIN_CUT_SILENCE = 0.4;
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

/**
 * Recale les limites des mots sur le son. Whisper donne des temps à ±0,1 s : couper un mot avec ces temps
 * laisse entendre la moitié d'un mot. Chaque frontière est :
 * - le bord du blanc (Silero) quand un blanc sépare les deux mots ;
 * - sinon l'estimation de l'aligneur (inchangée).
 * Les temps sont modifiés en place. Les mots restent ordonnés et sans chevauchement.
 */
export function refineWordBoundaries(words: { start: number; end: number }[], silences: Interval[]): void {
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    const next = words[i + 1];
    // Blanc juste avant ce mot : le mot commence à la fin du blanc.
    const before = silences.find((s) => s.end > (words[i - 1]?.start ?? -1) && Math.abs(s.end - w.start) < 0.35);
    if (before && before.end < (next?.start ?? Infinity)) w.start = Math.max(w.start - 0.35, before.end);
    if (!next) continue;
    // Blanc entre ce mot et le suivant : fin du mot = début du blanc, début du suivant = fin du blanc.
    const gap = silences.find((s) => s.start >= w.start && s.end <= next.start + 0.35 && s.start < next.start + 0.2);
    if (gap) {
      w.end = Math.max(w.start + 0.05, gap.start);
      next.start = gap.end;
      continue;
    }
    // Pas de blanc : on garde l'estimation de l'aligneur. Un creux d'énergie n'est pas fiable ici :
    // dans une parole continue, le point le plus calme tombe souvent DANS un mot (le « t » de « juste|ment »).
  }
}

/** Plus petit trou de parole non transcrite pris en compte (s). */
export const MIN_GAP = 0.3;

/**
 * Trous de la transcription : temps entre deux mots qui n'est pas un blanc (Silero) = parole que Whisper
 * a sautée (faux départ, répétition, bredouillement). Renvoie la partie non couverte par les blancs.
 */
export function untranscribedGaps(words: { start: number; end: number }[], silences: Interval[]): Interval[] {
  const gaps: Interval[] = [];
  for (let i = 0; i + 1 < words.length; i++) {
    let start = words[i]!.end;
    let end = words[i + 1]!.start;
    if (end - start < MIN_GAP) continue;
    // Retire les blancs aux bords du trou ; un blanc au milieu le coupe en deux (on garde la plus longue partie).
    const pieces: Interval[] = [];
    let cursor = start;
    for (const s of silences) {
      if (s.end <= start || s.start >= end) continue;
      if (s.start > cursor) pieces.push({ start: cursor, end: s.start });
      cursor = Math.max(cursor, s.end);
    }
    if (cursor < end) pieces.push({ start: cursor, end });
    for (const p of pieces) if (p.end - p.start >= MIN_GAP) gaps.push(p);
    start = end;
  }
  return gaps;
}
