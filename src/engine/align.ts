import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { run } from "./run";

/**
 * Alignement forcé (scripts/align.py, modèle MMS) : remplace les temps approximatifs de Whisper (±0,1 s)
 * par des temps précis, indispensables pour couper un mot sans en laisser la moitié.
 * Les mots sont modifiés en place ; un mot non alignable (≈, vide) garde ses temps. Si l'alignement échoue,
 * tous les temps sont gardés.
 */
export async function alignWords(
  words: { text: string; start: number; end: number }[],
  wav: string,
  dir: string,
  repoRoot: string,
): Promise<boolean> {
  const input = join(dir, "mots.json");
  const output = join(dir, "alignement.json");
  writeFileSync(input, JSON.stringify(words.map((w) => w.text.trim())));
  await run(
    "uv",
    [
      "run", "--quiet", "--with", "ctc-forced-aligner==1.0.2", "--with", "unidecode",
      "python", join(repoRoot, "scripts", "align.py"), wav, input, join(repoRoot, "models", "mms-align.onnx"), output,
    ],
    undefined,
    repoRoot,
  );
  const stamps = JSON.parse(readFileSync(output, "utf8")) as { index: number; start: number; end: number }[];
  rmSync(input, { force: true });
  rmSync(output, { force: true });
  if (stamps.length === 0) return false;
  for (const s of stamps) {
    const w = words[s.index];
    if (!w) return false;
    w.start = s.start;
    w.end = Math.max(s.end, s.start + 0.04);
  }
  return true;
}
