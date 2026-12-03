import { cutFamily } from "./editing";
import type { Adjust, Project } from "./project";
import { pauseKept } from "./prosody";
import type { Interval } from "./timeline";

/**
 * Une coupe, telle que l'interface la montre et la règle : un blanc, ou une suite de mots coupés
 * de même origine. Clé stable : « s<indice du blanc> » ou « w<indice du premier mot> ».
 */
export interface Cut {
  key: string;
  /** "pause" pour un blanc ; sinon le type de coupe de Claude, ou "manuel". */
  kind: string;
  family: "pause" | "forme" | "fond" | "manuel";
  by: "auto" | "claude" | "manuel";
  /** Coupe de Claude pas encore validée (elle s'applique quand même ; l'interface invite à la revoir). */
  suggested: boolean;
  /** false = blanc gardé (montré pour pouvoir le couper). */
  active: boolean;
  text: string;
  reason: string;
  /** Mots concernés (inclus), pour une coupe de mots. */
  words?: [number, number];
  /** Indice du blanc, pour une coupe de blanc. */
  silence?: number;
  /** Passage retiré de la source (s), réglages compris. */
  start: number;
  end: number;
  /** Passage retiré avant réglages manuels (s) : référence de l'éditeur de raccord. */
  baseStart: number;
  baseEnd: number;
  adjust: Adjust;
  /** Mots de part et d'autre, pour situer la coupe. */
  before: string;
  after: string;
}

const MIN_CUT = 0.05;

/** Air gardé imposé par un réglage manuel (s). */
const AIR = { serre: 0.12, virgule: 0.2, phrase: 0.3 } as const;

const noAdjust: Adjust = { start: 0, end: 0 };

/** Toutes les coupes du projet, dans l'ordre de la vidéo (blancs gardés compris, inactifs). */
export function cutList(p: Project): Cut[] {
  const out: Cut[] = [];
  const kept = (i: number) => p.words[i] && !p.words[i]!.cut;
  const textAround = (from: number, dir: 1 | -1) => {
    const parts: string[] = [];
    for (let i = from; i >= 0 && i < p.words.length && parts.length < 3; i += dir) {
      const t = p.words[i]!.text.trim();
      if (!p.words[i]!.cut && t) parts.push(t);
    }
    return (dir === 1 ? parts : parts.reverse()).join(" ");
  };
  const wordBefore = (t: number) => {
    let k = -1;
    p.words.forEach((w, i) => {
      if (w.end <= t + 0.05) k = i;
    });
    return k;
  };

  p.silences.forEach((s, i) => {
    const key = `s${i}`;
    const adjust = p.adjust[key] ?? noAdjust;
    const keep = adjust.air ? AIR[adjust.air] : pauseKept(p, s);
    const baseStart = s.start === 0 ? 0 : s.start + keep / 2;
    const baseEnd = s.end >= p.duration ? p.duration : s.end - keep / 2;
    if (baseEnd - baseStart <= MIN_CUT && s.cut) return;
    const k = wordBefore(s.start);
    out.push({
      key,
      kind: "pause",
      family: "pause",
      by: s.keptByClaude ? "claude" : "auto",
      suggested: false,
      active: s.cut,
      text: "",
      reason: s.keptByClaude ? "Pause gardée par Claude pour le rythme." : "",
      silence: i,
      baseStart,
      baseEnd,
      start: baseStart + adjust.start / 1000,
      end: baseEnd + adjust.end / 1000,
      adjust,
      before: textAround(k, -1),
      after: textAround(k + 1, 1),
    });
  });

  for (let i = 0; i < p.words.length; i++) {
    const w = p.words[i]!;
    if (!w.cut) continue;
    let j = i;
    while (
      j + 1 < p.words.length &&
      p.words[j + 1]!.cut &&
      (p.words[j + 1]!.cutType ?? "") === (w.cutType ?? "") &&
      (p.words[j + 1]!.cutReason ?? "") === (w.cutReason ?? "")
    )
      j++;
    const first = p.words[i]!;
    const last = p.words[j]!;
    const prev = p.words[i - 1];
    const next = p.words[j + 1];
    // La coupe emporte la moitié de l'espace qui la sépare de ses voisins : rien du mot ne reste audible.
    const baseStart = prev && prev.end <= first.start ? (prev.end + first.start) / 2 : first.start;
    const baseEnd = next && next.start >= last.end ? (last.end + next.start) / 2 : last.end;
    const key = `w${i}`;
    const adjust = p.adjust[key] ?? noAdjust;
    const byClaude = !!first.cutType;
    out.push({
      key,
      kind: first.cutType ?? "manuel",
      family: byClaude ? (cutFamily(first.cutType) ?? "fond") : "manuel",
      by: byClaude ? "claude" : "manuel",
      suggested: byClaude && !first.accepted,
      active: true,
      text: p.words.slice(i, j + 1).map((x) => x.text.trim() || "≈").join(" "),
      reason: first.cutReason ?? "",
      words: [i, j],
      baseStart,
      baseEnd,
      start: baseStart + adjust.start / 1000,
      end: baseEnd + adjust.end / 1000,
      adjust,
      before: textAround(i - 1, -1),
      after: textAround(j + 1, 1),
    });
    i = j;
    void kept;
  }
  return out.sort((a, b) => a.baseStart - b.baseStart);
}

/** Passages retirés de la source, un par coupe active (non fusionnés), avec le fondu imposé s'il y en a un. */
export function cutIntervals(p: Project): (Interval & { fade?: number })[] {
  return cutList(p)
    .filter((c) => c.active && c.end - c.start > MIN_CUT)
    .map((c) => ({ start: Math.max(0, c.start), end: Math.min(p.duration, c.end), ...(c.adjust.fade && { fade: c.adjust.fade / 1000 }) }));
}
