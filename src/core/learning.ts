import type { Project } from "./project";

/**
 * Ce que l'utilisateur corrige dans ce que la machine a proposé : de quoi régler le raccord et la passe Claude.
 * Chaque correction est rangée sous la version du système qui a produit la décision corrigée (ADR 0027) : on ne
 * compare que des vidéos d'une même version, et la version précédente sert de repère.
 * - Frontières : un décalage manuel (startOffset / endOffset) est exactement l'erreur de la frontière automatique.
 * - Montage : écart entre la photo de la passe Claude (reference.json) et le montage validé.
 */

/**
 * Version de chaque système automatique : à incrémenter à chaque changement de fond de ce qu'il produit, pas pour un
 * simple refactor (sinon ses repères sont perdus pour rien).
 * - montage : la passe Claude, son prompt et ce qu'on lui montre (engine/autoedit.ts). La version complète y ajoute
 *   l'empreinte d'instructions/montage.md, qui change seule.
 * - frontieres : les frontières automatiques (engine/align.ts, core/raccord.ts, core/cuts.ts, core/bounds.ts).
 */
export const VERSIONS = { montage: 1, frontieres: 1 } as const;

/** Photo des décisions de la passe Claude, par mot. */
export interface Reference {
  at: string;
  /** Version du montage qui les a prises ; absente = photo d'avant les versions, ignorée. */
  montage?: string;
  hook?: string;
  words: { text: string; start?: number; end?: number; cut: boolean; cutType?: string; cutReason?: string; breakAfter: boolean; emphasis: boolean; hold?: boolean }[];
}

export function reference(p: Project, montage: string): Reference {
  return {
    at: new Date().toISOString(),
    montage,
    hook: p.hook,
    words: p.words.map((w) => ({
      text: w.text,
      start: w.start,
      end: w.end,
      cut: w.cut,
      ...(w.cutType && { cutType: w.cutType, cutReason: w.cutReason ?? "" }),
      breakAfter: w.breakAfter,
      emphasis: w.emphasis,
      hold: !!w.hold,
    })),
  };
}

/** Famille du son qui termine (ou commence) un mot : les erreurs de l'alignement en dépendent. */
export function soundClass(text: string, edge: "start" | "end"): "sifflante" | "occlusive" | "voyelle" | "autre" {
  const t = text
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z]/g, "");
  if (!t) return "autre";
  // En fin de mot, les lettres muettes (e, s, t, x, nt…) cachent le son réel : on regarde le dernier son probable.
  const tail = edge === "end" ? t.replace(/(es|e|s|x|nt|ts|ds)$/, "") || t : t;
  const c = edge === "end" ? tail[tail.length - 1]! : t[0]!;
  if ("sfzjvc".includes(c) || (edge === "start" && t.startsWith("ch"))) return "sifflante";
  if ("ptkbdgq".includes(c)) return "occlusive";
  if ("aeiouy".includes(c)) return "voyelle";
  return "autre";
}

export interface Bound {
  edge: "start" | "end";
  cls: string;
  ms: number;
}

/** Décalages manuels des frontières (ms), par bord et par famille de son. */
export function boundCorrections(p: Project): Bound[] {
  const out: Bound[] = [];
  for (const w of p.words) {
    if (w.cut) continue;
    if (w.startOffset) out.push({ edge: "start", cls: soundClass(w.text, "start"), ms: w.startOffset });
    if (w.endOffset) out.push({ edge: "end", cls: soundClass(w.text, "end"), ms: w.endOffset });
  }
  return out;
}

export interface MontageCorrections {
  /** Coupes de la passe Claude, par type : gardées ou remises. */
  cuts: Record<string, { kept: number; restored: number }>;
  /** Passages retirés après la passe (à la main ou par le chat) : ce qu'elle a raté ; nombre et durée (s). */
  missed: { count: number; seconds: number };
  captions: { breaksAdded: number; breaksRemoved: number; emphasisAdded: number; emphasisRemoved: number };
  pauses: { added: number; removed: number };
  hookChanged: boolean;
  /** Les corrections en contexte (texte gardé autour), pour régler instructions/montage.md. */
  examples: string[];
}

/**
 * Mot de la photo qui correspond à chaque mot du montage, par le temps : corriger ou fusionner des mots change
 * leur nombre, jamais leur place dans la vidéo brute.
 */
function matchReference(p: Project, ref: Reference): (Reference["words"][number] | undefined)[] {
  // Le dernier mot de la photo qui commence avant lui : une fusion garde le début du premier mot.
  let k = 0;
  return p.words.map((w) => {
    while (k < ref.words.length - 1 && (ref.words[k + 1]!.start ?? Infinity) <= w.start + 0.01) k++;
    const r = ref.words[k];
    return r && r.start !== undefined && r.start <= w.start + 0.01 ? r : undefined;
  });
}

/** Suites de mots consécutifs vérifiant pred, de même valeur de clé. */
function groups(n: number, pred: (i: number) => boolean, key: (i: number) => string): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < n; i++) {
    if (!pred(i)) continue;
    const last = out[out.length - 1];
    if (last && last[last.length - 1] === i - 1 && key(i) === key(i - 1)) last.push(i);
    else out.push([i]);
  }
  return out;
}

/** Écarts entre la photo de la passe Claude et le montage ; null sans photo versionnée. */
export function montageCorrections(p: Project, ref: Reference | null): MontageCorrections | null {
  if (!ref?.montage) return null;
  const r = matchReference(p, ref);
  const W = p.words;
  const text = (a: number, b: number) =>
    W.slice(a, b + 1)
      .map((w) => w.text.trim() || "≈")
      .join(" ");
  const kept = (from: number, to: number, take: "before" | "after") => {
    const ids: number[] = [];
    for (let i = take === "before" ? from - 1 : to + 1; i >= 0 && i < W.length && ids.length < 8; i += take === "before" ? -1 : 1) if (!W[i]!.cut) ids.push(i);
    return (take === "before" ? ids.reverse() : ids).map((i) => W[i]!.text.trim()).join(" ");
  };
  const example = (g: number[], label: string) => `${label} : …${kept(g[0]!, g[g.length - 1]!, "before")} [[${text(g[0]!, g[g.length - 1]!)}]] ${kept(g[0]!, g[g.length - 1]!, "after")}…`;

  const cuts: MontageCorrections["cuts"] = {};
  const examples: string[] = [];
  for (const g of groups(W.length, (i) => !!r[i]?.cut, (i) => `${r[i]!.cutType}|${r[i]!.cutReason}|${W[i]!.cut}`)) {
    const ref0 = r[g[0]!]!;
    const type = ref0.cutType ?? "?";
    const c = (cuts[type] ??= { kept: 0, restored: 0 });
    if (W[g[0]!]!.cut) c.kept++;
    else {
      c.restored++;
      examples.push(example(g, `remis · ${type}${ref0.cutReason ? ` (« ${ref0.cutReason} »)` : ""}`));
    }
  }

  const missedGroups = groups(W.length, (i) => W[i]!.cut && !!r[i] && !r[i]!.cut, () => "");
  for (const g of missedGroups) examples.push(example(g, "retiré en plus"));
  const missed = { count: missedGroups.length, seconds: missedGroups.reduce((s, g) => s + (W[g[g.length - 1]!]!.end - W[g[0]!]!.start), 0) };

  const captions = { breaksAdded: 0, breaksRemoved: 0, emphasisAdded: 0, emphasisRemoved: 0 };
  const pauses = { added: 0, removed: 0 };
  W.forEach((w, i) => {
    const x = r[i];
    if (w.cut || !x) return;
    if (w.breakAfter && !x.breakAfter) captions.breaksAdded++;
    if (!w.breakAfter && x.breakAfter) captions.breaksRemoved++;
    if (w.emphasis && !x.emphasis) captions.emphasisAdded++;
    if (!w.emphasis && x.emphasis) captions.emphasisRemoved++;
    if (w.hold && !x.hold) pauses.added++;
    if (!w.hold && x.hold) pauses.removed++;
  });
  const hookChanged = (ref.hook ?? "").trim() !== p.hook.trim();
  if (hookChanged) examples.push(`accroche : « ${(ref.hook ?? "").trim()} » → « ${p.hook.trim()} »`);
  return { cuts, missed, captions, pauses, hookChanged, examples };
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)]! : 0;
};
const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;

function boundsSummary(b: Bound[]): string[] {
  const lines = [`  réglées à la main : ${b.length}`];
  for (const edge of ["start", "end"] as const)
    for (const cls of ["sifflante", "occlusive", "voyelle", "autre"]) {
      const ms = b.filter((x) => x.edge === edge && x.cls === cls).map((x) => x.ms);
      const m = median(ms);
      if (ms.length) lines.push(`  ${edge === "start" ? "début" : "fin"} · ${cls} : ${ms.length} × médiane ${m > 0 ? "+" : ""}${m} ms`);
    }
  return lines;
}

function montageSummary(all: MontageCorrections[]): string[] {
  const types = new Map<string, { kept: number; restored: number }>();
  for (const c of all)
    for (const [t, v] of Object.entries(c.cuts)) {
      const cur = types.get(t) ?? { kept: 0, restored: 0 };
      types.set(t, { kept: cur.kept + v.kept, restored: cur.restored + v.restored });
    }
  const total = [...types.values()].reduce((s, v) => s + v.kept + v.restored, 0);
  const restored = [...types.values()].reduce((s, v) => s + v.restored, 0);
  const lines = [`  coupes de Claude : ${total}, remises ${restored} (${Math.round((100 * restored) / Math.max(1, total))} %)`];
  for (const [t, v] of types) lines.push(`    ${t} : ${v.kept} gardées, ${v.restored} remises`);
  const sum = <K extends string>(get: (c: MontageCorrections) => Record<K, number>, k: K) => all.reduce((s, c) => s + get(c)[k], 0);
  lines.push(`  retirées en plus : ${sum((c) => c.missed, "count")}, ${sum((c) => c.missed, "seconds").toFixed(1)} s`);
  lines.push(`  fins de sous-titre : +${sum((c) => c.captions, "breaksAdded")} −${sum((c) => c.captions, "breaksRemoved")} ; mots clés : +${sum((c) => c.captions, "emphasisAdded")} −${sum((c) => c.captions, "emphasisRemoved")}`);
  lines.push(`  pauses gardées : +${sum((c) => c.pauses, "added")} −${sum((c) => c.pauses, "removed")} ; accroches réécrites : ${all.filter((c) => c.hookChanged).length}`);
  return lines;
}

export interface Validated {
  project: Project;
  reference: Reference | null;
}

/**
 * Bilan des vidéos validées : pour chaque système, la version actuelle et la précédente (le repère). La précédente
 * est la dernière utilisée avant l'actuelle. `examples` : les corrections en contexte de la version actuelle.
 */
export function bilan(videos: Validated[], current: { montage: string; frontieres: number }, examples = false): string {
  const lines: string[] = [];

  const byMontage = new Map<string, { at: string; c: MontageCorrections[] }>();
  for (const v of videos) {
    const c = montageCorrections(v.project, v.reference);
    if (!c) continue;
    const g = byMontage.get(v.reference!.montage!) ?? { at: "", c: [] };
    g.c.push(c);
    if (v.reference!.at > g.at) g.at = v.reference!.at;
    byMontage.set(v.reference!.montage!, g);
  }
  const prevMontage = [...byMontage].filter(([k]) => k !== current.montage).sort((a, b) => b[1].at.localeCompare(a[1].at))[0];
  const cur = byMontage.get(current.montage)?.c ?? [];
  lines.push(`Montage ${current.montage} (actuel) : ${plural(cur.length, "vidéo")}`, ...(cur.length ? montageSummary(cur) : []));
  if (prevMontage) lines.push(`Montage ${prevMontage[0]} (précédent) : ${plural(prevMontage[1].c.length, "vidéo")}`, ...montageSummary(prevMontage[1].c));

  const byBounds = new Map<number, Bound[][]>();
  for (const v of videos) if (v.project.frontieres !== undefined) byBounds.set(v.project.frontieres, [...(byBounds.get(v.project.frontieres) ?? []), boundCorrections(v.project)]);
  const prevBounds = [...byBounds.keys()].filter((k) => k < current.frontieres).sort((a, b) => b - a)[0];
  const curB = byBounds.get(current.frontieres) ?? [];
  lines.push(`Frontières v${current.frontieres} (actuelles) : ${plural(curB.length, "vidéo")}`, ...(curB.length ? boundsSummary(curB.flat()) : []));
  if (prevBounds !== undefined) lines.push(`Frontières v${prevBounds} (précédentes) : ${plural(byBounds.get(prevBounds)!.length, "vidéo")}`, ...boundsSummary(byBounds.get(prevBounds)!.flat()));

  if (examples) {
    const ex = cur.flatMap((c) => c.examples);
    lines.push("", `Corrections du montage ${current.montage} :`, ...(ex.length ? ex.map((e) => `- ${e}`) : ["(aucune)"]));
  }
  return lines.join("\n");
}
