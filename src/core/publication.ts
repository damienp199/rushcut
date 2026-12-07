import type { Publication, Tag } from "./revue";

/** « #Passer à l'action » → « Passeràl'action » : sans dièse ni espaces. */
export const cleanTag = (s: string): string => s.trim().replace(/^#+/, "").replace(/\s+/g, "");

const hashtags = (p: Publication) =>
  p.tags
    .filter((t) => t.on)
    .map((t) => `#${t.text}`)
    .join(" ");

/** Ce qu'on colle sous la vidéo : description et tags choisis. */
export const caption = (p: Publication): string => [p.description.trim(), hashtags(p)].filter(Boolean).join("\n\n");

/** publication.md, copie lisible de la publication (dérivée, jamais relue). */
export const publicationMarkdown = (p: Publication): string => `# ${p.titles[p.title] ?? p.titles[0] ?? ""}\n\n${caption(p)}\n`;

/** Ajoute un tag, choisi ; s'il est déjà là (sans tenir compte de la casse), il est choisi plutôt que doublé. */
export function addTag(tags: Tag[], raw: string): Tag[] {
  const text = cleanTag(raw);
  if (!text) return tags;
  const known = tags.find((t) => t.text.toLowerCase() === text.toLowerCase());
  return known ? tags.map((t) => (t === known ? { ...t, on: true } : t)) : [...tags, { text, on: true }];
}

/** Format de réponse demandé à Claude (engine/publication.ts). */
export interface PublicationAnswer {
  titles?: unknown;
  description?: unknown;
  tags?: unknown;
  selected?: unknown;
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** Réponse de Claude (un objet JSON, éventuellement entouré de texte) → Publication. Sans titre, rien d'utilisable. */
export function parsePublication(answer: string): Publication {
  const json = answer.slice(answer.indexOf("{"), answer.lastIndexOf("}") + 1);
  const a = (json ? JSON.parse(json) : {}) as PublicationAnswer;
  const titles = strings(a.titles).map((t) => t.trim()).filter(Boolean);
  if (!titles.length) throw new Error("Publication : pas de titre dans la réponse de Claude");
  const selected = new Set(strings(a.selected).map((t) => cleanTag(t).toLowerCase()));
  const tags: Tag[] = [];
  for (const raw of strings(a.tags)) {
    const text = cleanTag(raw);
    if (text && !tags.some((t) => t.text.toLowerCase() === text.toLowerCase())) tags.push({ text, on: selected.has(text.toLowerCase()) });
  }
  return { titles, title: 0, description: typeof a.description === "string" ? a.description.trim() : "", tags };
}
