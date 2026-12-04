import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Project } from "../core/project";
import type { Finish } from "./enhance";
import { FPS } from "../core/style";
import { frameSegments, montageKey, originalSegments, segments, type Segment } from "../core/timeline";
import { run } from "./run";
import { cacheDir, workDir } from "./workspace";

/** Fondu enchaîné quand la coupe tombe dans l'air d'un blanc (s). */
const XF_AIR = 0.1;
/** Coupe en pleine parole : le son gardé s'éteint avant la coupe, le suivant s'ouvre après (s). */
const FADE_OUT = 0.03;
const FADE_IN = 0.005;
/** Niveau de la nappe d'ambiance sous la voix. */
const BED_LEVEL = 0.7;

export interface Montage {
  key: string;
  file: string;
}

/**
 * Assemble les morceaux gardés en UNE vidéo continue (rushcut/cache/montage-<clé>.mp4) :
 * l'aperçu la lit d'un trait (pas de bascule entre lecteurs à chaque coupe) et le rendu en part.
 * Vidéo coupée à l'image près ; son en fondu adapté au raccord, nappe d'ambiance continue, volume normalisé.
 * Réutilisé tel quel si les coupes n'ont pas changé.
 */
/** Assemblages en cours dans ce processus : une même demande répétée attend le même résultat. */
const pending = new Map<string, Promise<Montage>>();

export async function buildMontage(p: Project): Promise<Montage> {
  const id = `${cacheDir(p.source)}|${montageKey(p.source, segments(p), FPS)}`;
  const running = pending.get(id);
  if (running) return running;
  const job = assemble(p).finally(() => pending.delete(id));
  pending.set(id, job);
  return job;
}

/**
 * Montage de l'export : le même, avec les filtres de finition (image, son) appliqués aux seuls passages gardés.
 * Fichier temporaire dans rushcut/cache/travail/, à supprimer après le rendu.
 */
export function buildFinalMontage(p: Project, finish: Finish): Promise<Montage> {
  return assemble(p, { finish });
}

/**
 * La vidéo brute entière, au même volume que le montage (rushcut/cache/original-<clé>.mp4) : l'aperçu la lit
 * quand les passages retirés sont affichés, et en attendant le montage. Sans elle, le son changerait de volume
 * à chaque bascule.
 */
export async function buildOriginal(p: Project): Promise<Montage> {
  const id = `${cacheDir(p.source)}|original`;
  const running = pending.get(id);
  if (running) return running;
  const job = assemble(p, { whole: true }).finally(() => pending.delete(id));
  pending.set(id, job);
  return job;
}

/**
 * Gain (dB) qui amène toute la vidéo au volume visé, mesuré une fois sur la source entière. Un gain fixe, et
 * non un réglage continu (loudnorm), pour qu'un même passage ait le même volume partout, d'un montage à l'autre
 * et dans l'original.
 */
async function sourceGain(p: Project): Promise<number> {
  const cache = join(cacheDir(p.source), "volume.json");
  const { size, mtimeMs } = statSync(p.source);
  try {
    const c = JSON.parse(readFileSync(cache, "utf8"));
    if (c.size === size && c.mtimeMs === mtimeMs && Number.isFinite(c.loudness)) return p.settings.loudness - c.loudness;
  } catch {
    // Pas encore mesuré.
  }
  const { stderr } = await run("ffmpeg", ["-hide_banner", "-nostats", "-i", p.source, "-vn", "-af", "loudnorm=print_format=json", "-f", "null", "-"]);
  const loudness = Number(JSON.parse(stderr.slice(stderr.lastIndexOf("{"), stderr.lastIndexOf("}") + 1)).input_i);
  if (!Number.isFinite(loudness)) throw new Error("Volume de la source illisible.");
  writeFileSync(cache, JSON.stringify({ size, mtimeMs, loudness }));
  return p.settings.loudness - loudness;
}

async function assemble(p: Project, { finish, whole }: { finish?: Finish; whole?: boolean } = {}): Promise<Montage> {
  const dir = cacheDir(p.source);
  const work = workDir(p.source);
  mkdirSync(work, { recursive: true });
  const media = p.source;
  const segs: Segment[] = whole ? originalSegments(p) : segments(p);
  const key = montageKey(media, segs, FPS);
  const prefix = whole ? "original" : "montage";
  const file = finish ? join(work, `export-${key}.mp4`) : join(dir, `${prefix}-${key}.mp4`);
  // Réutilisé seulement s'il est lisible (un assemblage interrompu ou concurrent peut laisser un fichier cassé).
  if (!finish && existsSync(file) && (await readable(file))) return { key, file };

  const parts = frameSegments(segs, FPS);
  if (parts.length === 0) throw new Error("Rien à monter : tout est coupé.");
  const n = parts.length;

  // Raccord dans l'air d'un blanc : fondu enchaîné de 100 ms, à puissance constante (qsin). Coupe en pleine
  // parole : pas de chevauchement (il ferait entendre une bribe du son retiré) ; le son gardé s'éteint sur
  // 30 ms avant la coupe et le suivant s'ouvre en 5 ms, sans tic. La nappe d'ambiance comble le creux.
  const inSilence = (t: number) => p.silences.some((s) => t >= s.start - 0.02 && t <= s.end + 0.02);
  const air = parts.map((part, i) => {
    if (i === 0) return false;
    const prev = parts[i - 1]!;
    return inSilence((prev.srcFrom + prev.to - prev.from) / FPS) && inSilence(part.srcFrom / FPS);
  });
  const xf = air.map((a) => (a ? XF_AIR : 0));

  const graph = [
    `[0:v]fps=${FPS},split=${n}${parts.map((_, i) => `[v${i}]`).join("")}`,
    `[0:a]asplit=${n}${parts.map((_, i) => `[a${i}]`).join("")}`,
  ];
  let lead = 0;
  parts.forEach(({ from, to, srcFrom }, i) => {
    graph.push(`[v${i}]trim=start_frame=${srcFrom}:end_frame=${srcFrom + to - from},setpts=PTS-STARTPTS[vs${i}]`);
    // Chaque morceau déborde de la moitié du fondu enchaîné de part et d'autre : durée et synchro restent exactes.
    const start = Math.max(0, srcFrom / FPS - xf[i]! / 2);
    const pre = srcFrom / FPS - start;
    if (i === 0) lead = pre;
    const len = pre + (to - from) / FPS + (xf[i + 1] ?? 0) / 2;
    const fades = [
      i > 0 && !air[i] ? `afade=t=in:d=${FADE_IN}` : "",
      i < n - 1 && !air[i + 1] ? `afade=t=out:st=${Math.max(0, len - FADE_OUT).toFixed(4)}:d=${FADE_OUT}` : "",
    ].filter(Boolean);
    graph.push(`[a${i}]atrim=start=${start.toFixed(4)}:duration=${len.toFixed(4)},asetpts=PTS-STARTPTS${fades.map((f) => `,${f}`).join("")}[as${i}]`);
  });
  graph.push(`${parts.map((_, i) => `[vs${i}]`).join("")}concat=n=${n}:v=1:a=0${finish ? `[vcat];[vcat]${finish.video}` : ""}[vout]`);
  let last = "as0";
  for (let i = 1; i < n; i++) {
    graph.push(air[i] ? `[${last}][as${i}]acrossfade=d=${XF_AIR}:c1=qsin:c2=qsin[x${i}]` : `[${last}][as${i}]concat=n=2:v=0:a=1[x${i}]`);
    last = `x${i}`;
  }
  graph.push(`[${last}]atrim=start=${lead.toFixed(4)},asetpts=PTS-STARTPTS[voice]`);

  // Nappe d'ambiance continue sous la voix : les sauts de fond sonore d'un morceau à l'autre disparaissent.
  const total = parts[n - 1]!.to / FPS;
  const bed = await buildRoomTone(p, media, work, total, `${process.pid}-${Date.now()}`);
  if (bed) {
    graph.push(`[1:a]volume=${BED_LEVEL}[bed]`, `[voice][bed]amix=inputs=2:duration=first:normalize=0[mix]`);
    last = "mix";
  } else last = "voice";
  if (finish) {
    graph.push(`[${last}]${finish.audio}[fin]`);
    last = "fin";
  }
  // Aperçu : gain fixe + limiteur à -1,5 dBTP. Export : la finition change le volume, loudnorm le ramène.
  const level = finish
    ? `loudnorm=I=${p.settings.loudness}:TP=-1.5:LRA=11`
    : `volume=${(await sourceGain(p)).toFixed(2)}dB,alimiter=limit=0.841:level=0`;
  graph.push(`[${last}]${level},aresample=48000[aout]`);
  // Fichiers intermédiaires uniques : un autre processus (app, ligne de commande) peut assembler en même temps.
  const unique = `${process.pid}-${Date.now()}`;
  const graphFile = join(work, `montage-${unique}.txt`);
  writeFileSync(graphFile, graph.join(";\n"));

  // Fichier temporaire unique : l'app et la ligne de commande peuvent assembler le même montage en même temps.
  const tmp = join(work, `montage-${key}.${unique}.tmp.mp4`);
  const encoder =
    process.platform === "darwin"
      ? ["-c:v", "h264_videotoolbox", "-b:v", finish ? "20M" : "16M"]
      : ["-c:v", "libx264", "-preset", "veryfast", "-crf", "16"];
  await run("ffmpeg", [
    "-v", "error", "-y",
    "-i", media,
    ...(bed ? ["-i", bed] : []),
    "-/filter_complex", graphFile,
    "-map", "[vout]", "-map", "[aout]",
    ...encoder, "-pix_fmt", "yuv420p", "-g", String(FPS / 2),
    "-c:a", "aac", "-b:a", "192k",
    "-shortest", "-movflags", "+faststart",
    "-f", "mp4", tmp,
  ]);
  // Remplace atomiquement, puis supprime les anciens montages de ce projet.
  if (!finish) for (const f of readdirSync(dir)) if (new RegExp(`^${prefix}-[0-9a-f]{8}\\.mp4$`).test(f) && f !== `${prefix}-${key}.mp4`) rmSync(join(dir, f), { force: true });
  await run("mv", [tmp, file]);
  for (const f of [graphFile, bed]) if (f) rmSync(f, { force: true });
  if (bed) rmSync(bed.replace(/\.wav$/, ".txt"), { force: true });
  return { key, file };
}

/**
 * Nappe d'ambiance (« room tone ») : le fond sonore pris dans les blancs coupés de la vidéo elle-même
 * (cœur des blancs, sans leurs bords), enchaîné en fondus de 200 ms jusqu'à couvrir toute la durée.
 * Renvoie le fichier, ou null si la vidéo n'a pas assez de blanc exploitable.
 */
async function buildRoomTone(p: Project, media: string, dir: string, duration: number, unique: string): Promise<string | null> {
  const pieces: { start: number; end: number }[] = [];
  let got = 0;
  for (const s of [...p.silences].filter((s) => s.start > 0 && s.end < p.duration).sort((a, b) => b.end - b.start - (a.end - a.start))) {
    const start = s.start + 0.1;
    const end = s.end - 0.1;
    if (end - start < 0.3) break;
    pieces.push({ start, end });
    got += end - start;
    if (got >= 3) break;
  }
  if (got < 0.6) return null;
  const XFB = 0.2;
  const unit = Math.max(0.1, got - XFB * pieces.length);
  const repeats = Math.ceil(duration / unit) + 1;
  const k = pieces.length * repeats;
  const graph = [`[0:a]asplit=${k}${Array.from({ length: k }, (_, i) => `[r${i}]`).join("")}`];
  for (let i = 0; i < k; i++) {
    const piece = pieces[i % pieces.length]!;
    graph.push(`[r${i}]atrim=${piece.start.toFixed(3)}:${piece.end.toFixed(3)},asetpts=PTS-STARTPTS[t${i}]`);
  }
  let last = "t0";
  for (let i = 1; i < k; i++) {
    graph.push(`[${last}][t${i}]acrossfade=d=${XFB}:c1=qsin:c2=qsin[y${i}]`);
    last = `y${i}`;
  }
  graph.push(`[${last}]atrim=0:${(duration + 1).toFixed(2)}[bed]`);
  const graphFile = join(dir, `ambiance-${unique}.txt`);
  const out = join(dir, `ambiance-${unique}.wav`);
  writeFileSync(graphFile, graph.join(";\n"));
  await run("ffmpeg", ["-v", "error", "-y", "-i", media, "-/filter_complex", graphFile, "-map", "[bed]", "-ac", "1", out]);
  return out;
}

/** Vrai si le fichier contient une piste vidéo lisible. */
async function readable(file: string): Promise<boolean> {
  try {
    const { stdout } = await run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=codec_name", "-of", "csv=p=0", file]);
    return stdout.trim().length > 0;
  } catch {
    return false;
  }
}
