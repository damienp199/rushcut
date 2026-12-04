import { NATURAL_PAUSE } from "./bounds";
import type { Project } from "./project";

/** Types de coupes de Claude. « forme » = défauts de parole ; « fond » = discours resserré. */
export const CUT_TYPES = {
  "faux-départ": "forme",
  tic: "forme",
  "prise ratée": "forme",
  répétition: "fond",
  reformulation: "fond",
  transition: "fond",
  digression: "fond",
  exemple: "fond",
  superflu: "fond",
} as const;
export type CutType = keyof typeof CUT_TYPES;

export const cutFamily = (type: string | undefined): "forme" | "fond" | undefined =>
  type ? (CUT_TYPES[type as CutType] ?? "fond") : undefined;

/** Réponse de la passe Claude (voir engine/autoedit.ts). */
export interface EditResponse {
  breaks?: number[];
  emphasis?: number[];
  cuts?: ({ from: number; to: number; type?: string; reason?: string } | [number, number])[];
  keepPauses?: (number | string)[];
  hook?: string;
  notes?: string;
}

export interface EditStats {
  breaks: number;
  cuts: number;
  keptPauses: number;
  hook: string;
  notes: string;
}

/**
 * Applique la réponse de Claude au projet. Les décisions précédentes de Claude (coupes avec raison,
 * pauses gardées, coupures, mots-clés) sont remplacées ; les coupes manuelles sont conservées.
 */
export function applyEdit(p: Project, r: EditResponse): EditStats {
  const n = p.words.length;
  const valid = (i: unknown): i is number => Number.isInteger(i) && (i as number) >= 0 && (i as number) < n;

  for (const w of p.words) {
    if (w.cutType) {
      w.cut = false;
      delete w.cutType;
      delete w.cutReason;
    }
    w.breakAfter = false;
    w.emphasis = false;
  }
  for (const w of p.words) if (w.hold === "claude") delete w.hold;

  for (const i of r.breaks ?? []) if (valid(i)) p.words[i]!.breakAfter = true;
  for (const i of r.emphasis ?? []) if (valid(i)) p.words[i]!.emphasis = true;

  let cuts = 0;
  for (const c of r.cuts ?? []) {
    const { from, to, type, reason } = Array.isArray(c) ? { from: c[0], to: c[1], type: "faux-départ", reason: "" } : c;
    if (!valid(from) || !valid(to) || to < from || to - from > 300) continue;
    for (let i = from; i <= to; i++) {
      const w = p.words[i]!;
      if (w.cut) continue;
      w.cut = true;
      w.cutType = type ?? "superflu";
      w.cutReason = reason ?? "";
      cuts++;
    }
  }

  // Pause gardée : « P<i> » = le blanc après le mot i.
  let keptPauses = 0;
  for (const k of r.keepPauses ?? []) {
    const i = Number(String(k).replace(/^P/i, ""));
    const w = p.words[i];
    const next = p.words[i + 1];
    if (w && next && !w.hold && next.start - w.end >= NATURAL_PAUSE) {
      w.hold = "claude";
      keptPauses++;
    }
  }

  const hook = (r.hook ?? "").trim();
  if (hook && !p.hook.trim()) p.hook = hook;
  return { breaks: (r.breaks ?? []).filter(valid).length, cuts, keptPauses, hook, notes: r.notes ?? "" };
}

export interface CutGroup {
  type: string;
  family: "forme" | "fond";
  reason: string;
  /** Premier mot coupé. */
  first: number;
  seconds: number;
}

/** Coupes de Claude regroupées (mots consécutifs de même raison), avec la durée retirée. */
export function cutGroups(p: Project): CutGroup[] {
  const groups: (CutGroup & { last: number })[] = [];
  let current: (CutGroup & { last: number }) | null = null;
  p.words.forEach((w, i) => {
    if (w.cut && w.cutType && current && current.last === i - 1 && current.type === w.cutType && current.reason === (w.cutReason ?? "")) {
      current.last = i;
      current.seconds = w.end - p.words[current.first]!.start;
      return;
    }
    if (current) groups.push(current);
    current =
      w.cut && w.cutType
        ? { type: w.cutType, family: cutFamily(w.cutType)!, reason: w.cutReason ?? "", first: i, last: i, seconds: w.end - w.start }
        : null;
  });
  if (current) groups.push(current);
  return groups.map((g) => ({ type: g.type, family: g.family, reason: g.reason, first: g.first, seconds: g.seconds }));
}

/** « −24 s : 3 répétitions, 1 digression » */
export function cutSummary(p: Project): string {
  const groups = cutGroups(p);
  if (groups.length === 0) return "";
  const total = groups.reduce((s, g) => s + g.seconds, 0);
  const counts = new Map<string, number>();
  for (const g of groups) counts.set(g.type, (counts.get(g.type) ?? 0) + 1);
  const parts = [...counts].map(([t, c]) => `${c} ${t}${c > 1 && !t.endsWith("s") ? "s" : ""}`);
  return `−${Math.round(total)} s : ${parts.join(", ")}`;
}

/**
 * Corrige le texte des mots a..b (inclus) sans toucher au son : le nouveau texte est redécoupé en mots,
 * répartis sur la même durée au prorata de leur longueur. Les marques de coupe et de sous-titre du premier
 * mot sont gardées, ainsi que les frontières réglées du premier et du dernier mot.
 */
export function correctText(p: Project, a: number, b: number, text: string): void {
  const old = p.words.slice(a, b + 1);
  const first = old[0];
  const last = old[old.length - 1];
  if (!first || !last) return;
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return;
  const total = tokens.reduce((n, t) => n + t.length + 1, 0);
  const span = last.end - first.start;
  let cursor = first.start;
  const fresh = tokens.map((t, k) => {
    const len = ((t.length + 1) / total) * span;
    const w = {
      ...first,
      text: ` ${t}`,
      start: cursor,
      end: k === tokens.length - 1 ? last.end : cursor + len,
      breakAfter: k === tokens.length - 1 ? last.breakAfter : false,
      emphasis: old[Math.min(k, old.length - 1)]!.emphasis,
      startOffset: k === 0 ? first.startOffset : 0,
      endOffset: k === tokens.length - 1 ? last.endOffset : 0,
      hold: k === tokens.length - 1 ? last.hold : undefined,
    };
    cursor += len;
    return w;
  });
  p.words.splice(a, old.length, ...fresh);
}

/** Les mots a..b se fusionnent : exactement deux (jamais une phrase entière), tous deux gardés ou tous deux retirés. */
export function canMerge(p: Project, a: number, b: number): boolean {
  const ws = p.words.slice(a, b + 1);
  return ws.length === 2 && ws.every((w) => !!w.cut === !!ws[0]!.cut);
}

/** Fusionne les mots a..b en un seul (textes collés sans espace), du début du premier à la fin du dernier. */
export function mergeWords(p: Project, a: number, b: number): void {
  if (!canMerge(p, a, b)) return;
  correctText(p, a, b, p.words.slice(a, b + 1).map((w) => w.text.trim()).join(""));
}
