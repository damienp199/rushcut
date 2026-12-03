import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Project } from "../core/project";
import { segments, toOutput } from "../core/timeline";
import { findIssues, type Issue } from "../core/verify";
import { run } from "./run";
import { projectDir, workDir } from "./workspace";

/**
 * Vérifie la vidéo finale : la retranscrit et la compare aux mots gardés.
 * Un passage attendu mais absent = coupe suspecte (mot mangé, coupe au mauvais endroit).
 */
export async function verify(p: Project, output: string, model: string): Promise<Issue[]> {
  const dir = workDir(p.source);
  mkdirSync(dir, { recursive: true });
  const wav = join(dir, "verif.wav");
  await run("ffmpeg", ["-v", "error", "-y", "-i", output, "-ac", "1", "-ar", "16000", wav]);
  const base = join(dir, "verif");
  await run("whisper-cli", ["-m", model, "-l", "fr", "-f", wav, "-oj", "-of", base, "-np"]);
  const heard = (JSON.parse(readFileSync(`${base}.json`, "utf8")) as { transcription: { text: string }[] }).transcription
    .flatMap((t) => t.text.split(/\s+/))
    .filter(Boolean);

  const segs = segments(p);
  const expected = p.words
    // Les passages récupérés sont justement ceux que Whisper saute : on ne les attend pas.
    .filter((w) => !w.cut && !w.recovered && w.text.trim())
    .map((w) => ({ text: w.text, at: toOutput(segs, w.start), sourceAt: w.start }));
  // Contre-vérification : Whisper saute parfois un mot sur une longue vidéo. Chaque alerte est réécoutée
  // sur 4 s autour de l'instant ; elle n'est gardée que si les mots manquent encore.
  const issues: Issue[] = [];
  for (const issue of findIssues(expected, heard)) {
    const local = join(dir, "verif-local.wav");
    await run("ffmpeg", ["-v", "error", "-y", "-ss", String(Math.max(0, issue.at - 2)), "-t", "4", "-i", output, "-ac", "1", "-ar", "16000", local]);
    await run("whisper-cli", ["-m", model, "-l", "fr", "-f", local, "-oj", "-of", `${base}-local`, "-np"]);
    const near = (JSON.parse(readFileSync(`${base}-local.json`, "utf8")) as { transcription: { text: string }[] }).transcription
      .flatMap((t) => t.text.split(/\s+/))
      .filter(Boolean);
    const still = findIssues(issue.missing.map((text, i) => ({ text, at: i })), near);
    if (still.length > 0) issues.push(issue);
  }
  for (const f of ["verif.wav", "verif-local.wav", "verif.json", "verif-local.json"]) rmSync(join(dir, f), { force: true });
  writeFileSync(join(projectDir(p.source), "verification.json"), JSON.stringify(issues, null, 2));
  return issues;
}
