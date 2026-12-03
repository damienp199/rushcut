# Rushcut

Montage vidéo automatique pour vidéos face caméra : tu déposes la vidéo brute, Claude fait le montage (blancs, prises ratées, sous-titres animés, accroche), tu regardes, tu corriges si besoin, tu valides.

## Installation (une fois)

Prérequis : Node 22+, pnpm, ffmpeg, whisper.cpp (`whisper-cli`), uv (alignement des mots), Claude Code (`claude`). Mac Apple Silicon recommandé.

```bash
brew install node pnpm ffmpeg whisper-cpp uv
```

```bash
pnpm install
```

```bash
mkdir -p models && curl -L -o models/ggml-large-v3-turbo-q5_0.bin https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin && curl -L -o models/ggml-silero-v5.1.2.bin https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin && curl -L -o models/voix.rnnn https://raw.githubusercontent.com/GregorR/rnnoise-models/master/somnolent-hogwash-2018-09-01/sh.rnnn
```

Le modèle d'alignement des mots (`models/mms-align.onnx`, 1,2 Go) se télécharge tout seul à la première préparation.

## Utilisation

```bash
pnpm start
```

1. Dépose une vidéo dans `~/Desktop/montage/brut/` (ou le dossier de `RUSHCUT_DIR`).
2. Dans l'app : choisis-la → **Préparer le montage** (environ 1 min pour 3 min de vidéo).
3. Regarde l'aperçu. Corrige dans la transcription, ou demande à Claude dans le chat (« coupe le passage sur… », « accroche plus courte »).
4. **Exporter** → le MP4 arrive dans `montage/edit/`, vérifié automatiquement.

## Faire évoluer l'outil

Ouvre Claude Code dans ce dossier et décris ce que tu veux changer. `AGENTS.md` et `GLOSSARY.md` lui expliquent le fonctionnement.

Remotion (rendu vidéo) : licence gratuite pour un indépendant ou une équipe de 3 personnes maximum.
