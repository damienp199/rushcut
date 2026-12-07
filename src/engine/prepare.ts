import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { envelope, refineWordBoundaries, silencesFromSpeech } from "../core/cuts";
import { VERSIONS } from "../core/learning";
import { frames, refineEdges } from "../core/raccord";
import { Project, type Silence, type Word } from "../core/project";
import { alignWords } from "./align";
import { recoverGaps } from "./recover";
import { measurePitchJumps } from "./prosody";
import { run } from "./run";
import { audioFile, projectDir, saveProject, workDir } from "./workspace";

export interface PrepareOptions {
  /** Chemin du modèle whisper.cpp (ggml). */
  model: string;
  /** Racine du dépôt (scripts/align.py, models/). */
  repoRoot: string;
  /** Modèle Silero (détection de la parole). */
  vadModel: string;
  language?: string;
  onStep?: (step: string) => void;
}

/** Vidéo brute → projet.json : transcription mot à mot + détection des blancs. */
export async function prepare(source: string, opts: PrepareOptions): Promise<Project> {
  const dir = projectDir(source);
  const work = workDir(source);
  mkdirSync(work, { recursive: true });
  const step = opts.onStep ?? (() => {});

  step("Analyse de la vidéo");
  const { width, height, duration } = await probe(source);

  step("Extraction du son");
  const wav = audioFile(source);
  await run("ffmpeg", ["-v", "error", "-y", "-i", source, "-ac", "1", "-ar", "16000", wav]);

  step("Transcription");
  const words = await transcribe(wav, dir, opts.model, opts.language ?? "fr");

  step("Alignement précis des mots");
  let aligned = false;
  try {
    aligned = await alignWords(words, wav, work, opts.repoRoot);
  } catch (err) {
    console.error("Alignement forcé indisponible, temps de Whisper conservés :", err);
  }

  step("Détection des blancs");
  const silences = await detectSilences(wav, duration, opts.vadModel);
  measurePitchJumps(silences, wav, duration);
  if (!aligned) refineWordBoundaries(words, silences);

  step("Récupération des passages non transcrits");
  let allWords = words;
  try {
    allWords = await recoverGaps(words, silences, wav, work, opts.model);
  } catch (err) {
    console.error("Récupération des trous impossible :", err);
  }

  step("Raccords");
  refineEdges(allWords, frames(readPcm16(wav), 16000));

  const project = Project.parse({
    version: 2,
    source,
    duration,
    width,
    height,
    profile: height > width ? "short" : "long",
    frontieres: VERSIONS.frontieres,
    words: allWords,
    silences,
  });
  saveProject(project);
  step("Prêt");
  return project;
}

async function probe(source: string) {
  const { stdout } = await run("ffprobe", [
    "-v", "error",
    "-select_streams", "v:0",
    "-show_entries", "stream=width,height:stream_side_data=rotation:format=duration",
    "-of", "json",
    source,
  ]);
  const info = JSON.parse(stdout) as {
    streams: { width: number; height: number; side_data_list?: { rotation?: number }[] }[];
    format: { duration: string };
  };
  const s = info.streams[0];
  if (!s) throw new Error("Aucune piste vidéo");
  const rotated = Math.abs(s.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? 0) === 90;
  return {
    width: rotated ? s.height : s.width,
    height: rotated ? s.width : s.height,
    duration: Number(info.format.duration),
  };
}

/**
 * Le temps DTW d'un mot tombe en moyenne 0,16 s après le vrai début de la parole
 * (mesuré sur les reprises après un blanc détecté par Silero) : on le corrige.
 */
const DTW_LATENCY = 0.16;

/**
 * Transcription avec alignement DTW (temps par token, bien plus précis que les temps de segment :
 * sans lui, un mot peut tomber dans un blanc et disparaître des sous-titres).
 * DTW exige -nfa (pas de flash attention).
 */
async function transcribe(wav: string, dir: string, model: string, language: string): Promise<Word[]> {
  const out = join(dir, "whisper");
  await run("whisper-cli", ["-m", model, "-l", language, "-f", wav, "-ojf", "-of", out, "-np", "-nfa", "--dtw", "large.v3.turbo"]);
  const json = JSON.parse(readFileSync(`${out}.json`, "utf8")) as {
    transcription: { tokens: { text: string; t_dtw: number }[] }[];
  };
  // Un mot commence à chaque token précédé d'une espace ; la ponctuation et les suites de mots s'y rattachent.
  const raw: { text: string; start: number }[] = [];
  for (const seg of json.transcription) {
    for (const tok of seg.tokens) {
      if (/^\[_.*\]$/.test(tok.text) || tok.t_dtw < 0) continue;
      const last = raw[raw.length - 1];
      if (tok.text.startsWith(" ") || !last) raw.push({ text: tok.text, start: tok.t_dtw / 100 });
      else last.text += tok.text;
    }
  }
  return raw
    .filter((w) => w.text.trim() !== "")
    .map((w, i, all) => {
      const start = Math.max(0, w.start - DTW_LATENCY);
      const next = all[i + 1]?.start ?? start + 0.5;
      return { text: w.text, start, end: Math.min(next - 0.05, start + 1.2), cut: false, breakAfter: false, emphasis: false, recovered: false, startOffset: 0, endOffset: 0 };
    })
    .map((w) => ({ ...w, end: Math.max(w.end, w.start + 0.08) }));
}

/** Blancs = hors des passages de parole détectés par Silero, bords recalés sur le point le plus calme. */
async function detectSilences(wav: string, duration: number, vadModel: string): Promise<Silence[]> {
  const { stdout } = await run("whisper-vad-speech-segments", ["-vm", vadModel, "-f", wav, "-vsd", "250", "-vp", "0"]);
  // Sortie : « Speech segment N: start = 16.00, end = 227.00 » en centièmes de seconde.
  const speech = [...stdout.matchAll(/start = ([\d.]+), end = ([\d.]+)/g)].map((m) => ({
    start: Number(m[1]) / 100,
    end: Number(m[2]) / 100,
  }));
  const env = envelope(readPcm16(wav), 16000);
  return silencesFromSpeech(speech, env, duration);
}

/** Échantillons d'un WAV PCM 16 bits (cherche le bloc « data »). */
export function readPcm16(wav: string): Int16Array {
  const buf = readFileSync(wav);
  let offset = 12;
  while (offset < buf.length - 8) {
    const id = buf.toString("ascii", offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    if (id === "data") {
      const data = buf.subarray(offset + 8, offset + 8 + size);
      return new Int16Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.length));
    }
    offset += 8 + size + (size % 2);
  }
  throw new Error("WAV sans données audio");
}
