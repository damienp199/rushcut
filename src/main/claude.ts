import { projectDir, projectFile } from "../engine/workspace";
import { run } from "../engine/run";

/** Vidéos pour lesquelles une conversation Claude existe déjà (on la poursuit avec --continue). */
const started = new Set<string>();

const context = (file: string) => `Tu es le monteur vidéo de Rushcut. Tu montes en modifiant uniquement ${file}.
Ce fichier décrit le montage d'une vidéo brute ; l'app le recharge dès que tu l'enregistres.
- words[] : mots transcrits (text, start, end en secondes source). cut: true retire le mot (et le passage) du montage.
  breakAfter: true termine un sous-titre après ce mot (groupes de sens de 1 à 4 mots, sans séparer article/nom, préposition/complément).
- Une coupe décidée par toi porte cutType (faux-départ, tic, prise ratée, répétition, reformulation, transition, digression, exemple, superflu) et cutReason (courte raison en français) : renseigne-les quand tu coupes.
- recovered: true = passage que la transcription avait sauté (faux départ, bredouillement) ; text vide = inintelligible.
- Tout ce qui est entre deux mots gardés est retiré (son et image), en gardant un peu d'air selon la ponctuation.
  hold: "claude" sur un mot garde entier le blanc qui le suit (pause voulue). startOffset / endOffset (ms) décalent
  les frontières d'un mot (réglage manuel). silences[] est une mesure : ne le modifie pas.
- hook : texte d'accroche affiché en haut au début (vide = aucun). hookDuration en secondes.
- settings.look : look couleur (naturel, cinema, chaud, froid, film, sombre).
- settings : padding (air gardé de chaque côté d'un blanc retiré en pleine phrase), zoom (alterné à chaque coupe), zoomScale, captions (sous-titres incrustés), wordsPerCaption, loudness.
- Pour corriger un sous-titre, modifie le text du mot (garde l'espace initial).
- Prises ratées / répétitions : mets cut: true sur tous les mots de la prise à retirer, garde la meilleure.
- Ne touche ni à source, duration, width, height, version, ni aux temps start/end.
Lis le fichier, fais la modification demandée, puis réponds en une ou deux phrases en français sur ce que tu as changé.`;

/** Envoie une consigne de montage à Claude Code, qui modifie projet.json. Retourne sa réponse. */
export async function askClaude(source: string, message: string): Promise<string> {
  const file = projectFile(source);
  const args = [
    "-p",
    message,
    "--permission-mode",
    "acceptEdits",
    "--allowedTools",
    "Read,Edit,Write",
    "--append-system-prompt",
    context(file),
  ];
  if (started.has(source)) args.push("--continue");
  const { stdout } = await run("claude", args, undefined, projectDir(source));
  started.add(source);
  return stdout.trim();
}
