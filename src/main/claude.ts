import { applyOps, bricks, type Op } from "../core/operations";
import type { Project } from "../core/project";
import { outputDuration, segments } from "../core/timeline";
import { run } from "../engine/run";
import { projectDir } from "../engine/workspace";

export interface ChatTurn {
  role: "user" | "claude";
  text: string;
}

export interface ChatAnswer {
  reply: string;
  ops: Op[];
}

const prompt = (p: Project, sel: [number, number] | null, history: ChatTurn[], message: string) => `Tu es le monteur vidéo de Rushcut, dans un chat à côté du montage. Tu ne lis ni ne modifies aucun fichier :
tu réponds avec des opérations que l'app applique elle-même (l'utilisateur peut les annuler).

Le montage, en briques. n:mot = mot gardé (n = son numéro) ; n:~~mot~~(type) = retiré ; *mot* = mot clé ;
~mot = parole récupérée (souvent un faux départ) ; ≈ = passage inintelligible ; | = fin de sous-titre ;
[blanc X s retiré|gardé] = blanc après le mot ; ⟦ … ⟧ = la sélection de l'utilisateur.
${bricks(p, sel)}

Vidéo montée : ${Math.round(outputDuration(segments(p)))} s. Accroche : « ${p.hook} ».
${sel ? `Sélection : mots ${sel[0]} à ${sel[1]}. Quand la demande dit « ça », « ce passage », « ici », c'est la sélection.` : "Aucune sélection : la demande porte sur toute la vidéo."}

Opérations possibles (numéros de mots) :
- {"op":"retirer","de":n,"a":n,"type":"faux-départ|tic|prise ratée|répétition|reformulation|transition|digression|exemple|superflu","raison":"courte"}
- {"op":"remettre","de":n,"a":n}
- {"op":"mot_cle","de":n,"a":n,"oui":true|false}
- {"op":"fin_sous_titre","apres":n,"oui":true|false}  (groupes de sens de 1 à 4 mots)
- {"op":"garder_blanc","apres":n,"oui":true|false}
- {"op":"frontiere","mot":n,"bord":"debut|fin","ms":décalage}  (réglage fin, rare)
- {"op":"corriger","de":n,"a":n,"texte":"texte corrigé"}  (transcription seulement, le son ne change pas)
- {"op":"accroche","texte":"…"}
Retire des phrases ou propositions entières, sauf faux départ ou tic. Pour une durée demandée (« condense en 1 min 30 »), retire par ordre d'importance, le moins utile d'abord, jusqu'à l'approcher sans sacrifier le message. En cas de doute, demande plutôt que d'agir.

${history.length ? `Échange précédent :\n${history.slice(-8).map((t) => `${t.role === "user" ? "Utilisateur" : "Toi"} : ${t.text}`).join("\n")}\n` : ""}Demande : ${message}

Réponds UNIQUEMENT avec un objet JSON : {"reponse": "une ou deux phrases en français sur ce que tu fais", "operations": [...]}`;

/** Demande en cours, que le bouton stop interrompt. */
let pending: AbortController | null = null;
export function stopClaude(): void {
  pending?.abort();
}

/** Le chat : Claude voit les briques et la sélection, et répond par des opérations que l'app applique. */
export async function askClaude(project: Project, message: string, sel: [number, number] | null, history: ChatTurn[]): Promise<ChatAnswer> {
  const abort = new AbortController();
  pending = abort;
  const { stdout } = await run("claude", ["-p", prompt(project, sel, history, message), "--output-format", "json"], undefined, projectDir(project.source), abort.signal).finally(
    () => pending === abort && (pending = null),
  );
  const answer = String((JSON.parse(stdout) as { result?: string }).result ?? "");
  try {
    const json = JSON.parse(answer.slice(answer.indexOf("{"), answer.lastIndexOf("}") + 1)) as { reponse?: string; operations?: Op[] };
    const ops = Array.isArray(json.operations) ? json.operations : [];
    // Vérifie sur une copie : les opérations invalides sont signalées dans la réponse.
    const { errors } = applyOps(structuredClone(project), ops);
    return { reply: [json.reponse ?? "", ...errors.map((e) => `(ignoré : ${e})`)].filter(Boolean).join(" "), ops };
  } catch {
    return { reply: answer.trim(), ops: [] };
  }
}
