import { avisText, toAvis, type Avis, type AvisResponse } from "../core/avis";
import { applyOps, bricks, type Op } from "../core/operations";
import type { Project } from "../core/project";
import { outputDuration, segments } from "../core/timeline";
import { instructions } from "../engine/instructions";
import { run } from "../engine/run";
import { loadRevue, projectDir } from "../engine/workspace";

export interface ChatTurn {
  role: "user" | "claude";
  text: string;
}

export interface ChatAnswer {
  reply: string;
  ops: Op[];
  /** Nouvel avis (ADR 0028), qui remplace celui en cours ; absent = inchangé. */
  avis?: Avis;
}

/**
 * Le rôle et les règles éditoriales viennent de instructions/chat.md et avis.md ; ici, le montage, la sélection, la
 * note de revue ouverte (son texte ; vide = simple marque), l'avis en cours et le format de réponse.
 */
const prompt = (rules: string, avisRules: string, p: Project, avis: Avis | null, sel: [number, number] | null, note: string | null, history: ChatTurn[], message: string) => `${rules}

<avis>
${avisRules}
</avis>

Tu ne lis ni ne modifies aucun fichier : tu réponds avec des opérations que l'app applique elle-même (l'utilisateur peut les annuler).

Le montage, en briques. n:mot = mot gardé (n = son numéro) ; n:~~mot~~(type) = retiré ; *mot* = mot clé ;
~mot = parole récupérée (souvent un faux départ) ; ≈ = passage inintelligible ; | = fin de sous-titre ;
[blanc X s retiré|gardé] = blanc après le mot ; ⟦ … ⟧ = la sélection de l'utilisateur.
${bricks(p, sel)}

Format : ${p.profile === "short" ? "short (vertical)" : "vidéo longue (horizontale)"}. Vidéo montée : ${Math.round(outputDuration(segments(p)))} s. Accroche : « ${p.hook} ».
${sel ? `Sélection : mots ${sel[0]} à ${sel[1]}. Quand la demande dit « ça », « ce passage », « ici », c'est la sélection.` : "Aucune sélection : la demande porte sur toute la vidéo."}
${avis ? `${avisText(p, avis)}\n` : ""}${note === null ? "" : `Note prise en revue sur ce passage (ouverte, la sélection est son passage) : ${note.trim() ? `« ${note.trim()} »` : "sans texte, quelque chose y cloche"}.\n`}
Opérations possibles (numéros de mots) :
- {"op":"retirer","de":n,"a":n,"type":"faux-départ|tic|prise ratée|répétition|reformulation|transition|digression|exemple|superflu","raison":"courte"}
- {"op":"remettre","de":n,"a":n}
- {"op":"mot_cle","de":n,"a":n,"oui":true|false}
- {"op":"fin_sous_titre","apres":n,"oui":true|false}  (groupes de sens de 1 à 4 mots)
- {"op":"garder_blanc","apres":n,"oui":true|false}
- {"op":"frontiere","mot":n,"bord":"debut|fin","ms":décalage}  (réglage fin, rare)
- {"op":"corriger","de":n,"a":n,"texte":"texte corrigé"}  (transcription seulement, le son ne change pas)
- {"op":"accroche","texte":"…"}

${history.length ? `Échange précédent :\n${history.slice(-8).map((t) => `${t.role === "user" ? "Utilisateur" : "Toi"} : ${t.text}`).join("\n")}\n` : ""}Demande : ${message}

Réponds UNIQUEMENT avec un objet JSON : {"reponse": "une ou deux phrases en français sur ce que tu fais", "operations": [...]}
Pour un nouvel avis : "reponse" est le message de l'avis (voir <avis>, sauts de ligne en \n), rien dans operations, et ajoute "idee": "…" et "propositions": [{"de":n,"a":n,"type":"…","raison":"…"}] pour les coupes qu'il propose.`;

/** Demande en cours, que le bouton stop interrompt. */
let pending: AbortController | null = null;
export function stopClaude(): void {
  pending?.abort();
}

/** Le chat : Claude voit les briques et la sélection, et répond par des opérations que l'app applique. */
export async function askClaude(
  repoRoot: string,
  project: Project,
  message: string,
  sel: [number, number] | null,
  note: string | null,
  history: ChatTurn[],
): Promise<ChatAnswer> {
  const abort = new AbortController();
  pending = abort;
  const avis = loadRevue(project.source).avis;
  const text = prompt(instructions(repoRoot, "chat"), instructions(repoRoot, "avis"), project, avis, sel, note, history, message);
  const { stdout } = await run("claude", ["-p", text, "--output-format", "json"], undefined, projectDir(project.source), abort.signal).finally(
    () => pending === abort && (pending = null),
  );
  const answer = String((JSON.parse(stdout) as { result?: string }).result ?? "");
  try {
    const json = JSON.parse(answer.slice(answer.indexOf("{"), answer.lastIndexOf("}") + 1)) as { reponse?: string; operations?: Op[] } & AvisResponse;
    const ops = Array.isArray(json.operations) ? json.operations : [];
    // Vérifie sur une copie : les opérations invalides sont signalées dans la réponse.
    const { errors } = applyOps(structuredClone(project), ops);
    const next = toAvis(project, { ...json, message: json.reponse });
    return { reply: [json.reponse ?? "", ...errors.map((e) => `(ignoré : ${e})`)].filter(Boolean).join(" "), ops, ...(next && { avis: next }) };
  } catch {
    return { reply: answer.trim(), ops: [] };
  }
}
