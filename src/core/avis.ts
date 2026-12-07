import { z } from "zod";
import type { Project } from "./project";

/**
 * L'avis de Claude (ADR 0028) : son retour de monteur, premier message du chat, et derrière lui l'idée centrale et
 * les passages qu'il propose de retirer, que Claude relit quand on lui demande de les appliquer. Rien n'est retiré
 * sans demande. Les passages sont en secondes de la vidéo brute : une correction de texte, qui renumérote les mots,
 * ne les décale pas.
 */
export const Proposition = z.object({
  start: z.number(),
  end: z.number(),
  type: z.string().default("digression"),
  raison: z.string().default(""),
});
export type Proposition = z.infer<typeof Proposition>;

export const Avis = z.object({
  /** Le message, tel que l'utilisateur le lit dans le chat. */
  message: z.string().default(""),
  idee: z.string(),
  propositions: z.array(Proposition).default([]),
});
export type Avis = z.infer<typeof Avis>;

/** Ce que Claude renvoie : des numéros de mots. */
export interface AvisResponse {
  message?: string;
  idee?: string;
  propositions?: { de: number; a: number; type?: string; raison?: string }[];
}

/** Réponse de Claude → avis en temps de la vidéo brute ; null sans idée centrale. Plages invalides ignorées. */
export function toAvis(p: Project, r: AvisResponse | undefined): Avis | null {
  const idee = r?.idee?.trim();
  if (!idee) return null;
  const n = p.words.length;
  const propositions = (r?.propositions ?? []).flatMap(({ de, a, type, raison }) =>
    Number.isInteger(de) && Number.isInteger(a) && de >= 0 && a < n && de <= a
      ? [{ start: p.words[de]!.start, end: p.words[a]!.end, type: type || "digression", raison: raison ?? "" }]
      : [],
  );
  return { message: r?.message?.trim() ?? "", idee, propositions };
}

/** Mots d'une proposition, premier et dernier ; null si aucun. */
export function propositionRange(p: Project, x: Proposition): [number, number] | null {
  const idx = p.words.flatMap((w, i) => (w.start >= x.start - 0.01 && w.end <= x.end + 0.01 ? [i] : []));
  return idx.length ? [idx[0]!, idx[idx.length - 1]!] : null;
}

/** Propositions qui restent à appliquer (un mot au moins encore gardé), avec leurs mots. */
export function pending(p: Project, avis: Avis | null): { x: Proposition; range: [number, number] }[] {
  return (avis?.propositions ?? []).flatMap((x) => {
    const range = propositionRange(p, x);
    return range && p.words.slice(range[0], range[1] + 1).some((w) => !w.cut) ? [{ x, range }] : [];
  });
}

/** L'avis en cours, tel que Claude le relit dans le chat ; vide sans avis. */
export function avisText(p: Project, avis: Avis | null): string {
  if (!avis) return "";
  const list = pending(p, avis);
  return `Avis en cours. Idée centrale : « ${avis.idee} ».${list.length ? `\nPropositions pas encore appliquées :\n${list.map(({ x, range }, k) => `${k + 1}. mots ${range[0]} à ${range[1]} (${x.type}) : ${x.raison}`).join("\n")}` : " Aucune proposition en attente."}`;
}
