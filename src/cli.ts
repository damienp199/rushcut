import { readPcm16 } from "./engine/prepare";
import { frames, refineEdges } from "./core/raccord";
import { resolve } from "node:path";
import { autoEdit } from "./engine/autoedit";
import { enhance } from "./engine/enhance";
import { alignWords } from "./engine/align";
import { recoverGaps } from "./engine/recover";
import { measurePitchJumps } from "./engine/prosody";
import { modelPath, vadModelPath } from "./engine/config";
import { prepare } from "./engine/prepare";
import { render } from "./engine/render";
import { join } from "node:path";
import { refineWordBoundaries } from "./core/cuts";
import { listVideos, loadProject, loadReference, projectDir, saveProject } from "./engine/workspace";
import { corrections, summary } from "./core/learning";

// Usage : pnpm prepare-video <vidéo> | pnpm render-video <vidéo> | tsx src/cli.ts auto <vidéo>
const [command, file] = process.argv.slice(2);
if (!command || !file) {
  console.error("Usage : tsx src/cli.ts prepare|render <chemin de la vidéo brute>");
  process.exit(1);
}
const source = resolve(file ?? ".");

if (command === "prepare") {
  const p = await prepare(source, { model: modelPath(process.cwd()), repoRoot: process.cwd(), vadModel: vadModelPath(process.cwd()), onStep: (s) => console.log(`• ${s}`) });
  console.log("• Montage par Claude + amélioration image et son");
  const [r] = await Promise.all([autoEdit(p, process.cwd()), enhance(p, process.cwd())]);
  console.log(`  ${r.breaks} coupures de sous-titres, ${r.cuts} mots coupés, ${r.keptPauses} pauses gardées, accroche : « ${r.hook} »\n  ${r.notes}`);
} else if (command === "pitch") {
  // Mesure les sauts d'intonation aux blancs d'un projet existant.
  const p = loadProject(source);
  measurePitchJumps(p.silences, join(projectDir(source), "audio.wav"), p.duration);
  saveProject(p);
  const jumps = p.silences.filter((s) => (s.pitchJump ?? 0) >= 4).length;
  console.log(`${p.silences.length} blancs mesurés, ${jumps} raccords d'intonation difficiles`);
} else if (command === "recover") {
  // Récupère la parole non transcrite d'un projet existant (les décisions de montage sont gardées).
  const p = loadProject(source);
  const before = p.words.length;
  p.words = await recoverGaps(p.words, p.silences, join(projectDir(source), "audio.wav"), projectDir(source), modelPath(process.cwd()));
  saveProject(p);
  const added = p.words.filter((w) => w.recovered);
  console.log(`${p.words.length - before} éléments ajoutés : ${added.map((w) => w.text.trim() || "≈").join(" | ")}`);
} else if (command === "align") {
  // Aligne précisément les mots d'un projet existant (sans perdre les décisions de montage).
  const p = loadProject(source);
  const ok = await alignWords(p.words, join(projectDir(source), "audio.wav"), projectDir(source), process.cwd());
  saveProject(p);
  console.log(ok ? `${p.words.length} mots alignés` : "Alignement impossible, temps inchangés");
} else if (command === "refine") {
  // Recale les frontières de mots d'un projet existant sur le son (sans perdre les décisions de montage).
  const p = loadProject(source);
  refineWordBoundaries(p.words, p.silences);
  saveProject(p);
  console.log(`${p.words.length} mots recalés`);
} else if (command === "bilan") {
  // Ce que l'utilisateur a corrigé, sur toutes les vidéos préparées (core/learning.ts).
  const all = listVideos()
    .filter((v) => v.status !== "brut")
    .map((v) => corrections(loadProject(v.source), loadReference(v.source)));
  console.log(`${all.length} vidéos\n${summary(all)}`);
} else if (command === "raccord") {
  // Rattrape les bords de mots mangés par l'alignement (core/raccord.ts) sur un projet existant ;
  // les frontières réglées à la main restent à leur place.
  const p = loadProject(source);
  const before = p.words.map((w) => ({ start: w.start, end: w.end }));
  const moved = refineEdges(p.words, frames(readPcm16(join(projectDir(source), "audio.wav")), 16000));
  p.words.forEach((w, i) => {
    if (w.startOffset) w.startOffset -= Math.round((w.start - before[i]!.start) * 1000);
    if (w.endOffset) w.endOffset -= Math.round((w.end - before[i]!.end) * 1000);
  });
  saveProject(p);
  console.log(`${moved} bords de mots rattrapés`);
} else if (command === "auto") {
  const r = await autoEdit(loadProject(source), process.cwd());
  console.log(`${r.breaks} coupures de sous-titres, ${r.cuts} mots coupés, ${r.keptPauses} pauses gardées, accroche : « ${r.hook} »\n${r.notes}`);
} else if (command === "render") {
  let last = -1;
  const out = await render(loadProject(source), process.cwd(), (r) => {
    const pct = Math.floor(r * 10) * 10;
    if (pct !== last) console.log(`${(last = pct)} %`);
  });
  console.log(`→ ${out.output}`);
  for (const i of out.issues) console.log(`  ⚠ ${i.at.toFixed(1)} s : « ${i.missing.join(" ")} » introuvable`);
  if (out.issues.length === 0) console.log("  ✓ Vérification : aucune coupe suspecte");
} else {
  console.error(`Commande inconnue : ${command}`);
  process.exit(1);
}
