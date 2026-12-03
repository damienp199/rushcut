import { NATURAL_PAUSE, nextKept } from "./bounds";
import { CUT_TYPES, correctText } from "./editing";
import type { Project } from "./project";
import { keptBounds } from "./bounds";

/**
 * Opérations de montage que Claude (le chat) renvoie : l'app les valide et les applique elle-même, comme un
 * geste de l'utilisateur (annulable avec ⌘Z). Numéros = indices des mots dans project.words.
 */
export type Op =
  | { op: "retirer"; de: number; a: number; type?: string; raison?: string }
  | { op: "remettre"; de: number; a: number }
  | { op: "mot_cle"; de: number; a: number; oui: boolean }
  | { op: "fin_sous_titre"; apres: number; oui: boolean }
  | { op: "garder_blanc"; apres: number; oui: boolean }
  | { op: "frontiere"; mot: number; bord: "debut" | "fin"; ms: number }
  | { op: "corriger"; de: number; a: number; texte: string }
  | { op: "accroche"; texte: string };

export interface OpsResult {
  applied: number;
  errors: string[];
}

/** Applique les opérations valides, dans l'ordre ; les corrections de texte (qui décalent les numéros) en dernier. */
export function applyOps(p: Project, ops: Op[]): OpsResult {
  const n = p.words.length;
  const errors: string[] = [];
  let applied = 0;
  const range = (de: unknown, a: unknown) => Number.isInteger(de) && Number.isInteger(a) && (de as number) >= 0 && (a as number) < n && (de as number) <= (a as number);
  const word = (i: unknown) => Number.isInteger(i) && (i as number) >= 0 && (i as number) < n;

  const ordered = [...ops.filter((o) => o?.op !== "corriger"), ...ops.filter((o) => o?.op === "corriger").sort((x, y) => (y as { de: number }).de - (x as { de: number }).de)];
  for (const o of ordered) {
    const fail = (why: string) => errors.push(`${o?.op ?? "?"} : ${why}`);
    switch (o?.op) {
      case "retirer":
        if (!range(o.de, o.a)) {
          fail("plage invalide");
          break;
        }
        for (let i = o.de; i <= o.a; i++) {
          const w = p.words[i]!;
          w.cut = true;
          w.cutType = o.type && o.type in CUT_TYPES ? o.type : "superflu";
          w.cutReason = o.raison ?? "";
          w.accepted = true;
        }
        applied++;
        break;
      case "remettre":
        if (!range(o.de, o.a)) {
          fail("plage invalide");
          break;
        }
        for (let i = o.de; i <= o.a; i++) {
          const w = p.words[i]!;
          w.cut = false;
          delete w.cutType;
          delete w.cutReason;
          w.accepted = false;
        }
        applied++;
        break;
      case "mot_cle":
        if (!range(o.de, o.a)) {
          fail("plage invalide");
          break;
        }
        for (let i = o.de; i <= o.a; i++) p.words[i]!.emphasis = !!o.oui;
        applied++;
        break;
      case "fin_sous_titre":
        if (!word(o.apres)) {
          fail("mot invalide");
          break;
        }
        p.words[o.apres]!.breakAfter = !!o.oui;
        applied++;
        break;
      case "garder_blanc": {
        const w = p.words[o.apres];
        const next = p.words[o.apres + 1];
        if (!w || !next || next.start - w.end < NATURAL_PAUSE) {
          fail("pas de blanc après ce mot");
          break;
        }
        if (o.oui) w.hold = "user";
        else delete w.hold;
        applied++;
        break;
      }
      case "frontiere": {
        const w = p.words[o.mot];
        if (!w || w.cut || !Number.isFinite(o.ms) || Math.abs(o.ms) > 2000) {
          fail("frontière invalide");
          break;
        }
        if (o.bord === "debut") w.startOffset = Math.round(o.ms);
        else w.endOffset = Math.round(o.ms);
        applied++;
        break;
      }
      case "corriger":
        if (!range(o.de, o.a) || !o.texte?.trim()) {
          fail("correction invalide");
          break;
        }
        correctText(p, o.de, o.a, o.texte);
        applied++;
        break;
      case "accroche":
        p.hook = (o.texte ?? "").trim();
        applied++;
        break;
      default:
        fail("opération inconnue");
    }
  }
  return { applied, errors };
}

/**
 * Les « briques » du montage, telles que Claude les voit : chaque mot numéroté, avec ses marques.
 * n:mot = gardé · n:~~mot~~(type) = retiré · *mot* = mot clé · ~mot = parole récupérée · | = fin de sous-titre ·
 * [blanc 0,8 s retiré|gardé] = blanc après le mot · ⟦ ⟧ = sélection de l'utilisateur.
 */
export function bricks(p: Project, sel: [number, number] | null): string {
  const b = keptBounds(p);
  const parts: string[] = [];
  p.words.forEach((w, i) => {
    if (sel && i === sel[0]) parts.push("⟦");
    let t = w.text.trim() || "≈";
    if (w.emphasis) t = `*${t}*`;
    if (w.recovered) t = `~${t}`;
    parts.push(w.cut ? `${i}:~~${t}~~(${w.cutType ?? "manuel"})` : `${i}:${t}`);
    if (w.breakAfter) parts.push("|");
    if (sel && i === sel[1]) parts.push("⟧");
    const next = p.words[i + 1];
    if (next && next.start - w.end >= NATURAL_PAUSE) {
      const k = nextKept(p, i);
      const removed = !w.cut && k === i + 1 ? b[k]!.start - b[i]!.end : next.start - w.end;
      parts.push(`[blanc ${(next.start - w.end).toFixed(1)} s ${w.hold ? "gardé" : removed > 0.05 ? "retiré" : "gardé"}]`);
    }
  });
  return parts.join(" ");
}
