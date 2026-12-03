/**
 * Raccord automatique (ADR-0011) : l'alignement (MMS) termine les mots ~85 ms trop tôt et les commence ~50 ms
 * trop tard ; les sons faibles du bord (« s », « f », relâchement d'un « t », souffle d'attaque) tombent dans le
 * blanc, et le mot est « mangé » à la coupe. On prolonge donc chaque mot dans son blanc tant que le son continue,
 * à la manière de la détection de début et de fin de Rabiner et Sambur : énergie au-dessus du bruit de fond, ou
 * consonne sifflante (énergie faible mais beaucoup de passages à zéro). On s'arrête au bruit de fond, à une
 * remontée (autre chose commence : un bégaiement, le mot suivant), au mot voisin, et au plus à MAX_EXTEND (200 ms).
 */

/** Trames d'analyse : niveau (dB) et taux de passages à zéro (0–1) par trame. */
export interface Frames {
  db: Float32Array;
  zcr: Float32Array;
  /** Durée d'une trame (s). */
  frame: number;
}

export function frames(samples: Int16Array, sampleRate: number, frame = 0.01): Frames {
  const size = Math.round(sampleRate * frame);
  const n = Math.floor(samples.length / size);
  const db = new Float32Array(n);
  const zcr = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    let sum = 0;
    let cross = 0;
    for (let i = f * size; i < (f + 1) * size; i++) {
      const v = samples[i]!;
      sum += v * v;
      if (i > f * size && (v >= 0) !== (samples[i - 1]! >= 0)) cross++;
    }
    db[f] = 20 * Math.log10(Math.sqrt(sum / size) / 32768 || 1e-6);
    zcr[f] = cross / size;
  }
  return { db, zcr, frame };
}

/** Prolongement maximal d'un bord de mot (s). */
export const MAX_EXTEND = 0.2;
/** Écart gardé avec le mot voisin (s). */
const GUARD = 0.02;
/** Au-dessus du bruit de fond : encore de la voix (dB). */
const VOICE = 9;
/** Sifflante : un peu au-dessus du bruit de fond, avec beaucoup de passages à zéro. */
const FRICATIVE_DB = 3;
const FRICATIVE_ZCR = 0.25;
/** Une remontée de plus que ça : autre chose commence (dB). */
const RISE = 4;

/** Bruit de fond : le niveau sous lequel se trouvent 10 % des trames. */
export function noiseFloor(f: Frames): number {
  const sorted = Float32Array.from(f.db).sort();
  return sorted[Math.floor(sorted.length * 0.1)] ?? -90;
}

/**
 * Prolonge le début et la fin de chaque mot sur le son qui continue (voir en tête). Modifie les mots en place ;
 * un mot ne déborde jamais sur son voisin. Renvoie le nombre de bords déplacés.
 */
export function refineEdges(words: { start: number; end: number }[], f: Frames): number {
  const floor = noiseFloor(f);
  const sounding = (k: number) =>
    k >= 0 && k < f.db.length && (f.db[k]! > floor + VOICE || (f.db[k]! > floor + FRICATIVE_DB && f.zcr[k]! > FRICATIVE_ZCR));
  let moved = 0;
  // Bornes d'origine des voisins : un mot ne prend pas sur l'espace que son voisin vient de prendre.
  const orig = words.map((w) => ({ start: w.start, end: w.end }));
  words.forEach((w, i) => {
    const prevEnd = orig[i - 1]?.end ?? 0;
    const nextStart = orig[i + 1]?.start ?? Infinity;
    // Fin : vers l'avant.
    const endLimit = Math.min(w.end + MAX_EXTEND, (nextStart + w.end) / 2, nextStart - GUARD);
    let k = Math.floor(w.end / f.frame);
    let end = w.end;
    while ((k + 1) * f.frame <= endLimit && sounding(k) && !(f.db[k]! > (f.db[k - 1] ?? -Infinity) + RISE)) {
      end = (k + 1) * f.frame;
      k++;
    }
    // Début : vers l'arrière.
    const startLimit = Math.max(w.start - MAX_EXTEND, (prevEnd + w.start) / 2, prevEnd + GUARD, 0);
    k = Math.ceil(w.start / f.frame) - 1;
    let start = w.start;
    while (k * f.frame >= startLimit && sounding(k) && !(f.db[k]! > (f.db[k + 1] ?? -Infinity) + RISE)) {
      start = k * f.frame;
      k--;
    }
    if (end > w.end + 0.005) (w.end = end), moved++;
    if (start < w.start - 0.005) (w.start = start), moved++;
  });
  return moved;
}
