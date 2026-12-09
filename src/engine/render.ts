import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Project } from "../core/project";
import { finishFilters } from "./enhance";
import { segments } from "../core/timeline";
import { buildFinalMontage } from "./montage";
import { startMediaServer } from "./media-server";
import { run } from "./run";
import { archiveOutput, outputFile, workDir } from "./workspace";

export interface RenderResult {
  output: string;
}

/**
 * projet.json → <vidéo>_final.mp4 à la racine du projet.
 * 1. Montage continu (engine/montage.ts) : vidéo coupée, son final, finition image et son (ADR 0019).
 * 2. Remotion rend la composition src/video dessus (cadrages, sous-titres animés, accroche) ; on y remet le son du montage.
 * onProgress reçoit une valeur entre 0 et 1.
 */
export async function render(p: Project, repoRoot: string, onProgress?: (ratio: number) => void): Promise<RenderResult> {
  if (segments(p).length === 0) throw new Error("Rien à rendre : tout est coupé.");
  const dir = workDir(p.source);
  const out = outputFile(p.source);
  mkdirSync(dir, { recursive: true });

  // Le montage continu porte déjà la vidéo coupée et le son final (fondus, volume) : Remotion y ajoute
  // cadrages, sous-titres et accroche, puis on remet le son du montage tel quel.
  // Montage de l'export : passages gardés seulement, avec la finition image et son (ADR 0019).
  const montage = await buildFinalMontage(p, await finishFilters(p, repoRoot));
  onProgress?.(0.3);
  const server = await startMediaServer();
  try {
    const props = join(dir, "props.json");
    writeFileSync(props, JSON.stringify({ project: p, src: server.url(p.source), montage: server.url(montage.file) }));
    const raw = join(dir, "rendu-brut.mp4");
    await run(
      "pnpm",
      // verbose : le journal garde ce que Chrome a dit avant de tomber (ADR 0031).
      ["exec", "remotion", "render", "src/video/index.tsx", "Main", raw, `--props=${props}`, "--log=verbose", "--crf=20", "--muted"],
      {
        cwd: repoRoot,
        onStdout: (chunk) => {
          // Seules les lignes de progression : le mode verbose écrit d'autres « n/m ».
          const m = [...chunk.matchAll(/Render(?:ing|ed)[^\n]*?(\d+)\/(\d+)/g)].pop();
          if (m && onProgress) onProgress(0.3 + Math.min(0.6, (Number(m[1]) / Number(m[2])) * 0.6));
        },
        // Le détail image par image (plusieurs Mo) noierait le reste.
        noise: /^\s*(\[compositor\]|\[Tab \d+, (delay|continue)Render\(\)\]|Render(ed|ing) |Encoded \d|Frame \d)/,
      },
    );
    await run("ffmpeg", [
      "-v", "error", "-y",
      "-i", raw,
      "-i", montage.file,
      "-map", "0:v", "-map", "1:a",
      "-c", "copy",
      "-shortest",
      "-movflags", "+faststart",
      join(dir, "final.mp4"),
    ]);
    // Le précédent _final reste intact jusqu'au bout (export annulé ou échoué), puis rejoint les versions.
    archiveOutput(p.source);
    renameSync(join(dir, "final.mp4"), out);
  } finally {
    server.close();
    rmSync(montage.file, { force: true });
  }
  rmSync(join(dir, "rendu-brut.mp4"), { force: true });
  onProgress?.(1);
  return { output: out };
}
