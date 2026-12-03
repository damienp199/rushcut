import type { Project } from "./project";
import { airAfter } from "./prosody";

/**
 * Frontières des mots (ADR-0011) : chaque mot gardé a un début et une fin ; tout ce qui est hors de ces
 * frontières est retiré. Les frontières automatiques partent de l'alignement (start/end = la voix) et
 * englobent l'air à garder ; les réglages manuels (startOffset/endOffset, ms) s'y ajoutent.
 */

export interface Bounds {
  start: number;
  end: number;
}

/** Blanc plus court : pause naturelle de la phrase, gardée entière (s). */
export const NATURAL_PAUSE = 0.4;
/** Durée minimale d'un mot gardé (s). */
export const MIN_WORD = 0.04;

/** Indice du mot gardé suivant (ou -1). */
export function nextKept(p: Project, i: number): number {
  for (let k = i + 1; k < p.words.length; k++) if (!p.words[k]!.cut) return k;
  return -1;
}

/** Indice du mot gardé précédent (ou -1). */
export function prevKept(p: Project, i: number): number {
  for (let k = i - 1; k >= 0; k--) if (!p.words[k]!.cut) return k;
  return -1;
}

/**
 * Frontières automatiques de chaque mot. Entre deux mots gardés voisins, un blanc court (pause naturelle) ou
 * gardé (hold) reste entier ; un blanc plus long est réduit à l'air de la ponctuation, partagé entre les deux
 * mots. Quand des mots retirés les séparent, chacun garde la moitié de cet air, prise dans son propre blanc.
 */
export function autoBounds(p: Project): Bounds[] {
  const w = p.words;
  const out: Bounds[] = w.map((x) => ({ start: x.start, end: x.end }));
  const pad = p.settings.padding;
  const first = nextKept(p, -1);
  if (first >= 0) out[first]!.start = Math.max(0, w[first]!.start - Math.min(pad, w[first]!.start - (w[first - 1]?.end ?? 0)));
  for (let i = first; i >= 0; ) {
    const k = nextKept(p, i);
    if (k < 0) {
      const limit = w[i + 1]?.start ?? p.duration;
      out[i]!.end = Math.min(p.duration, w[i]!.end + Math.max(0, Math.min(pad, limit - w[i]!.end)));
      break;
    }
    const a = w[i]!;
    const b = w[k]!;
    if (k === i + 1) {
      const gap = b.start - a.end;
      if (gap > 0) {
        const air = a.hold || gap < NATURAL_PAUSE ? gap : Math.min(gap, airAfter(p, i));
        out[i]!.end = a.end + air / 2;
        out[k]!.start = b.start - air / 2;
      }
    } else {
      const half = airAfter(p, i) / 2;
      out[i]!.end = a.end + Math.max(0, Math.min(half, w[i + 1]!.start - a.end));
      out[k]!.start = b.start - Math.max(0, Math.min(half, b.start - w[k - 1]!.end));
    }
    i = k;
  }
  return out;
}

/**
 * Frontières effectives des mots gardés (réglages manuels compris). Un mot ne déborde jamais sur ses voisins :
 * ni sur la frontière d'un mot gardé, ni sur la voix d'un mot retiré.
 */
export function keptBounds(p: Project): Bounds[] {
  const w = p.words;
  const out = autoBounds(p).map((b, i) => ({ start: b.start + w[i]!.startOffset / 1000, end: b.end + w[i]!.endOffset / 1000 }));
  w.forEach((x, i) => {
    if (x.cut) return;
    const o = out[i]!;
    o.start = Math.max(o.start, 0);
    o.end = Math.min(o.end, p.duration);
    // Mot gardé suivant (les mots retirés entre les deux ne bloquent pas : y pousser une frontière en récupère
    // une partie). S'ils se chevauchent, la frontière déplacée à la main cède ; si les deux l'ont été, elles se
    // rejoignent.
    const k = nextKept(p, i);
    if (k >= 0) {
      const n = out[k]!;
      if (o.end > n.start) {
        const mine = x.endOffset !== 0;
        const theirs = w[k]!.startOffset !== 0;
        if (mine && !theirs) o.end = n.start;
        else if (theirs && !mine) n.start = o.end;
        else o.end = n.start = (o.end + n.start) / 2;
      }
    }
    if (o.end - o.start < MIN_WORD) {
      if (x.startOffset !== 0) o.start = o.end - MIN_WORD;
      else o.end = o.start + MIN_WORD;
    }
  });
  return out;
}

/**
 * Plage permise (s) pour la frontière d'un mot : jusqu'à la frontière du mot gardé voisin (on peut entrer dans
 * un passage retiré), et jamais au-delà de l'autre bord du mot.
 */
export function cursorRange(p: Project, i: number, edge: "start" | "end", bounds: Bounds[] = keptBounds(p)): { lo: number; hi: number } {
  const b = bounds[i]!;
  if (edge === "start") {
    const k = prevKept(p, i);
    const lo = k < 0 ? 0 : bounds[k]!.end;
    return { lo, hi: Math.max(lo, b.end - MIN_WORD) };
  }
  const k = nextKept(p, i);
  const hi = k < 0 ? p.duration : bounds[k]!.start;
  return { lo: Math.min(hi, b.start + MIN_WORD), hi };
}

/** Passages retirés (s), dans l'ordre : tout ce qui est hors des frontières des mots gardés. */
export function removedRanges(p: Project): Bounds[] {
  const b = keptBounds(p);
  const out: Bounds[] = [];
  let cursor = 0;
  p.words.forEach((w, i) => {
    if (w.cut) return;
    if (b[i]!.start > cursor) out.push({ start: cursor, end: b[i]!.start });
    cursor = Math.max(cursor, b[i]!.end);
  });
  if (cursor < p.duration) out.push({ start: cursor, end: p.duration });
  return out;
}

/**
 * Air disponible autour d'un raccord (s) : le silence réel après la voix de i et avant celle de k. Deux mots
 * voisins partagent le même blanc ; séparés par des mots retirés, chacun a le sien.
 */
export function blankRoom(p: Project, i: number, k: number) {
  const w = p.words;
  if (k === i + 1) {
    const gap = Math.max(0, w[k]!.start - w[i]!.end);
    return { after: gap, before: gap, shared: gap };
  }
  return { after: Math.max(0, w[i + 1]!.start - w[i]!.end), before: Math.max(0, w[k]!.start - w[k - 1]!.end), shared: Infinity };
}

/**
 * Donne au blanc entre i et k la durée t (s) : l'air est pris de part et d'autre, dans le silence réel.
 * t = 0 retire le blanc. Remplace un éventuel « blanc gardé ».
 */
export function setBlank(p: Project, i: number, k: number, t: number): void {
  delete p.words[i]!.hold;
  const auto = autoBounds(p);
  const r = blankRoom(p, i, k);
  const total = Math.max(0, Math.min(t, r.shared, r.after + r.before));
  let a = Math.min(r.after, total / 2);
  const b = Math.min(r.before, total - a);
  a = Math.min(r.after, total - b);
  p.words[i]!.endOffset = Math.round((p.words[i]!.end + a - auto[i]!.end) * 1000);
  p.words[k]!.startOffset = Math.round((p.words[k]!.start - b - auto[k]!.start) * 1000);
}

