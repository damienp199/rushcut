import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { untranscribedGaps } from "../core/cuts";
import type { Interval } from "../core/timeline";
import type { Word } from "../core/project";
import { run } from "./run";

/** En dessous, un trou est ignoré (s). */
const MIN_TRANSCRIBE = 0.5;
/** Trou non confirmé à partir duquel on suppose un bredouillement (s). */
const MIN_STAMMER = 0.8;
/** Au-delà, un mot du trou identique à son voisin n'est pas un débord du voisin mais une reprise (s). */
const MAX_WIDEN = 0.35;
/** Confiance moyenne minimale d'un segment retrouvé. */
const MIN_CONFIDENCE = 0.5;
/** Textes que Whisper invente sur du quasi-silence (génériques de sous-titres de ses données d'entraînement). */
const HALLUCINATION = /sous-titr|radio-canada|amara|st' ?501|merci d'avoir regard|abonnez-vous|soustitreur/i;

/**
 * Récupère la parole que Whisper a sautée (faux départs, répétitions, bredouillements) :
 * chaque trou de la transcription est retranscrit seul.
 * Seuls les mots confirmés par une contre-écoute en contexte sont insérés (recovered: true), répartis sur la
 * durée du trou. Renvoie la nouvelle liste de mots.
 */
export async function recoverGaps(words: Word[], silences: Interval[], wav: string, dir: string, model: string): Promise<Word[]> {
  // Sous 0,5 s, un trou est le plus souvent une fin de mot traînante que l'alignement n'a pas couverte
  // (« cent-vingt ») : on le laisse au mot voisin, sans élément à couper.
  const gaps = untranscribedGaps(words, silences).filter((g) => g.end - g.start >= MIN_TRANSCRIBE);
  if (gaps.length === 0) return words;

  const texts = await transcribeClips(gaps, wav, join(dir, "trous"), model);

  // Contre-écoute : un passage récupéré n'est fiable que s'il se confirme en contexte. Chaque trou est réécouté
  // avec 2 mots transcrits de chaque côté ; on garde les mots récupérés entendus EN PLUS des voisins.
  // Cas typiques écartés : le même mot que le voisin (l'alignement l'avait placé trop serré, le trou contient
  // son début ou sa fin) ou un texte inventé sur un souffle. Un mot écarté identique au voisin élargit ce voisin
  // si le trou est court ; long, c'est une reprise (« automati- automatiser ») : gardée comme mot récupéré.
  const sorted = [...words].sort((x, y) => x.start - y.start);
  const checks: { gap: number; clip: Interval; prev: Word[]; next: Word[]; tokens: string[] }[] = [];
  gaps.forEach((g, i) => {
    const tokens = (texts[i] ?? "").split(/\s+/).filter(isWord);
    if (tokens.length === 0) return;
    const prev = sorted.filter((w) => w.end <= g.start + 0.02).slice(-2);
    const next = sorted.filter((w) => w.start >= g.end - 0.02).slice(0, 2);
    checks.push({ gap: i, tokens, prev, next, clip: { start: prev[0]?.start ?? g.start, end: next[next.length - 1]?.end ?? g.end } });
  });
  const kept: string[][] = gaps.map(() => []);
  if (checks.length > 0) {
    const heard = await transcribeClips(checks.map((c) => c.clip), wav, join(dir, "contre-ecoute"), model);
    checks.forEach((c, k) => {
      const h = (heard[k] ?? "").split(/\s+/).map(norm).filter(Boolean);
      const seq = [
        ...c.prev.map((w) => ({ t: norm(w.text), rec: false })),
        ...c.tokens.map((t) => ({ t: norm(t), rec: true })),
        ...c.next.map((w) => ({ t: norm(w.text), rec: false })),
      ];
      const matched = weightedMatch(seq, h);
      kept[c.gap] = c.tokens.filter((_, j) => matched[c.prev.length + j]);
      const dropped = c.tokens.filter((_, j) => !matched[c.prev.length + j]);
      const g = gaps[c.gap]!;
      const first = c.next[0];
      const last = c.prev[c.prev.length - 1];
      const same = (w: Word | undefined) => (w ? dropped.find((t) => norm(t) === norm(w.text)) : undefined);
      const neighbour = same(first) ? first : same(last) ? last : undefined;
      if (neighbour && g.end - g.start > MAX_WIDEN) kept[c.gap]!.push(same(neighbour)!);
      else if (neighbour === first) first!.start = Math.min(first!.start, g.start);
      else if (neighbour === last) last!.end = Math.max(last!.end, g.end);
    });
  }
  gaps.forEach((_, i) => {
    texts[i] = kept[i]!.join(" ");
  });

  const added: Word[] = gaps.flatMap((g, i) => {
    const tokens = texts[i]!.split(/\s+/).filter(isWord);
    const base = { cut: false, breakAfter: false, emphasis: false, recovered: true, accepted: false, startOffset: 0, endOffset: 0 };
    // Rien de confirmé. Court : respiration, débord d'un mot voisin ou bruit → rien (couper ça en pleine phrase
    // donne une coupe brutale). Long (≥ 0,8 s) : bredouillement probable → élément « ≈ » coupable.
    if (tokens.length === 0) return g.end - g.start >= MIN_STAMMER ? [{ ...base, text: "", start: g.start, end: g.end }] : [];
    // Répartition au prorata de la longueur des mots (précision suffisante : ces passages se coupent en bloc).
    const total = tokens.reduce((n, x) => n + x.length + 1, 0);
    let cursor = g.start;
    return tokens.map((x) => {
      const len = ((x.length + 1) / total) * (g.end - g.start);
      const w = { ...base, text: ` ${x}`, start: cursor, end: cursor + len };
      cursor += len;
      return w;
    });
  });
  return [...words, ...added].sort((a, b) => a.start - b.start);
}

/** Vrai mot (écarte les fragments type « h ») ; les mots d'une lettre français restent. */
const isWord = (x: string) => {
  const n = norm(x);
  return n.length >= 2 || ["a", "y", "o"].includes(n);
};

/**
 * Correspondance entre la suite attendue (voisins + mots récupérés) et ce qui est entendu (plus longue
 * sous-suite commune pondérée : un voisin compte double, donc un mot entendu une seule fois est attribué
 * au voisin plutôt qu'au mot récupéré). Renvoie, pour chaque élément attendu, s'il a été entendu.
 */
function weightedMatch(seq: { t: string; rec: boolean }[], heard: string[]): boolean[] {
  const n = seq.length;
  const m = heard.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i]![j] = Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!, seq[i]!.t === heard[j] ? dp[i + 1]![j + 1]! + (seq[i]!.rec ? 1 : 2) : -1);
  const matched = new Array<boolean>(n).fill(false);
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (seq[i]!.t === heard[j] && dp[i]![j] === dp[i + 1]![j + 1]! + (seq[i]!.rec ? 1 : 2)) {
      matched[i] = true;
      i++;
      j++;
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) i++;
    else j++;
  }
  return matched;
}

const norm = (w: string) =>
  w
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9']/g, "");

/**
 * Retranscrit chaque extrait dans son propre fichier, en un seul appel (le modèle n'est chargé qu'une fois).
 * -mc 0 : pas de contexte entre fichiers, sinon Whisper boucle sur le texte précédent.
 * Les segments peu sûrs ou hallucinés sont écartés.
 */
async function transcribeClips(clips: Interval[], wav: string, tmp: string, model: string): Promise<(string | null)[]> {
  mkdirSync(tmp, { recursive: true });
  const files = clips.map((_, i) => join(tmp, `${i}.wav`));
  await Promise.all(
    clips.map((g, i) =>
      run("ffmpeg", ["-v", "error", "-y", "-ss", g.start.toFixed(3), "-to", g.end.toFixed(3), "-i", wav, "-ac", "1", "-ar", "16000", files[i]!]),
    ),
  );
  await run("whisper-cli", ["-m", model, "-l", "fr", "-ojf", "-np", "-mc", "0", ...files.flatMap((f) => ["-f", f])]);
  const texts = files.map((f) => {
    try {
      const segs = (JSON.parse(readFileSync(`${f}.json`, "utf8")) as {
        transcription: { text: string; tokens: { text: string; p: number }[] }[];
      }).transcription;
      return segs
        .filter((s) => {
          const toks = s.tokens.filter((t) => !/^\[_/.test(t.text));
          const conf = toks.reduce((n, t) => n + t.p, 0) / Math.max(1, toks.length);
          return conf >= MIN_CONFIDENCE && !HALLUCINATION.test(s.text);
        })
        .map((s) => s.text.trim())
        .join(" ");
    } catch {
      return "";
    }
  });
  rmSync(tmp, { recursive: true, force: true });
  return texts;
}
