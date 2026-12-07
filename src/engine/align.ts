import { createWriteStream, existsSync, readFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { InferenceSession, Tensor } from "onnxruntime-node";
import { letters, wordTimes } from "./ctc";

/** Modèle MMS d'alignement (ONNX, ~1,2 Go), téléchargé à la première préparation. */
const MODEL_URL = "https://huggingface.co/deskpai/ctc_forced_aligner/resolve/main/04ac86b67129634da93aea76e0147ef3.onnx";
const RATE = 16000;
/** Le son passe dans le modèle par fenêtres de 30 s, avec 2 s de contexte de chaque côté (50 trames/s). */
const WINDOW = 30 * RATE;
const CONTEXT = 2 * RATE;
const CONTEXT_FRAMES = 100;
const BATCH = 4;

/**
 * Alignement forcé (modèle MMS, engine/ctc.ts) : remplace les temps approximatifs de Whisper (±0,1 s)
 * par des temps précis, indispensables pour couper un mot sans en laisser la moitié.
 * Les mots sont modifiés en place ; un mot vide garde ses temps.
 */
export async function alignWords(
  words: { text: string; start: number; end: number }[],
  wav: string,
  repoRoot: string,
): Promise<boolean> {
  const model = join(repoRoot, "models", "mms-align.onnx");
  await ensureModel(model);
  const chars = words.map((w) => w.text.trim().split(/\s+/).flatMap(letters));
  // Comme ctc-forced-aligner : un mot sans lettre (≈, ponctuation) reste dans la suite, calé sur ce qui le précède.
  const index = words.flatMap((w, i) => (w.text.trim() ? [i] : []));
  if (!chars.some((c) => c.length > 0)) return false;
  const { data, frames, classes, stride } = await emissions(model, readWav(wav));
  const times = wordTimes(index.map((i) => chars[i]!), data, frames, classes, stride);
  times.forEach((t, k) => {
    const w = words[index[k]!]!;
    w.start = t.start;
    w.end = Math.max(t.end, t.start + 0.04);
  });
  return true;
}

async function ensureModel(file: string): Promise<void> {
  if (existsSync(file)) return;
  const res = await fetch(MODEL_URL);
  if (!res.ok || !res.body) throw new Error(`modèle d'alignement : téléchargement impossible (${res.status})`);
  const tmp = `${file}.part`;
  await pipeline(Readable.fromWeb(res.body as import("node:stream/web").ReadableStream), createWriteStream(tmp));
  renameSync(tmp, file);
}

/** Échantillons d'un WAV PCM 16 bits mono 16 kHz (celui que prépare ffmpeg), entre -1 et 1. */
function readWav(file: string): Float32Array {
  const buf = readFileSync(file);
  let fmt: { channels: number; rate: number; bits: number } | undefined;
  for (let p = 12; p + 8 <= buf.length; ) {
    const id = buf.toString("ascii", p, p + 4);
    const size = buf.readUInt32LE(p + 4);
    if (id === "fmt ") fmt = { channels: buf.readUInt16LE(p + 10), rate: buf.readUInt32LE(p + 12), bits: buf.readUInt16LE(p + 22) };
    if (id === "data") {
      if (!fmt || fmt.channels !== 1 || fmt.rate !== RATE || fmt.bits !== 16) throw new Error("alignement : WAV 16 kHz mono 16 bits attendu");
      const n = Math.floor(Math.min(size, buf.length - p - 8) / 2);
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) out[i] = buf.readInt16LE(p + 8 + 2 * i) / 32768;
      return out;
    }
    p += 8 + size + (size % 2);
  }
  throw new Error("alignement : WAV sans données");
}

/** Log-probabilités du modèle, trame par trame (T × C), et durée d'une trame en ms. */
async function emissions(model: string, audio: Float32Array) {
  const windows = Math.ceil(audio.length / WINDOW);
  const extension = windows * WINDOW - audio.length;
  const padded = new Float32Array(windows * WINDOW + 2 * CONTEXT);
  padded.set(audio, CONTEXT);
  const session = await InferenceSession.create(model);
  const parts: Float32Array[] = [];
  let classes = 0;
  try {
    const span = WINDOW + 2 * CONTEXT;
    for (let w = 0; w < windows; w += BATCH) {
      const n = Math.min(BATCH, windows - w);
      const input = padded.slice(w * WINDOW, w * WINDOW + (n - 1) * WINDOW + span);
      const batch = new Float32Array(n * span);
      for (let b = 0; b < n; b++) batch.set(input.subarray(b * WINDOW, b * WINDOW + span), b * span);
      const { logits } = await session.run({ input_values: new Tensor("float32", batch, [n, span]) });
      const [, F, C] = logits!.dims as number[];
      classes = C!;
      const all = logits!.data as Float32Array;
      for (let b = 0; b < n; b++) parts.push(all.subarray((b * F! + CONTEXT_FRAMES) * C!, (b * F! + F! - CONTEXT_FRAMES + 1) * C!));
    }
  } finally {
    await session.release();
  }
  let frames = parts.reduce((s, p) => s + p.length, 0) / classes - Math.trunc((extension / RATE) * 50);
  const data = new Float32Array(frames * classes);
  let at = 0;
  for (const p of parts) {
    data.set(p.subarray(0, Math.min(p.length, data.length - at)), at);
    at += p.length;
    if (at >= data.length) break;
  }
  // Log-softmax par trame.
  for (let t = 0; t < frames; t++) {
    const row = data.subarray(t * classes, (t + 1) * classes);
    let max = -Infinity;
    for (const v of row) max = Math.max(max, v);
    let sum = 0;
    for (const v of row) sum += Math.exp(v - max);
    const log = max + Math.log(sum);
    for (let c = 0; c < classes; c++) row[c] = row[c]! - log;
  }
  frames = Math.max(frames, 0);
  return { data, frames, classes, stride: Math.ceil((audio.length * 1000) / frames / RATE) };
}
