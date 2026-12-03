import { NATURAL_PAUSE } from "../core/bounds";
import { applyEdit, type EditResponse, type EditStats } from "../core/editing";
import type { Project } from "../core/project";
import { outputDuration, segments } from "../core/timeline";
import { run } from "./run";
import { projectDir, saveProject, saveReference } from "./workspace";

export type AutoEditResult = EditStats;

const DENSITY = {
  fidele: `Densité FIDÈLE : coupe uniquement la forme (types faux-départ, tic, prise ratée). Ne touche pas au fond.`,
  equilibre: `Densité ÉQUILIBRÉE : coupe la forme (faux-départ, tic, prise ratée) ET resserre le discours : idée dite deux fois (répétition, garde la meilleure formulation), reformulation qui n'apporte rien (reformulation), transition creuse type « donc voilà », « du coup pour revenir à ça » (transition). Garde les digressions et les exemples.`,
  serre: `Densité SERRÉE : coupe la forme ET tout ce qui n'ajoute pas de sens : répétition, reformulation, transition, digression qui ne sert pas le propos (digression), exemple redondant quand un autre dit la même chose (exemple), phrase sans apport (superflu). Le message doit rester entier, juste plus dense.`,
};

function prompt(p: Project, transcript: string): string {
  const now = outputDuration(segments(p));
  const target = p.settings.targetDuration > 0 ? p.settings.targetDuration : 0;
  return `Tu es monteur vidéo pour des ${p.profile === "short" ? "shorts Instagram verticaux" : "vidéos YouTube"} en français.
Voici la transcription mot à mot d'une vidéo brute. Chaque mot est précédé de son numéro ; [pause P<n> Xs] indique un blanc après le mot n ; [t=…s] donne le temps.
Les mots marqués « ~ » sont de la parole que la transcription avait sautée, confirmée à la réécoute : presque toujours des faux départs, des débuts de phrase recommencés ou des répétitions. Coupe ceux qui recommencent une phrase (type faux-départ) ; garde ceux qui portent du sens.
Les éléments « ≈(durée) » sont des passages longs inintelligibles, probablement des bredouillements : coupe-les (type tic) s'ils sont entre deux phrases ou autour d'un faux départ, garde-les au milieu d'une phrase.
Après coupe des blancs, la vidéo dure ${Math.round(now)} s.

${transcript}

Fais la passe de montage et réponds UNIQUEMENT avec un objet JSON, sans texte autour :
{"breaks": [numéros], "emphasis": [numéros], "cuts": [{"from": n, "to": n, "type": "...", "reason": "..."}], "keepPauses": ["P…"], "hook": "...", "notes": "..."}

Par défaut, toutes les pauses sont coupées pour un rythme serré.

- cuts : plages de mots (incluses) à retirer.
  ${DENSITY[p.settings.density]}
  ${target ? `Durée cible : environ ${target} s. Coupe par ordre d'importance (le moins utile d'abord) jusqu'à l'approcher, sans sacrifier le message.` : ""}
  Règles : coupe des phrases ou propositions ENTIÈRES (jamais au milieu d'une phrase, sauf faux départ ou tic) ; ne coupe jamais l'accroche des premières phrases, l'idée principale ni l'appel à l'action de la fin ; une répétition volontaire pour insister se garde. En cas de doute, ne coupe pas.
  type : un de faux-départ, tic, prise ratée, répétition, reformulation, transition, digression, exemple, superflu.
  reason : courte, en français, ce qui justifie la coupe (ex. « redit l'idée du mot 120 »).
- breaks : numéros des mots APRÈS lesquels un sous-titre se termine. Groupes de sens de 1 à 4 mots, lisibles d'un coup d'œil : ne sépare jamais un article de son nom, une préposition de son complément, un pronom de son verbe ; un mot fort peut rester seul pour l'impact ; une fin de phrase termine toujours un groupe.
- emphasis : numéros des mots-clés à mettre en avant visuellement (couleur, taille) : le mot qui porte l'idée, un chiffre, une promesse, un contraste. Environ un mot toutes les 2 ou 3 phrases, jamais un mot-outil, jamais un mot coupé.
- keepPauses : pauses (P…) à GARDER parce qu'elles servent le propos : silence après une question au spectateur, temps avant une chute ou une phrase forte, respiration entre deux idées distinctes. Rare : quelques-unes au plus.
- hook : accroche de 3 à 7 mots affichée en haut au début, tirée de la promesse principale de la vidéo, avec les mots de l'auteur.
- notes : une ou deux phrases sur ce que tu as fait.`;
}

/** Passe de montage par Claude : coupes (forme et fond selon la densité), sous-titres par le sens, mots-clés, pauses, accroche. */
export async function autoEdit(p: Project): Promise<AutoEditResult> {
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

  const { stdout } = await run("claude", ["-p", prompt(p, parts.join(" ")), "--output-format", "json"], undefined, projectDir(p.source));
  const answer = String((JSON.parse(stdout) as { result?: string }).result ?? "");
  const response = JSON.parse(answer.slice(answer.indexOf("{"), answer.lastIndexOf("}") + 1)) as EditResponse;
  const stats = applyEdit(p, response);
  saveProject(p);
  // Photo de ce que Claude a décidé : le bilan des corrections la compare à ce que l'utilisateur garde.
  saveReference(p);
  return stats;
}
