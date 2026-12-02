import type { Project } from "../core/project";
import { run } from "./run";
import { projectDir, saveProject } from "./workspace";

export interface AutoEditResult {
  breaks: number;
  cuts: number;
  keptPauses: number;
  hook: string;
  notes: string;
}

const prompt = (transcript: string, profile: string) => `Tu es monteur vidéo pour des ${profile === "short" ? "shorts Instagram verticaux" : "vidéos YouTube"} en français.
Voici la transcription mot à mot d'une vidéo brute. Chaque mot est précédé de son numéro ; [pause Xs] indique un blanc.

${transcript}

Fais une première passe de montage et réponds UNIQUEMENT avec un objet JSON, sans texte autour :
{"breaks": [numéros], "emphasis": [numéros], "cuts": [[début, fin], ...], "keepPauses": [numéros P], "hook": "...", "notes": "..."}

Par défaut, toutes les pauses sont coupées pour un rythme serré.

- breaks : numéros des mots APRÈS lesquels un sous-titre se termine. Groupes de sens de 1 à 4 mots, lisibles d'un coup d'œil : ne sépare jamais un article de son nom, une préposition de son complément, un pronom de son verbe ; un mot fort peut rester seul pour l'impact ; une fin de phrase termine toujours un groupe.
- emphasis : numéros des mots-clés à mettre en avant visuellement (couleur, taille) : le mot qui porte l'idée, un chiffre, une promesse, un contraste. Environ un mot toutes les 2 ou 3 phrases, jamais un mot-outil.
- cuts : plages de numéros de mots (incluses) à retirer : faux départs, phrases recommencées (garde la dernière version, la meilleure), répétitions accidentelles, « euh » isolés. Sois prudent : en cas de doute, ne coupe pas.
- keepPauses : numéros des pauses (P…) à GARDER parce qu'elles servent le propos : silence juste après une question posée au spectateur, temps avant une chute ou une phrase forte, respiration entre deux idées distinctes. Rare : quelques-unes au plus.
- hook : accroche de 3 à 7 mots affichée en haut au début, tirée de la promesse principale de la vidéo, avec les mots de l'auteur.
- notes : une phrase sur ce que tu as fait.`;

/** Première passe de montage par Claude : coupures de sous-titres par le sens, prises ratées, accroche. */
export async function autoEdit(p: Project): Promise<AutoEditResult> {
  const parts: string[] = [];
  const pauses = p.silences.map((s, index) => ({ ...s, index })).filter((s) => s.start > 0 && s.end < p.duration);
  p.words.forEach((w, i) => {
    while (pauses[0] && pauses[0].start < w.start) {
      const s = pauses.shift()!;
      parts.push(`[pause P${s.index} ${(s.end - s.start).toFixed(1)}s]`);
    }
    parts.push(`${i}:${w.text.trim()}`);
  });

  const { stdout } = await run(
    "claude",
    ["-p", prompt(parts.join(" "), p.profile), "--output-format", "json"],
    undefined,
    projectDir(p.source),
  );
  const answer = String((JSON.parse(stdout) as { result?: string }).result ?? "");
  const json = answer.slice(answer.indexOf("{"), answer.lastIndexOf("}") + 1);
  const r = JSON.parse(json) as {
    breaks?: number[];
    emphasis?: number[];
    cuts?: [number, number][];
    keepPauses?: (number | string)[];
    hook?: string;
    notes?: string;
  };
  let kept = 0;
  for (const k of r.keepPauses ?? []) {
    const s = p.silences[Number(String(k).replace(/^P/i, ""))];
    if (s && s.start > 0 && s.end < p.duration) {
      s.cut = false;
      kept++;
    }
  }

  const n = p.words.length;
  const valid = (i: unknown): i is number => Number.isInteger(i) && (i as number) >= 0 && (i as number) < n;
  p.words.forEach((w) => (w.breakAfter = false));
  for (const i of r.breaks ?? []) if (valid(i)) p.words[i]!.breakAfter = true;
  p.words.forEach((w) => (w.emphasis = false));
  for (const i of r.emphasis ?? []) if (valid(i)) p.words[i]!.emphasis = true;
  let cuts = 0;
  for (const [a, b] of r.cuts ?? []) {
    if (!valid(a) || !valid(b) || b < a || b - a > 60) continue;
    for (let i = a; i <= b; i++) p.words[i]!.cut = true;
    cuts += b - a + 1;
  }
  const hook = (r.hook ?? "").trim();
  if (hook && !p.hook.trim()) p.hook = hook;
  saveProject(p);
  return { breaks: (r.breaks ?? []).filter(valid).length, cuts, keptPauses: kept, hook, notes: r.notes ?? "" };
}
