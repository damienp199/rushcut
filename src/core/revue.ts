import { z } from "zod";
import { Avis } from "./avis";
import type { Project } from "./project";
import { fromOutput, segments, type Passage } from "./timeline";

/**
 * Ce qu'on prend en revue (ADR 0025), dans rushcut/revue.json, à côté du montage sans le toucher : y écrire
 * ne fait pas repasser une vidéo « à monter ». Absent = pas de note, pas de publication.
 */
export const Note = z.object({
  id: z.string(),
  /** Instant visé, en secondes de la vidéo brute (converti depuis l'export par le montage qui l'a produit). */
  at: z.number(),
  /** Vide = simple marque. */
  text: z.string().default(""),
  done: z.boolean().default(false),
});
export type Note = z.infer<typeof Note>;

export const Tag = z.object({ text: z.string(), on: z.boolean().default(false) });
export type Tag = z.infer<typeof Tag>;

/** Préparée par Claude à l'export, puis choisie et retouchée en revue. */
export const Publication = z.object({
  titles: z.array(z.string()),
  /** Indice du titre choisi. */
  title: z.number().int().default(0),
  description: z.string().default(""),
  tags: z.array(Tag).default([]),
});
export type Publication = z.infer<typeof Publication>;

export const Revue = z.object({
  notes: z.array(Note).default([]),
  publication: Publication.nullable().default(null),
  /** Posé par la passe Claude, renouvelé dans le chat (ADR 0028). */
  avis: Avis.nullable().default(null),
  /**
   * Passages gardés du dernier export (temps source → temps de l'export) : les notes s'y placent même après une
   * retouche du montage. Absent = export d'avant leur enregistrement.
   */
  exporte: z.array(z.object({ start: z.number(), end: z.number(), outStart: z.number() })).nullable().default(null),
});
export type Revue = z.infer<typeof Revue>;

/** Lit revue.json ; absent ou illisible, une revue vide. */
export function parseRevue(raw: unknown): Revue {
  const r = Revue.safeParse(raw ?? {});
  return r.success ? r.data : Revue.parse({});
}

/** Instant de l'export → temps de la vidéo brute, par les passages gardés de l'export. */
export const noteTime = (segs: Passage[], exportTime: number): number => fromOutput(segs, exportTime);

/** Passages gardés du dernier export, sous la forme rangée dans revue.json. */
export const exportPassages = (p: Project): Passage[] => segments(p).map(({ start, end, outStart }) => ({ start, end, outStart }));

/** Fenêtre du passage d'une note : on note après avoir entendu, donc surtout avant l'instant (s). */
const BEFORE = 3;
const AFTER = 0.3;

/** Passage visé par une note : indices du premier et du dernier mot gardé autour de son instant ; null si aucun. */
export function notePassage(p: Project, at: number): [number, number] | null {
  const idx = p.words.flatMap((w, i) => (!w.cut && w.end > at - BEFORE && w.start < at + AFTER ? [i] : []));
  return idx.length ? [idx[0]!, idx[idx.length - 1]!] : null;
}

/** Après un export : les notes faites ont été traitées par ce montage. */
export const clearDone = (r: Revue): Revue => ({ ...r, notes: r.notes.filter((n) => !n.done) });

/** À la validation : la vidéo terminée ne garde pas de note. */
export const clearNotes = (r: Revue): Revue => ({ ...r, notes: [] });
