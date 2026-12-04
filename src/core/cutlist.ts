import { autoBounds, keptBounds, nextKept, NATURAL_PAUSE } from "./bounds";
import { cutFamily } from "./editing";
import type { Project } from "./project";

/**
 * Un passage retiré, tel que l'interface le montre : un blanc entre deux mots gardés, ou une suite de mots
 * retirés de même origine. Clé stable tant que le texte ne change pas : « g<mot avant le blanc> » ou
 * « w<premier mot retiré> ».
 */
export interface Cut {
  key: string;
  /** "pause" pour un blanc ; sinon le type de coupe de Claude, ou "manuel". */
  kind: string;
  family: "pause" | "forme" | "fond" | "manuel";
  by: "auto" | "claude" | "manuel";
  /** false = blanc gardé entier (montré pour pouvoir le retirer). */
  active: boolean;
  text: string;
  reason: string;
  /** Mots retirés (inclus), pour une coupe de mots. */
  words?: [number, number];
  /** Mots gardés de part et d'autre (-1 / words.length aux extrémités). */
  left: number;
  right: number;
  /** Passage retiré de la source (s). Pour un blanc gardé : ce qui serait retiré. */
  start: number;
  end: number;
  /** Mots de part et d'autre, pour situer la coupe. */
  before: string;
  after: string;
}

/** Même seuil que core/timeline.ts : tout ce que la vidéo retire est listé. */
const MIN_CUT = 0.005;

/** Toutes les coupes du projet, dans l'ordre de la vidéo (blancs gardés compris, inactifs). */
export function cutList(p: Project): Cut[] {
  const out: Cut[] = [];
  const n = p.words.length;
  const bounds = keptBounds(p);
  const textAround = (from: number, dir: 1 | -1) => {
    const parts: string[] = [];
    for (let i = from; i >= 0 && i < n && parts.length < 3; i += dir) {
      const t = p.words[i]!.text.trim();
      if (!p.words[i]!.cut && t) parts.push(t);
    }
    return (dir === 1 ? parts : parts.reverse()).join(" ");
  };

  // Chaque intervalle entre deux mots gardés consécutifs (i, k), extrémités de la vidéo comprises (-1, n).
  for (let i = -1; i < n; ) {
    let k = nextKept(p, i);
    if (k < 0) k = n;
    const start = i < 0 ? 0 : bounds[i]!.end;
    const end = k >= n ? p.duration : bounds[k]!.start;
    const around = { left: i, right: k, before: textAround(i, -1), after: textAround(k, 1) };
    if (k === i + 1) {
      // Tout passage retiré entre deux mots gardés (ou aux extrémités) a son marqueur, si court soit-il :
      // sinon la vidéo saute sans qu'on voie pourquoi. Un blanc gardé entier est montré inactif.
      const w = p.words[i];
      if (end - start > MIN_CUT) {
        out.push({ key: `g${i}`, kind: "pause", family: "pause", by: "auto", active: true, text: "", reason: "", start, end, ...around });
      } else if (w?.hold && k < n) {
        // Blanc gardé : on montre ce qui serait retiré sans le « hold ».
        const free = autoBounds({ ...p, words: p.words.map((x, j) => (j === i ? { ...x, hold: undefined } : x)) });
        const s = free[i]!.end + w.endOffset / 1000;
        const e = free[k]!.start + p.words[k]!.startOffset / 1000;
        if (p.words[k]!.start - w.end >= NATURAL_PAUSE && e - s > MIN_CUT)
          out.push({ key: `g${i}`, kind: "pause", family: "pause", by: w.hold === "claude" ? "claude" : "manuel", active: false, text: "", reason: w.hold === "claude" ? "Pause gardée par Claude pour le rythme." : "", start: s, end: e, ...around });
      }
    } else {
      // Mots retirés entre i et k, groupés par origine (même type et même raison).
      for (let a = i + 1; a < k; ) {
        const first = p.words[a]!;
        let b = a;
        while (b + 1 < k && (p.words[b + 1]!.cutType ?? "") === (first.cutType ?? "") && (p.words[b + 1]!.cutReason ?? "") === (first.cutReason ?? "")) b++;
        const byClaude = !!first.cutType;
        out.push({
          key: `w${a}`,
          kind: first.cutType ?? "manuel",
          family: byClaude ? (cutFamily(first.cutType) ?? "fond") : "manuel",
          by: byClaude ? "claude" : "manuel",
          active: true,
          text: p.words.slice(a, b + 1).map((x) => x.text.trim() || "≈").join(" "),
          reason: first.cutReason ?? "",
          words: [a, b],
          start,
          end,
          ...around,
        });
        a = b + 1;
      }
    }
    i = k;
  }
  return out;
}
