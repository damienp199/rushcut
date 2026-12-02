import { join } from "node:path";

/** Modèle whisper.cpp utilisé pour la transcription (téléchargé dans models/, voir README). */
export const MODEL_FILE = "ggml-large-v3-turbo-q5_0.bin";

/** Modèle Silero (détection de la parole) au format whisper.cpp. */
export const VAD_MODEL_FILE = "ggml-silero-v5.1.2.bin";

export function modelPath(repoRoot: string): string {
  return process.env.RUSHCUT_MODEL ?? join(repoRoot, "models", MODEL_FILE);
}

export function vadModelPath(repoRoot: string): string {
  return join(repoRoot, "models", VAD_MODEL_FILE);
}
