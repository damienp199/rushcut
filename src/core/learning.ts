import type { Project } from "./project";

/**
 * Ce que l'utilisateur corrige dans ce que la machine a proposé : de quoi régler le découpage et la passe Claude.
 * - Frontières : un décalage manuel (startOffset / endOffset) est exactement l'erreur de la frontière automatique.
 * - Coupes de Claude : un passage retiré par Claude reste marqué (cutType) même remis ; remis = coupe de trop.
 * - Coupes manuelles (sans cutType) : ce que Claude a raté.
 * - Avec la photo de la passe Claude (reference.json) : fins de sous-titre et mots clés ajoutés ou enlevés.
 */

/** Photo des décisions de la machine après une passe Claude, par mot. */
export interface Reference {
  at: string;
  words: { text: string; cut: boolean; cutType?: string; breakAfter: boolean; emphasis: boolean }[];
}

export function reference(p: Project): Reference {
  return {
    at: new Date().toISOString(),
    words: p.words.map((w) => ({ text: w.text, cut: w.cut, ...(w.cutType && { cutType: w.cutType }), breakAfter: w.breakAfter, emphasis: w.emphasis })),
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

export interface Corrections {
  /** Décalages manuels des frontières (ms), par bord et par famille de son. */
  bounds: { edge: "start" | "end"; cls: string; ms: number }[];
  /** Passages retirés par Claude, gardés ou remis, par type. */
  claudeCuts: Record<string, { kept: number; restored: number }>;
  /** Passages retirés à la main (ratés par Claude) : nombre et durée (s). */
  manual: { count: number; seconds: number };
  /** Écarts avec la photo de la passe Claude (null si pas de photo ou texte modifié depuis). */
  captions: { breaksAdded: number; breaksRemoved: number; emphasisAdded: number; emphasisRemoved: number } | null;
}

/** Groupes de mots consécutifs vérifiant pred, de même valeur de clé. */
function groups(p: Project, pred: (i: number) => boolean, key: (i: number) => string): number[][] {
  const out: number[][] = [];
  p.words.forEach((_, i) => {
    if (!pred(i)) return;
    const last = out[out.length - 1];
    if (last && last[last.length - 1] === i - 1 && key(i) === key(i - 1)) last.push(i);
    else out.push([i]);
  });
  return out;
}

export function corrections(p: Project, ref?: Reference | null): Corrections {
  const bounds: Corrections["bounds"] = [];
  for (const w of p.words) {
    if (w.cut) continue;
    if (w.startOffset) bounds.push({ edge: "start", cls: soundClass(w.text, "start"), ms: w.startOffset });
    if (w.endOffset) bounds.push({ edge: "end", cls: soundClass(w.text, "end"), ms: w.endOffset });
  }

  const claudeCuts: Corrections["claudeCuts"] = {};
  for (const g of groups(p, (i) => !!p.words[i]!.cutType, (i) => `${p.words[i]!.cutType}|${p.words[i]!.cutReason ?? ""}|${p.words[i]!.cut}`)) {
    const w = p.words[g[0]!]!;
    const c = (claudeCuts[w.cutType!] ??= { kept: 0, restored: 0 });
    if (w.cut) c.kept++;
    else c.restored++;
  }

  const manualGroups = groups(p, (i) => p.words[i]!.cut && !p.words[i]!.cutType, () => "");
  const manual = {
    count: manualGroups.length,
    seconds: manualGroups.reduce((s, g) => s + (p.words[g[g.length - 1]!]!.end - p.words[g[0]!]!.start), 0),
  };

  let captions: Corrections["captions"] = null;
  if (ref && ref.words.length === p.words.length && ref.words.every((r, i) => r.text === p.words[i]!.text)) {
    captions = { breaksAdded: 0, breaksRemoved: 0, emphasisAdded: 0, emphasisRemoved: 0 };
    ref.words.forEach((r, i) => {
      const w = p.words[i]!;
      if (w.cut) return;
      if (w.breakAfter && !r.breakAfter) captions!.breaksAdded++;
      if (!w.breakAfter && r.breakAfter) captions!.breaksRemoved++;
      if (w.emphasis && !r.emphasis) captions!.emphasisAdded++;
      if (!w.emphasis && r.emphasis) captions!.emphasisRemoved++;
    });
  }
  return { bounds, claudeCuts, manual, captions };
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)]! : 0;
};

/** Bilan lisible de plusieurs projets. */
export function summary(all: Corrections[]): string {
  const lines: string[] = [];
  const b = all.flatMap((c) => c.bounds);
  lines.push(`Frontières réglées à la main : ${b.length}`);
  for (const edge of ["start", "end"] as const)
    for (const cls of ["sifflante", "occlusive", "voyelle", "autre"]) {
      const ms = b.filter((x) => x.edge === edge && x.cls === cls).map((x) => x.ms);
      if (ms.length) lines.push(`  ${edge === "start" ? "début" : "fin"} · ${cls} : ${ms.length} × médiane ${median(ms) > 0 ? "+" : ""}${median(ms)} ms`);
    }
  const types = new Map<string, { kept: number; restored: number }>();
  for (const c of all)
    for (const [t, v] of Object.entries(c.claudeCuts)) {
      const cur = types.get(t) ?? { kept: 0, restored: 0 };
      types.set(t, { kept: cur.kept + v.kept, restored: cur.restored + v.restored });
    }
  lines.push(`Coupes de Claude : ${[...types.values()].reduce((s, v) => s + v.kept + v.restored, 0)}`);
  for (const [t, v] of types) lines.push(`  ${t} : ${v.kept} gardées, ${v.restored} remises (${Math.round((100 * v.restored) / Math.max(1, v.kept + v.restored))} %)`);
  const m = all.reduce((s, c) => ({ count: s.count + c.manual.count, seconds: s.seconds + c.manual.seconds }), { count: 0, seconds: 0 });
  lines.push(`Coupes à la main (ratées par Claude) : ${m.count}, ${m.seconds.toFixed(1)} s`);
  const caps = all.map((c) => c.captions).filter((c) => c !== null);
  if (caps.length) {
    const sum = (k: keyof NonNullable<Corrections["captions"]>) => caps.reduce((s, c) => s + c![k], 0);
    lines.push(`Sous-titres (${caps.length} vidéo${caps.length > 1 ? "s" : ""} comparées à la passe Claude) : fins ajoutées ${sum("breaksAdded")}, enlevées ${sum("breaksRemoved")} ; mots clés ajoutés ${sum("emphasisAdded")}, enlevés ${sum("emphasisRemoved")}`);
  }
  return lines.join("\n");
}
