import type { Project } from "./project";
import { pauseKept } from "./prosody";

export interface Interval {
  start: number;
  end: number;
}

/** Morceau de la source conservé, placé sur la timeline de sortie. */
export interface Segment extends Interval {
  outStart: number;
  index: number;
  /** Cadrage zoomé (punch-in) sur ce segment. */
  zoomed: boolean;
  /** Début et fin (temps de sortie) du cadrage continu auquel appartient ce segment : le zoom lent s'y étale sans repartir à chaque coupe. */
  runStart: number;
  runEnd: number;
}

/** Un morceau gardé plus court que ça et sans aucun mot = souffle ou bruit : retiré. */
const MAX_WORDLESS = 1;
/** Durée minimale d'un cadrage avant de changer de zoom (évite les rafales). */
const ZOOM_MIN_HOLD = 2.5;
/** Un segment plus court ne déclenche jamais de changement de zoom. */
const ZOOM_MIN_SEGMENT = 0.8;

const MIN_CUT = 0.05;
const MIN_KEEP = 0.12;

/** Passages retirés de la source : blancs coupés (moins la marge) + mots coupés. */
export function removedIntervals(p: Project): Interval[] {
  const raw: Interval[] = [];
  for (const s of p.silences) {
    if (!s.cut) continue;
    // Air gardé selon le raccord (fin de phrase, virgule, pleine phrase, saut d'intonation), moitié de chaque côté.
    const pad = pauseKept(p, s) / 2;
    const start = s.start === 0 ? 0 : s.start + pad;
    const end = s.end >= p.duration ? p.duration : s.end - pad;
    if (end - start > MIN_CUT) raw.push({ start, end });
  }
  // Un mot coupé emporte la moitié de l'espace qui le sépare de ses voisins : rien du mot ne reste audible.
  p.words.forEach((w, i) => {
    if (!w.cut) return;
    const prev = p.words[i - 1];
    const next = p.words[i + 1];
    const start = prev && prev.end <= w.start ? (prev.end + w.start) / 2 : w.start;
    const end = next && next.start >= w.end ? (w.end + next.start) / 2 : w.end;
    raw.push({ start, end });
  });
  return merge(raw);
}

export function merge(list: Interval[]): Interval[] {
  const sorted = [...list].sort((a, b) => a.start - b.start);
  const out: Interval[] = [];
  for (const i of sorted) {
    const last = out[out.length - 1];
    if (last && i.start <= last.end + 0.02) last.end = Math.max(last.end, i.end);
    else out.push({ ...i });
  }
  return out;
}

/** Segments conservés, dans l'ordre, avec leur position dans la vidéo montée. */
export function segments(p: Project): Segment[] {
  const removed = removedIntervals(p);
  const keep: Interval[] = [];
  let cursor = 0;
  for (const r of removed) {
    if (r.start > cursor) keep.push({ start: cursor, end: r.start });
    cursor = Math.max(cursor, r.end);
  }
  if (cursor < p.duration) keep.push({ start: cursor, end: p.duration });

  const spoken = p.words.filter((w) => !w.cut);
  const hasWord = (k: Interval) => spoken.some((w) => w.start < k.end && w.end > k.start);

  let out = 0;
  let zoomed = false;
  let lastChange = 0;
  const list = keep
    .filter((k) => k.end - k.start >= MIN_KEEP)
    .filter((k) => k.end - k.start > MAX_WORDLESS || hasWord(k))
    .map((k, index) => {
      if (
        p.settings.zoom &&
        index > 0 &&
        out - lastChange >= ZOOM_MIN_HOLD &&
        k.end - k.start >= ZOOM_MIN_SEGMENT
      ) {
        zoomed = !zoomed;
        lastChange = out;
      }
      const seg = { ...k, outStart: out, index, zoomed: p.settings.zoom && zoomed, runStart: lastChange, runEnd: 0 };
      out += k.end - k.start;
      return seg;
    });
  // Fin de chaque cadrage = début du suivant (ou fin de la vidéo).
  for (let i = list.length - 1; i >= 0; i--) {
    const next = list[i + 1];
    list[i]!.runEnd = next && next.runStart === list[i]!.runStart ? next.runEnd : next ? next.outStart : out;
  }
  return list;
}

export function outputDuration(segs: Segment[]): number {
  const last = segs[segs.length - 1];
  return last ? last.outStart + (last.end - last.start) : 0;
}

/** Segment contenant t (temps source), ou undefined si t est dans un passage coupé. */
export function segmentAt(segs: Segment[], t: number): Segment | undefined {
  return segs.find((s) => t >= s.start && t < s.end);
}

/** Pendant la lecture de la source : où sauter si t tombe dans un passage coupé. null = rien à faire. */
export function skipTarget(segs: Segment[], t: number, duration: number): number | null {
  if (segmentAt(segs, t)) return null;
  const next = segs.find((s) => s.start > t);
  return next ? next.start : duration;
}

/** Temps source → temps de sortie. Un temps dans un passage coupé est ramené au début du segment suivant. */
export function toOutput(segs: Segment[], t: number): number {
  for (const s of segs) {
    if (t < s.start) return s.outStart;
    if (t < s.end) return s.outStart + (t - s.start);
  }
  return outputDuration(segs);
}

export interface CaptionWord {
  text: string;
  /** Index dans project.words. */
  wordIndex: number;
  start: number;
  end: number;
}

/** Groupe de mots affichés ensemble. Temps en secondes source. */
export interface Caption {
  words: CaptionWord[];
  start: number;
  end: number;
}

/** true si des coupures de sens (breakAfter) sont posées : elles priment sur la règle des N mots. */
export function hasSemanticBreaks(p: Project): boolean {
  return p.words.some((w) => w.breakAfter);
}

/**
 * Regroupe les mots conservés en sous-titres.
 * Avec coupures de sens : un groupe se termine sur breakAfter (ou une pause > 0,5 s, ou 6 mots en sécurité).
 * Sans : N mots max, coupés sur la ponctuation forte et les pauses.
 */
export function captions(p: Project, segs: Segment[]): Caption[] {
  const semantic = hasSemanticBreaks(p);
  const max = semantic ? 6 : p.settings.wordsPerCaption;
  const out: Caption[] = [];
  let current: CaptionWord[] = [];

  const flush = () => {
    const first = current[0];
    const last = current[current.length - 1];
    if (first && last) out.push({ words: current, start: first.start, end: last.end });
    current = [];
  };

  p.words.forEach((w, wordIndex) => {
    const text = w.text.trim();
    // Un mot non coupé reste toujours dans les sous-titres, même si son minutage tombe dans un blanc coupé.
    if (w.cut || !text) return;
    const prev = current[current.length - 1];
    if (prev && toOutput(segs, w.start) - toOutput(segs, prev.end) > 0.5) flush();
    current.push({ text, wordIndex, start: w.start, end: w.end });
    if (current.length >= max || (semantic ? w.breakAfter : /[.!?…]$/.test(text))) flush();
  });
  flush();
  return out;
}

/** Segment calé sur les images : la composition (vidéo) et le mixage (son) utilisent exactement ces bornes. */
export interface FrameSegment {
  seg: Segment;
  /** Première image de sortie (incluse) et dernière (exclue). */
  from: number;
  to: number;
  /** Image source de départ. */
  srcFrom: number;
}

export function frameSegments(segs: Segment[], fps: number): FrameSegment[] {
  return segs
    .map((seg) => ({
      seg,
      from: Math.round(seg.outStart * fps),
      to: Math.round((seg.outStart + seg.end - seg.start) * fps),
      srcFrom: Math.round(seg.start * fps),
    }))
    .filter((f) => f.to > f.from);
}

/** Temps de sortie → temps source (pour synchroniser la transcription avec la lecture). */
export function fromOutput(segs: Segment[], t: number): number {
  for (const s of segs) {
    const len = s.end - s.start;
    if (t < s.outStart + len) return s.start + Math.max(0, t - s.outStart);
  }
  const last = segs[segs.length - 1];
  return last ? last.end : 0;
}

export interface TimedWord {
  text: string;
  wordIndex: number;
  emphasis: boolean;
  /** Apparition du mot, en temps de sortie (s). */
  at: number;
}

/** Sous-titre placé sur la timeline de sortie. */
export interface TimedCaption {
  words: TimedWord[];
  start: number;
  end: number;
}

/** Sous-titres en temps de sortie, prêts à afficher : chacun disparaît au plus tard quand le suivant apparaît. */
export function timedCaptions(p: Project, segs: Segment[]): TimedCaption[] {
  const caps = captions(p, segs);
  const starts = caps.map((c) => toOutput(segs, c.start));
  return caps.map((c, i) => {
    const start = starts[i]!;
    const next = starts[i + 1] ?? Infinity;
    return {
      start,
      end: Math.max(start + 0.2, Math.min(toOutput(segs, c.end) + 0.25, next)),
      words: c.words.map((w, wi) => ({
        text: w.text,
        wordIndex: w.wordIndex,
        emphasis: p.words[w.wordIndex]?.emphasis ?? false,
        at: wi === 0 ? start : Math.max(start, toOutput(segs, w.start)),
      })),
    };
  });
}

/** Version de l'assemblage du montage : l'incrémenter fait réassembler les montages en cache. */
export const MONTAGE_VERSION = 2;

/**
 * Empreinte du montage (fichier lu + bornes des segments) : change dès qu'une coupe change.
 * Sert à savoir si le fichier de montage continu (engine/montage.ts) est à jour.
 */
export function montageKey(source: string, segs: Segment[], fps: number): string {
  const text = `${MONTAGE_VERSION}|${source}|` + frameSegments(segs, fps).map((f) => `${f.srcFrom}:${f.to - f.from}`).join(",");
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}
