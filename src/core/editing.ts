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
    // Une coupe validée par l'utilisateur reste telle quelle.
    if (w.cutType && !w.accepted) {
      w.cut = false;
      delete w.cutType;
      delete w.cutReason;
    }
    w.breakAfter = false;
    w.emphasis = false;
  }
  for (const s of p.silences) {
    if (s.keptByClaude) {
      s.cut = true;
      delete s.keptByClaude;
    }
  }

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

  let keptPauses = 0;
  for (const k of r.keepPauses ?? []) {
    const s = p.silences[Number(String(k).replace(/^P/i, ""))];
    if (s && s.start > 0 && s.end < p.duration && s.cut) {
      s.cut = false;
      s.keptByClaude = true;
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
