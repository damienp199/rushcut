/**
 * Alignement forcé CTC (modèle MMS) : la partie pure, portée de `ctc-forced-aligner` 1.0.2 (Python) à l'identique,
 * pour obtenir les mêmes temps sans Python. engine/align.ts lit le son et fait tourner le modèle.
 */

/** Vocabulaire du modèle ; `<star>` (dernière colonne, log-proba 0) absorbe ce qui précède chaque mot. */
const VOCAB = ["<blank>", "<pad>", "</s>", "<unk>", ..."aienoutsrmkldghybpwcvjzf'qx"];
const BLANK = 0;
const STAR = VOCAB.length;
const INDEX = new Map(VOCAB.map((c, i) => [c, i]));

/** Ce que `unidecode` donne de différent d'un simple retrait des accents (latin, ponctuation, monnaies). */
const TRANSLIT: Record<string, string> = {"¢":"c","¥":"y","§":"ss","®":"r","µ":"m","Æ":"ae","Ð":"d","Ø":"o","Þ":"th","ß":"ss","æ":"ae","ð":"d","ø":"o","þ":"th","Đ":"d","đ":"d","Ħ":"h","ħ":"h","ı":"i","ĸ":"k","Ł":"l","ł":"l","ŉ":"'n","Ŋ":"ng","ŋ":"ng","Œ":"oe","œ":"oe","Ŧ":"t","ŧ":"t","ƀ":"b","Ɓ":"b","Ƃ":"b","ƃ":"b","Ɔ":"o","Ƈ":"c","ƈ":"c","Ɖ":"d","Ɗ":"d","Ƌ":"d","ƌ":"d","ƍ":"d","Ɛ":"e","Ƒ":"f","ƒ":"f","Ɠ":"g","Ɣ":"g","ƕ":"hv","Ɩ":"i","Ɨ":"i","Ƙ":"k","ƙ":"k","ƚ":"l","ƛ":"l","Ɯ":"w","Ɲ":"n","ƞ":"n","Ɵ":"o","Ƣ":"oi","ƣ":"oi","Ƥ":"p","ƥ":"p","Ʀ":"r","Ʃ":"s","ƪ":"sh","ƫ":"t","Ƭ":"t","ƭ":"t","Ʈ":"t","Ʊ":"u","Ʋ":"v","Ƴ":"y","ƴ":"y","Ƶ":"z","ƶ":"z","Ʒ":"z","Ƹ":"zh","ƹ":"zh","ƺ":"zh","ƾ":"ts","ƿ":"w","Ǣ":"ae","ǣ":"ae","Ǥ":"g","ǥ":"g","Ǯ":"zh","ǯ":"zh","Ƕ":"hv","Ƿ":"w","Ǽ":"ae","ǽ":"ae","Ǿ":"o","ǿ":"o","Ȝ":"y","ȝ":"y","Ƞ":"n","ȡ":"d","Ȣ":"ou","ȣ":"ou","Ȥ":"z","ȥ":"z","ȴ":"l","ȵ":"n","ȶ":"t","ȷ":"j","ȸ":"db","ȹ":"qp","Ⱥ":"a","Ȼ":"c","ȼ":"c","Ƚ":"l","Ⱦ":"t","ȿ":"s","ɀ":"z","Ƀ":"b","Ʉ":"u","Ɇ":"e","ɇ":"e","Ɉ":"j","ɉ":"j","Ɋ":"q","ɋ":"q","Ɍ":"r","ɍ":"r","Ɏ":"y","ɏ":"y","ẞ":"ss","′":"'","″":"''","‴":"'''","⁋":"pp","⁗":"''''","₠":"ecu","₡":"cl","₢":"cr","₣":"ff","₤":"l","₥":"mil","₦":"n","₧":"pts","₩":"w","₪":"ns","₫":"d","₭":"k","₮":"t","₯":"dr","₰":"pf","₱":"p","₲":"g","₳":"a","₴":"uah","₵":"c","₶":"l","₷":"sm","₸":"t","₹":"rs","₺":"l","₻":"m","₼":"m","₽":"r","₾":"l","₿":"btc"};

/** Lettres que le modèle sait reconnaître pour un mot (a-z et apostrophe) ; vide : mot non alignable (≈, ponctuation). */
export function letters(word: string): string[] {
  const s = word
    .normalize("NFKC")
    .toLowerCase()
    .replace(/(?<=\S)[‘’‛](?=\S)/g, "'")
    .replace(/[‘’‛]/g, "");
  const ascii = [...s].map((c) => TRANSLIT[c] ?? c.normalize("NFD").replace(/\p{M}/gu, "")).join("");
  return [...ascii.replace(/[^a-z']/g, "")];
}

/**
 * Chemin CTC le plus probable (Viterbi) de `targets` dans `logProbs` (T × C, log-probas) : l'étiquette de chaque trame.
 * Même parcours et mêmes départages d'égalité que `align_ops` (C++) de ctc-forced-aligner.
 */
export function viterbi(logProbs: Float32Array, T: number, C: number, targets: number[]): Int32Array {
  const L = targets.length;
  const S = 2 * L + 1;
  const label = (i: number) => (i % 2 === 0 ? BLANK : targets[(i - 1) >> 1]!);
  let R = 0;
  for (let i = 1; i < L; i++) if (targets[i] === targets[i - 1]) R++;
  if (T < L + R) throw new Error("alignement : texte trop long pour le son");

  let prev = new Float32Array(S).fill(-Infinity);
  let cur = new Float32Array(S).fill(-Infinity);
  // Pas arrière de chaque état (0, 1 ou 2), rangé par trame à partir de offset[t] : 2 bits par état.
  const offset = new Int32Array(T);
  const bits: Uint8Array[] = [];
  let start = T - (L + R) > 0 ? 0 : 1;
  let end = S === 1 ? 1 : 2;
  for (let i = start; i < end; i++) prev[i] = logProbs[label(i)]!;
  for (let t = 1; t < T; t++) {
    if (T - t <= L + R) {
      if (start % 2 === 1 && targets[start >> 1] !== targets[(start >> 1) + 1]) start++;
      start++;
    }
    if (t <= L + R) {
      if (end % 2 === 0 && end < 2 * L && targets[end / 2 - 1] !== targets[end / 2]) end++;
      end++;
    }
    cur.fill(-Infinity);
    const row = t * C;
    const back = new Uint8Array(end - start);
    offset[t - 1] = start;
    bits[t - 1] = back;
    let i = start;
    if (start === 0) {
      cur[0] = prev[0]! + logProbs[row + BLANK]!;
      i = 1;
    }
    for (; i < end; i++) {
      const x0 = prev[i]!;
      const x1 = prev[i - 1]!;
      const x2 = i % 2 !== 0 && i !== 1 && targets[i >> 1] !== targets[(i >> 1) - 1] ? prev[i - 2]! : -Infinity;
      let best = x0;
      if (x2 > x1 && x2 > x0) (best = x2), (back[i - start] = 2);
      else if (x1 > x0 && x1 > x2) (best = x1), (back[i - start] = 1);
      cur[i] = best + logProbs[row + label(i)]!;
    }
    [prev, cur] = [cur, prev];
  }
  const path = new Int32Array(T);
  let s = prev[S - 1]! > prev[S - 2]! ? S - 1 : S - 2;
  for (let t = T - 1; t >= 0; t--) {
    path[t] = label(s);
    const k = Math.max(t - 1, 0);
    s -= bits[k]?.[s - offset[k]!] ?? 0;
  }
  return path;
}

type Run = { label: number; start: number; end: number };

/** Plages consécutives de même étiquette (bornes incluses). */
function runs(path: Int32Array): Run[] {
  const out: Run[] = [];
  for (let a = 0; a < path.length; ) {
    let b = a;
    while (b < path.length && path[b] === path[a]) b++;
    out.push({ label: path[a]!, start: a, end: b - 1 });
    a = b;
  }
  return out;
}

/**
 * Temps (s) de chaque mot, d'après leurs lettres (`letters`) et les log-probas du modèle (T × C, sans
 * la colonne `<star>`, ajoutée ici). `stride` : durée d'une trame en ms.
 */
export function wordTimes(words: string[][], emissions: Float32Array, T: number, C: number, stride: number): { start: number; end: number }[] {
  const C2 = C + 1;
  const logProbs = new Float32Array(T * C2);
  for (let t = 0; t < T; t++) logProbs.set(emissions.subarray(t * C, t * C + C), t * C2);
  // Chaque mot est précédé de <star> : [<star>, mot1, <star>, mot2, …].
  const tokens = words.flatMap((w) => [[STAR], w.map((c) => INDEX.get(c)!)]);
  const segs = runs(viterbi(logProbs, T, C2, tokens.flat()));

  // Pour chaque jeton, la plage de segments qui le portent (get_spans).
  const intervals: [number, number][] = [];
  let tok = 0;
  let pos = 0;
  let first = 0;
  for (let k = 0; k < segs.length && tok < tokens.length; k++) {
    const seg = segs[k]!;
    if (seg.label === BLANK) continue;
    const want = tokens[tok]!;
    if (seg.label !== want[pos]) throw new Error("alignement : chemin incohérent");
    if (pos === 0) first = k;
    if (pos === want.length - 1) {
      intervals.push([first, k]);
      tok++;
      pos = 0;
      // Un mot sans lettre prend la place du segment qui le précède.
      while (tok < tokens.length && tokens[tok]!.length === 0) intervals.push([k, k]), tok++;
    } else pos++;
  }
  if (tok !== tokens.length) throw new Error("alignement : mots manquants");

  const out: { start: number; end: number }[] = [];
  intervals.forEach(([a, b], idx) => {
    let from = segs[a]!.start;
    let to = segs[b]!.end;
    const before = segs[a - 1];
    if (before?.label === BLANK) from = idx === 0 ? before.start : Math.trunc((before.start + before.end) / 2);
    const after = segs[b + 1];
    if (after?.label === BLANK) to = idx === intervals.length - 1 ? after.end : Math.floor((after.start + after.end) / 2);
    if (idx % 2 === 1) out.push({ start: (from * stride) / 1000, end: (to * stride) / 1000 });
  });
  for (let i = 0; i + 1 < out.length; i++) if (out[i + 1]!.start < out[i]!.end) out[i + 1]!.start = out[i]!.end;
  return out;
}
