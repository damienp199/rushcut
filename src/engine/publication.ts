import { parsePublication } from "../core/publication";
import type { Project } from "../core/project";
import type { Publication } from "../core/revue";
import { instructions } from "./instructions";
import { run } from "./run";
import { projectDir } from "./workspace";

/** Les règles éditoriales vivent dans instructions/publication.md ; ici, le texte monté et le format de réponse. */
function prompt(p: Project, rules: string): string {
  const text = p.words
    .filter((w) => !w.cut && w.text.trim())
    .map((w) => w.text.trim())
    .join(" ");
  return `Tu prépares la publication d'une vidéo (${p.profile === "short" ? "short vertical" : "vidéo YouTube"}). Applique ces règles :

${rules}

---

Accroche : ${p.hook.trim() || "(aucune)"}

Texte de la vidéo montée :

${text}

Réponds UNIQUEMENT avec un objet JSON, sans texte autour :
{"titles": ["…", "…", "…"], "description": "…", "tags": ["…"], "selected": ["…"]}

- titles : les propositions de titre.
- tags : les tags proposés, sans « # », du plus pertinent au moins pertinent.
- selected : ceux d'entre eux retenus d'office.`;
}

/** Titres, description et tags préparés par Claude d'après le texte gardé du montage. */
export async function generatePublication(p: Project, repoRoot: string): Promise<Publication> {
  const { stdout } = await run("claude", ["-p", prompt(p, instructions(repoRoot, "publication")), "--output-format", "json"], undefined, projectDir(p.source));
  return parsePublication(String((JSON.parse(stdout) as { result?: string }).result ?? ""));
}
