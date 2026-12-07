import { createHash } from "node:crypto";
import { NATURAL_PAUSE } from "../core/bounds";
import { applyEdit, type EditResponse, type EditStats } from "../core/editing";
import { VERSIONS } from "../core/learning";
import type { Project } from "../core/project";
import { outputDuration, segments } from "../core/timeline";
import { instructions } from "./instructions";
import { run } from "./run";
import { projectDir, saveProject, saveReference } from "./workspace";

export type AutoEditResult = EditStats;

/** Les règles éditoriales vivent dans instructions/montage.md ; ici, seulement la transcription et le format de réponse. */
function prompt(p: Project, transcript: string, rules: string): string {
  const now = outputDuration(segments(p));
  return `Tu montes ${p.profile === "short" ? "un short vertical (Instagram, TikTok)" : "une vidéo YouTube"} en français.

<regles>
${rules}
</regles>

<transcription>
${transcript}
</transcription>

Chaque mot est précédé de son numéro ; [pause P<n> Xs] est un blanc après le mot n ; [t=…s] donne le temps ; « ~mot » est de la parole retrouvée à la réécoute, « ≈(durée) » un passage inintelligible. Après coupe des blancs, la vidéo dure ${Math.round(now)} s.

Monte cette vidéo selon les règles. Réponds UNIQUEMENT avec un objet JSON, sans texte autour :
{"cuts": [{"from": n, "to": n, "type": "...", "reason": "..."}], "breaks": [numéros], "emphasis": [numéros], "keepPauses": ["P…"], "hook": "...", "notes": "..."}

- cuts : plages de mots (incluses) à retirer, avec leur type et leur raison.
- breaks : numéros des mots APRÈS lesquels un sous-titre se termine.
- emphasis : numéros des mots clés.
- keepPauses : pauses (P…) à garder.
- hook : l'accroche.
- notes : une ou deux phrases sur ce que tu as fait.`;
}

/** Version du montage (ADR 0027) : celle du code, plus l'empreinte des règles. */
export function montageVersion(repoRoot: string): string {
  return `${VERSIONS.montage}.${createHash("sha1").update(instructions(repoRoot, "montage")).digest("hex").slice(0, 6)}`;
}

/** Passe de montage par Claude : coupes (forme et discours resserré), sous-titres par le sens, mots-clés, pauses, accroche. */
export async function autoEdit(p: Project, repoRoot: string): Promise<AutoEditResult> {
  const rules = instructions(repoRoot, "montage");
  const parts: string[] = [];
  let nextMark = 0;
  p.words.forEach((w, i) => {
    const prev = p.words[i - 1];
    if (prev && w.start - prev.end >= NATURAL_PAUSE) parts.push(`[pause P${i - 1} ${(w.start - prev.end).toFixed(1)}s]`);
    if (w.start >= nextMark) {
      parts.push(`[t=${Math.round(w.start)}s]`);
      nextMark = w.start + 10;
    }
    // Passages récupérés (Whisper les avait sautés) : « ~mot », ou « ≈(durée) » si inintelligibles.
    parts.push(w.recovered ? (w.text.trim() ? `${i}:~${w.text.trim()}` : `${i}:≈(${(w.end - w.start).toFixed(1)}s)`) : `${i}:${w.text.trim()}`);
  });

  const { stdout } = await run("claude", ["-p", prompt(p, parts.join(" "), rules), "--output-format", "json"], undefined, projectDir(p.source));
  const answer = String((JSON.parse(stdout) as { result?: string }).result ?? "");
  const response = JSON.parse(answer.slice(answer.indexOf("{"), answer.lastIndexOf("}") + 1)) as EditResponse;
  const stats = applyEdit(p, response);
  saveProject(p);
  // Photo de ce que Claude a décidé : le bilan des corrections la compare à ce que l'utilisateur garde.
  saveReference(p, montageVersion(repoRoot));
  return stats;
}
