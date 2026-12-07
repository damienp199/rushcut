/**
 * Compare deux modèles d'alignement sur les coupes de vrais projets : chiffres des écarts, et page d'écoute à l'aveugle
 * des coupes qui diffèrent le plus.
 *
 * Usage : pnpm -s exec tsx scripts/comparer-alignement.ts <modèle-B.onnx> <dossier de sortie> [projet…]
 * A = le modèle de l'app (models/, ALIGN_MODEL_FILE). Sans projet : tous ceux dont le son est extrait.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { frames, refineEdges } from "../src/core/raccord";
import type { Project } from "../src/core/project";
import { removedIntervals, type Interval } from "../src/core/timeline";
import { ALIGN_MODEL_FILE, alignWords } from "../src/engine/align";
import { readPcm16 } from "../src/engine/prepare";
import { audioFile, findSource, listVideos, loadProject } from "../src/engine/workspace";

const repoRoot = resolve(import.meta.dirname, "..");
const [modelB, outArg, ...names] = process.argv.slice(2);
if (!modelB || !outArg) throw new Error("Usage : comparer-alignement.ts <modèle-B.onnx> <sortie> [projet…]");
const modelA = join(repoRoot, "models", ALIGN_MODEL_FILE);
const out = resolve(outArg);
mkdirSync(join(out, "clips"), { recursive: true });

/** Au-delà, une coupe mérite l'écoute (une trame du modèle). */
const AUDIBLE = 0.02;
const MAX_CLIPS = 40;
const AROUND = 2;

const sources = names.length > 0 ? names.map(findSource) : listVideos().map((v) => v.source).filter((s) => existsSync(audioFile(s)));

/** Coupes du projet si ses mots sont alignés avec `model`, comme à la préparation (alignement puis raccord). */
async function cutsWith(p: Project, model: string, f: ReturnType<typeof frames>): Promise<Interval[]> {
  const words = p.words.map((w) => ({ ...w }));
  const aligned = words.filter((w) => !w.recovered);
  await alignWords(aligned, audioFile(p.source), repoRoot, model);
  refineEdges(words, f);
  return removedIntervals({ ...p, words });
}

type Cut = { project: string; source: string; a: Interval; b: Interval; before: string; after: string; dStart: number; dEnd: number };
const cuts: Cut[] = [];
for (const source of sources) {
  const p = loadProject(source);
  if (!p.words.some((w) => w.cut)) continue;
  const f = frames(readPcm16(audioFile(source)), 16000);
  const A = await cutsWith(p, modelA, f);
  const B = await cutsWith(p, modelB, f);
  const name = source.split("/").at(-2)!;
  for (const a of A) {
    if (a.start <= 0 || a.end >= p.duration) continue;
    const overlap = (b: Interval) => Math.min(a.end, b.end) - Math.max(a.start, b.start);
    const b = B.reduce<Interval | undefined>((best, x) => (overlap(x) > (best ? overlap(best) : 0) ? x : best), undefined);
    if (!b) continue;
    const kept = p.words.filter((w) => !w.cut && w.text.trim());
    const before = kept.filter((w) => w.end <= a.start + 0.3).at(-1)?.text.trim() ?? "";
    const after = kept.find((w) => w.start >= a.end - 0.3)?.text.trim() ?? "";
    cuts.push({ project: name, source, a, b, before, after, dStart: b.start - a.start, dEnd: b.end - a.end });
  }
  console.log(`${name} : ${A.length} coupes`);
}

const stat = (xs: number[]) => {
  const abs = xs.map(Math.abs).sort((x, y) => x - y);
  const q = (k: number) => abs[Math.min(abs.length - 1, Math.floor(k * abs.length))] ?? 0;
  const ms = (x: number) => Math.round(x * 1000);
  return {
    n: xs.length,
    mediane: ms(q(0.5)),
    p95: ms(q(0.95)),
    max: ms(abs.at(-1) ?? 0),
    biais: ms(xs.reduce((s, x) => s + x, 0) / (xs.length || 1)),
    plus20: Math.round((100 * abs.filter((x) => x > AUDIBLE).length) / (abs.length || 1)),
    plus50: Math.round((100 * abs.filter((x) => x > 0.05).length) / (abs.length || 1)),
  };
};
const stats = { "fin avant la coupe": stat(cuts.map((c) => c.dStart)), "reprise après la coupe": stat(cuts.map((c) => c.dEnd)) };
console.table(stats);

/** Extrait audible d'une coupe : 2 s avant, 2 s après, raccordées avec les fondus du montage. */
function clip(source: string, cut: Interval, file: string) {
  const head = Math.min(AROUND, cut.start);
  execFileSync("ffmpeg", [
    "-v", "error", "-y",
    "-ss", (cut.start - head).toFixed(3), "-t", head.toFixed(3), "-i", source,
    "-ss", cut.end.toFixed(3), "-t", String(AROUND), "-i", source,
    "-filter_complex", `[0:a]afade=t=out:st=${Math.max(0, head - 0.03).toFixed(3)}:d=0.03[x];[1:a]afade=t=in:d=0.005[y];[x][y]concat=n=2:v=0:a=1`,
    "-vn", "-c:a", "aac", "-b:a", "160k", file,
  ]);
}

const listen = cuts
  .filter((c) => Math.max(Math.abs(c.dStart), Math.abs(c.dEnd)) > AUDIBLE)
  .sort((x, y) => Math.max(Math.abs(y.dStart), Math.abs(y.dEnd)) - Math.max(Math.abs(x.dStart), Math.abs(x.dEnd)))
  .slice(0, MAX_CLIPS);
const rows = listen.map((c, i) => {
  clip(c.source, c.a, join(out, "clips", `${i}-a.m4a`));
  clip(c.source, c.b, join(out, "clips", `${i}-b.m4a`));
  // Ordre tiré au hasard : l'écoute se fait à l'aveugle.
  const swap = Math.random() < 0.5;
  return { project: c.project, before: c.before, after: c.after, dStart: Math.round(c.dStart * 1000), dEnd: Math.round(c.dEnd * 1000), one: `clips/${i}-${swap ? "b" : "a"}.m4a`, two: `clips/${i}-${swap ? "a" : "b"}.m4a`, oneIsB: swap };
});
console.log(`${cuts.length} coupes comparées, ${listen.length} à écouter`);

const html = `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><title>Alignement : A/B</title>
<style>
body{font:14px/1.4 -apple-system,sans-serif;max-width:900px;margin:24px auto;padding:0 16px;color:#222}
table{border-collapse:collapse;width:100%}td,th{padding:6px 8px;border-bottom:1px solid #eee;text-align:left;vertical-align:middle}
.ctx{color:#555}.ctx b{color:#000}.d{font-variant-numeric:tabular-nums;color:#888;white-space:nowrap}
button{font:inherit;padding:3px 10px;border:1px solid #ccc;border-radius:6px;background:#fafafa;cursor:pointer}
button.on{background:#222;color:#fff;border-color:#222}#res{margin:16px 0;padding:12px;background:#f5f5f5;border-radius:8px}
</style></head><body>
<h1>A = modèle actuel, B = ${modelB.split("/").pop()}</h1>
<p>Écarts B − A sur ${cuts.length} coupes (ms) :</p>
<table><tr><th></th><th>médiane</th><th>p95</th><th>max</th><th>biais moyen</th><th>&gt; 20 ms</th><th>&gt; 50 ms</th></tr>
${Object.entries(stats).map(([k, s]) => `<tr><td>${k}</td><td>${s.mediane}</td><td>${s.p95}</td><td>${s.max}</td><td>${s.biais}</td><td>${s.plus20} %</td><td>${s.plus50} %</td></tr>`).join("")}
</table>
<h2>Écoute à l'aveugle (${rows.length} coupes, les plus différentes d'abord)</h2>
<p>Espace : rejoue le dernier extrait. L'ordre 1/2 est tiré au hasard.</p>
<table id="t"></table>
<div id="res"><button id="reveal">Révéler</button> <span id="score"></span></div>
<script>
const rows = ${JSON.stringify(rows)};
const key = "ab-" + ${JSON.stringify(out)};
const votes = JSON.parse(localStorage.getItem(key) || "{}");
let last = null;
const t = document.getElementById("t");
rows.forEach((r, i) => {
  const tr = document.createElement("tr");
  tr.innerHTML = '<td class="d">' + (i + 1) + '</td><td class="ctx">' + r.project + '<br><b>' + r.before + '</b> ✂ <b>' + r.after + '</b></td>' +
    '<td class="d">' + r.dStart + ' / ' + r.dEnd + ' ms</td>' +
    '<td><button data-p="one">▶ 1</button> <button data-p="two">▶ 2</button></td>' +
    '<td>' + ["1", "=", "2"].map((v) => '<button data-v="' + v + '">' + (v === "=" ? "pareil" : v + " mieux") + '</button>').join(" ") + '</td>';
  tr.querySelectorAll("[data-p]").forEach((b) => b.onclick = () => { last?.pause(); last = new Audio(r[b.dataset.p]); last.play(); });
  const mark = () => tr.querySelectorAll("[data-v]").forEach((b) => b.classList.toggle("on", votes[i] === b.dataset.v));
  tr.querySelectorAll("[data-v]").forEach((b) => b.onclick = () => { votes[i] = b.dataset.v; localStorage.setItem(key, JSON.stringify(votes)); mark(); });
  mark();
  t.appendChild(tr);
});
document.onkeydown = (e) => { if (e.code === "Space" && last) { e.preventDefault(); last.currentTime = 0; last.play(); } };
document.getElementById("reveal").onclick = () => {
  let a = 0, b = 0, same = 0;
  rows.forEach((r, i) => { const v = votes[i]; if (v === "=") same++; else if (v) ((v === "1") === r.oneIsB ? b++ : a++); });
  document.getElementById("score").textContent = "A (actuel) mieux : " + a + " · B mieux : " + b + " · pareil : " + same + " · sans avis : " + (rows.length - a - b - same);
};
</script></body></html>`;
writeFileSync(join(out, "index.html"), html);
console.log(join(out, "index.html"));
