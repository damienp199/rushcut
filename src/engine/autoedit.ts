import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NATURAL_PAUSE } from "../core/bounds";
import { applyEdit, type EditResponse, type EditStats } from "../core/editing";
import type { Project } from "../core/project";
import { outputDuration, segments } from "../core/timeline";
import { run } from "./run";
import { projectDir, saveProject, saveReference } from "./workspace";

export type AutoEditResult = EditStats;

const DENSITY = { fidele: "fidèle", equilibre: "équilibrée", serre: "serrée" };

/** Les règles éditoriales vivent dans regles-montage.md ; ici, seulement la transcription et le format de réponse. */
function prompt(p: Project, transcript: string, rules: string): string {
  const now = outputDuration(segments(p));
  const target = p.settings.targetDuration > 0 ? p.settings.targetDuration : 0;
  return `Tu es monteur vidéo pour des ${p.profile === "short" ? "shorts Instagram verticaux" : "vidéos YouTube"} en français. Applique ces règles de montage :

${rules}

---

Densité choisie : ${DENSITY[p.settings.density]}.${target ? ` Durée cible : environ ${target} s.` : ""}
Après coupe des blancs, la vidéo dure ${Math.round(now)} s.

Transcription mot à mot de la vidéo brute. Chaque mot est précédé de son numéro ; [pause P<n> Xs] indique un blanc après le mot n ; [t=…s] donne le temps ; « ~ » marque la parole retrouvée à la réécoute, « ≈(durée) » un passage inintelligible.

${transcript}

Réponds UNIQUEMENT avec un objet JSON, sans texte autour :
{"breaks": [numéros], "emphasis": [numéros], "cuts": [{"from": n, "to": n, "type": "...", "reason": "..."}], "keepPauses": ["P…"], "hook": "...", "notes": "..."}

- cuts : plages de mots (incluses) à retirer ; type et reason selon les règles.
- breaks : numéros des mots APRÈS lesquels un sous-titre se termine.
- emphasis : numéros des mots mis en avant.
- keepPauses : pauses (P…) à garder.
- hook : l'accroche.
- notes : une ou deux phrases sur ce que tu as fait.`;
}

/** Passe de montage par Claude : coupes (forme et fond selon la densité), sous-titres par le sens, mots-clés, pauses, accroche. */
export async function autoEdit(p: Project, repoRoot: string): Promise<AutoEditResult> {
  const rules = readFileSync(join(repoRoot, "regles-montage.md"), "utf8");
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
  saveReference(p);
  return stats;
}
