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
 * Place la frontière d'un mot à t (s). Si le mot gardé voisin la touche (aucun passage retiré entre eux), la
 * frontière est partagée : les deux mots bougent ensemble, jusqu'à la poignée suivante (l'autre bord de l'un
 * ou l'autre). Sinon, elle va jusqu'à la frontière du voisin.
 */
export function moveFrontier(p: Project, i: number, edge: "start" | "end", t: number): void {
  const kb = keptBounds(p);
  const auto = autoBounds(p);
  const w = p.words;
  const j = edge === "start" ? prevKept(p, i) : nextKept(p, i);
  const shared = j >= 0 && Math.abs(edge === "start" ? kb[j]!.end - kb[i]!.start : kb[j]!.start - kb[i]!.end) < 0.002;
  if (shared) {
    const lo = edge === "start" ? kb[j]!.start + MIN_WORD : kb[i]!.start + MIN_WORD;
    const hi = edge === "start" ? kb[i]!.end - MIN_WORD : kb[j]!.end - MIN_WORD;
    const x = Math.min(hi, Math.max(lo, t));
    const [a, b] = edge === "start" ? [j, i] : [i, j];
    w[a]!.endOffset = Math.round((x - auto[a]!.end) * 1000);
    w[b]!.startOffset = Math.round((x - auto[b]!.start) * 1000);
    return;
  }
  const r = cursorRange(p, i, edge, kb);
  const x = Math.min(r.hi, Math.max(r.lo, t));
  if (edge === "start") w[i]!.startOffset = Math.round((x - auto[i]!.start) * 1000);
  else w[i]!.endOffset = Math.round((x - auto[i]!.end) * 1000);
}

/** Largeur d'un silence coupé à une frontière (s). */
export const NEW_SILENCE = 0.1;

/** Mot gardé voisin d'une frontière, et si les deux se touchent (frontière partagée). */
export function frontierNeighbour(p: Project, i: number, edge: "start" | "end", kb: Bounds[] = keptBounds(p)): { j: number; shared: boolean } {
  const j = edge === "start" ? prevKept(p, i) : nextKept(p, i);
  if (j < 0) return { j, shared: false };
  const gap = edge === "start" ? kb[i]!.start - kb[j]!.end : kb[j]!.start - kb[i]!.end;
  return { j, shared: Math.abs(gap) < 0.002 };
}

/**
 * Coupe un silence à une frontière partagée : la piste est coupée sur NEW_SILENCE autour de la frontière, qui
 * devient deux poignées (fin du mot d'avant, début du mot d'après). La vidéo raccourcit d'autant.
 */
export function cutSilence(p: Project, i: number, edge: "start" | "end"): boolean {
  const kb = keptBounds(p);
  const { j, shared } = frontierNeighbour(p, i, edge, kb);
  if (!shared) return false;
  const [a, b] = edge === "start" ? [j, i] : [i, j];
  const x = kb[a]!.end;
  const auto = autoBounds(p);
  const end = Math.max(kb[a]!.start + MIN_WORD, x - NEW_SILENCE / 2);
  const start = Math.min(kb[b]!.end - MIN_WORD, x + NEW_SILENCE / 2);
  p.words[a]!.endOffset = Math.round((end - auto[a]!.end) * 1000);
  p.words[b]!.startOffset = Math.round((start - auto[b]!.start) * 1000);
  return true;
}

/** Referme le silence coupé entre deux mots voisins : la piste revient en entier, les deux poignées se rejoignent. */
export function closeSilence(p: Project, i: number, edge: "start" | "end"): boolean {
  const kb = keptBounds(p);
  const { j, shared } = frontierNeighbour(p, i, edge, kb);
  const [a, b] = edge === "start" ? [j, i] : [i, j];
  if (j < 0 || shared || b !== a + 1) return false;
  delete p.words[a]!.hold;
  const auto = autoBounds(p);
  const x = (kb[a]!.end + kb[b]!.start) / 2;
  p.words[a]!.endOffset = Math.round((x - auto[a]!.end) * 1000);
  p.words[b]!.startOffset = Math.round((x - auto[b]!.start) * 1000);
  return true;
}

/**
 * Garde (ou retire à nouveau) le blanc entre deux mots gardés voisins left et right (-1 / words.length aux
 * extrémités). Garder rend tout le passage : les frontières réglées à la main de ce côté reviennent à zéro, et
 * aux extrémités le premier / dernier mot s'étend jusqu'au bord de la vidéo.
 */
export function keepPause(p: Project, left: number, right: number, on: boolean): void {
  const w = p.words[left];
  if (!on) {
    if (w) delete w.hold;
    return;
  }
  const auto = autoBounds(p);
  if (w) {
    w.hold = "user";
    w.endOffset = 0;
  } else if (p.words[right]) p.words[right]!.startOffset = -Math.round(auto[right]!.start * 1000);
  const r = p.words[right];
  if (r && w) r.startOffset = 0;
  else if (w) w.endOffset = Math.round((p.duration - auto[left]!.end) * 1000);
}
