/** Mot attendu dans la vidéo finale, avec son instant de sortie (s). */
export interface ExpectedWord {
  text: string;
  at: number;
  /** Instant dans la vidéo source (s), pour y aller depuis l'app. */
  sourceAt?: number;
}

export interface Issue {
  /** Instant dans la vidéo finale (s). */
  at: number;
  sourceAt?: number;
  /** Mots attendus manquants ou tronqués à cet endroit. */
  missing: string[];
}

const norm = (w: string) =>
  w
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]/g, "");

/** Même mot, à une lettre près pour les mots de 4 lettres et plus (variantes d'orthographe de Whisper : flow/flot). */
function same(x: string, y: string): boolean {
  if (x === y) return true;
  if (Math.min(x.length, y.length) < 4 || Math.abs(x.length - y.length) > 1) return false;
  let i = 0;
  while (i < x.length && x[i] === y[i]) i++;
  const tail = (u: string, v: string) => u.slice(i + 1) === v.slice(i + 1) || u.slice(i + 1) === v.slice(i) || u.slice(i) === v.slice(i + 1);
  return tail(x, y);
}

/**
 * Compare les mots attendus à la retranscription de la vidéo finale (plus longue sous-suite commune).
 * Les mots attendus absents, regroupés par passage, sont des coupes suspectes.
 * Les écarts isolés d'un seul mot court sont ignorés (bruit de transcription).
 */
export function findIssues(expectedWords: ExpectedWord[], heard: string[]): Issue[] {
  // Comparaison par morceaux : « fais-le-moi », « fais-le moi » et « c'est » se découpent pareil des deux côtés.
  const pieces = (w: string) => w.split(/[\s'’-]+/).map(norm).filter(Boolean);
  const expected = expectedWords.flatMap((w) => pieces(w.text).map((p) => ({ ...w, text: p })));
  const a = expected.map((w) => w.text);
  const b = heard.flatMap(pieces);
  const n = a.length;
  const m = b.length;
  const lcs: Uint16Array[] = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      lcs[i]![j] = same(a[i]!, b[j]!) ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);

  const missing: number[] = [];
  let i = 0;
  let j = 0;
  while (i < n) {
    if (j < m && same(a[i]!, b[j]!)) {
      i++;
      j++;
    } else if (j < m && lcs[i]![j + 1]! >= lcs[i + 1]![j]!) j++;
    else missing.push(i++);
  }

  const issues: Issue[] = [];
  for (const k of missing) {
    const last = issues[issues.length - 1];
    const w = expected[k]!;
    if (last && w.at - last.at < 2) last.missing.push(w.text.trim());
    else issues.push({ at: w.at, ...(w.sourceAt !== undefined && { sourceAt: w.sourceAt }), missing: [w.text.trim()] });
  }
  return issues.filter((x) => x.missing.length > 1 || x.missing[0]!.length > 3);
}
