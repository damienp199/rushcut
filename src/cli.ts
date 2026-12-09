import { readPcm16 } from "./engine/prepare";
import { frames, refineEdges } from "./core/raccord";
import { join } from "node:path";
import { autoEdit, montageVersion } from "./engine/autoedit";
import { alignWords } from "./engine/align";
import { recoverGaps } from "./engine/recover";
import { measurePitchJumps } from "./engine/prosody";
import { modelPath } from "./engine/config";
import { refineWordBoundaries } from "./core/cuts";
import { Look, LOOKS } from "./core/project";
import { audioFile, findSource, config, inboxVideos, listVideos, loadProject, loadReference, publicationFile, saveProject, setConfig, workDir } from "./engine/workspace";
import { exportProject, importAll, prepareProject, publishProject, status, validate } from "./engine/pipeline";
import { cancelTask, readTask } from "./engine/tasks";
import { journalFile, lastEntry, machine } from "./engine/journal";
import { chromeCheck, crashReports, evicted, evictedBrowserFiles, icloudState, sleepLog } from "./engine/diagnostic";
import { bilan, VERSIONS } from "./core/learning";

/**
 * Tout le pipeline sans l'app (pnpm rushcut <commande>) ; <projet> = nom du dossier, son chemin ou la vidéo.
 *   import                 inbox → un dossier par vidéo, puis préparation de chacune
 *   prepare <projet>       transcription, passe Claude, amélioration (relance une préparation échouée)
 *   auto <projet>          relance la passe Claude
 *   export <projet>        <vidéo>_final.mp4, vérifié (et la publication, si elle n'existe pas encore)
 *   publication <projet>   (re)génère titres, description et tags (revue.json, publication.md)
 *   valider <projet>       range le projet exporté dans _final/ (reprendre <projet> : le remet en cours)
 *   cancel <projet>        annule la tâche en cours (le _final précédent reste intact)
 *   status [--json]        état de chaque projet
 *   bilan [--exemples]     ce que l'utilisateur a corrigé, par version (calibrage)
 *   diagnostic [<projet>]  la machine, et la dernière tâche du projet (sinon : des projets en échec), pour une issue
 *   reglages [--dossier <chemin>] [--inbox <chemin>] [--look <look>]
 */
const repoRoot = join(import.meta.dirname, "..");
const [command, arg] = process.argv.slice(2);
const flag = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const source = () => {
  if (!arg) {
    console.error(`Usage : pnpm rushcut ${command} <projet>`);
    process.exit(1);
  }
  return findSource(arg);
};

if (command === "import") {
  const done = await importAll(repoRoot, (s) => console.log(`• ${s}`));
  console.log(done.length ? `${done.length} projet(s) préparé(s)` : "Rien à importer");
} else if (command === "status") {
  const all = status();
  if (process.argv.includes("--json")) console.log(JSON.stringify({ ...config(), attente: inboxVideos(), projets: all }, null, 2));
  else {
    for (const f of inboxVideos()) console.log(`inbox        ${f}`);
    for (const p of all) {
      const t = p.task;
      const what = t?.erreur ? `échec ${t.tache} : ${t.erreur}` : t ? `${t.tache} ${Math.round(t.progression * 100)} % (${t.etape})` : p.ready ? "prêt" : "à préparer";
      const final = p.final ? ` · exporté ${new Date(p.final.date).toLocaleString("fr-CH", { dateStyle: "short", timeStyle: "short" })}` : "";
      console.log(`${p.name.padEnd(36)} ${what}${final}`);
    }
  }
} else if (command === "reglages") {
  const set = Object.fromEntries(["dossier", "inbox", "look"].flatMap((k) => (flag(k) ? [[k, flag(k)]] : [])));
  if (set.look && !Look.safeParse(set.look).success) throw new Error(`Look inconnu : ${set.look} (${LOOKS.join(", ")})`);
  const c = Object.keys(set).length ? setConfig(set) : config();
  console.log(`dossier ${c.dossier}\ninbox   ${c.inbox}\nlook    ${c.look}`);
} else if (command === "prepare") {
  await prepareProject(source(), repoRoot);
  console.log("Prêt");
} else if (command === "export" || command === "render") {
  const out = await exportProject(source(), repoRoot);
  console.log(`→ ${out.output}`);
} else if (command === "publication") {
  const src = source();
  await publishProject(src, repoRoot);
  console.log(`→ ${publicationFile(src)}`);
} else if (command === "valider" || command === "reprendre") {
  console.log(`→ ${validate(source(), command === "valider")}`);
} else if (command === "diagnostic") {
  // Pour signaler un problème (ADR 0031) : la machine, puis la dernière tâche, tronquée pour tenir dans une issue.
  const MAX = 30_000;
  const projects = arg ? [findSource(arg)] : listVideos().map((v) => v.source).filter((s) => readTask(s)?.erreur);
  const parts = [
    `## Machine\n${machine(repoRoot)}`,
    `## Dossier de l'app\n${repoRoot} : ${icloudState(repoRoot)} ; fichiers du navigateur de rendu déchargés par iCloud : ${evictedBrowserFiles(repoRoot)}`,
    `## Dossier des projets\n${config().dossier} : ${icloudState(config().dossier)}`,
    `## Chrome (une image rendue)\n${await chromeCheck(repoRoot)}`,
    `## Plantages (7 jours)\n${crashReports()}`,
    `## Veille (2 jours)\n${sleepLog()}`,
  ];
  for (const src of projects) {
    const t = readTask(src);
    const entry = lastEntry(src) ?? "(pas de journal : aucune tâche lancée depuis cette version)";
    const state = t ? `${t.tache} ${t.erreur ? `en échec : ${t.erreur}` : `en cours, ${Math.round(t.progression * 100)} % (${t.etape})`}` : "aucune tâche";
    parts.push(`## ${src}\nTâche : ${state}${evicted(src) ? "\nVidéo déchargée par iCloud" : ""}\nJournal complet : ${journalFile(src)}\n\n${entry.length > MAX ? `[…début omis]\n${entry.slice(-MAX)}` : entry}`);
  }
  if (!arg && projects.length === 0) parts.push("Aucun projet en échec.");
  console.log(parts.join("\n\n"));
} else if (command === "cancel") {
  console.log(cancelTask(source()) ? "Annulé" : "Aucune tâche");
} else if (command === "bilan") {
  // Ce que l'utilisateur a corrigé sur les vidéos validées, par version (core/learning.ts, ADR 0027).
  const videos = listVideos()
    .filter((v) => v.done && v.status !== "brut")
    .map((v) => ({ project: loadProject(v.source), reference: loadReference(v.source) }));
  console.log(bilan(videos, { montage: montageVersion(repoRoot), frontieres: VERSIONS.frontieres }, process.argv.includes("--exemples")));
} else if (command === "pitch") {
  const src = source();
  // Mesure les sauts d'intonation aux blancs d'un projet existant.
  const p = loadProject(src);
  measurePitchJumps(p.silences, audioFile(src), p.duration);
  saveProject(p);
  const jumps = p.silences.filter((s) => (s.pitchJump ?? 0) >= 4).length;
  console.log(`${p.silences.length} blancs mesurés, ${jumps} raccords d'intonation difficiles`);
} else if (command === "recover") {
  const src = source();
  // Récupère la parole non transcrite d'un projet existant (les décisions de montage sont gardées).
  const p = loadProject(src);
  const before = p.words.length;
  p.words = await recoverGaps(p.words, p.silences, audioFile(src), workDir(src), modelPath(repoRoot));
  saveProject(p);
  const added = p.words.filter((w) => w.recovered);
  console.log(`${p.words.length - before} éléments ajoutés : ${added.map((w) => w.text.trim() || "≈").join(" | ")}`);
} else if (command === "align") {
  const src = source();
  // Aligne précisément les mots d'un projet existant (sans perdre les décisions de montage).
  const p = loadProject(src);
  const ok = await alignWords(p.words, audioFile(src), repoRoot);
  p.frontieres = VERSIONS.frontieres;
  saveProject(p);
  console.log(ok ? `${p.words.length} mots alignés` : "Alignement impossible, temps inchangés");
} else if (command === "refine") {
  const src = source();
  // Recale les frontières de mots d'un projet existant sur le son (sans perdre les décisions de montage).
  const p = loadProject(src);
  refineWordBoundaries(p.words, p.silences);
  p.frontieres = VERSIONS.frontieres;
  saveProject(p);
  console.log(`${p.words.length} mots recalés`);
} else if (command === "raccord") {
  const src = source();
  // Rattrape les bords de mots mangés par l'alignement (core/raccord.ts) sur un projet existant ;
  // les frontières réglées à la main restent à leur place.
  const p = loadProject(src);
  const before = p.words.map((w) => ({ start: w.start, end: w.end }));
  const moved = refineEdges(p.words, frames(readPcm16(audioFile(src)), 16000));
  p.words.forEach((w, i) => {
    if (w.startOffset) w.startOffset -= Math.round((w.start - before[i]!.start) * 1000);
    if (w.endOffset) w.endOffset -= Math.round((w.end - before[i]!.end) * 1000);
  });
  p.frontieres = VERSIONS.frontieres;
  saveProject(p);
  console.log(`${moved} bords de mots rattrapés`);
} else if (command === "auto") {
  const r = await autoEdit(loadProject(source()), repoRoot);
  console.log(`${r.breaks} coupures de sous-titres, ${r.cuts} mots coupés, ${r.keptPauses} pauses gardées, accroche : « ${r.hook} »\n${r.notes}`);
} else {
  console.error(`Commande inconnue : ${command}`);
  process.exit(1);
}
