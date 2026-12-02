import { resolve } from "node:path";
import { autoEdit } from "./engine/autoedit";
import { enhance } from "./engine/enhance";
import { modelPath, vadModelPath } from "./engine/config";
import { prepare } from "./engine/prepare";
import { render } from "./engine/render";
import { loadProject } from "./engine/workspace";

// Usage : pnpm prepare-video <vidéo> | pnpm render-video <vidéo> | tsx src/cli.ts auto <vidéo>
const [command, file] = process.argv.slice(2);
if (!command || !file) {
  console.error("Usage : tsx src/cli.ts prepare|render <chemin de la vidéo brute>");
  process.exit(1);
}
const source = resolve(file);

if (command === "prepare") {
  const p = await prepare(source, { model: modelPath(process.cwd()), vadModel: vadModelPath(process.cwd()), onStep: (s) => console.log(`• ${s}`) });
  console.log("• Montage par Claude + amélioration image et son");
  const [r] = await Promise.all([autoEdit(p), enhance(p, process.cwd())]);
  console.log(`  ${r.breaks} coupures de sous-titres, ${r.cuts} mots coupés, ${r.keptPauses} pauses gardées, accroche : « ${r.hook} »\n  ${r.notes}`);
} else if (command === "auto") {
  const r = await autoEdit(loadProject(source));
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
