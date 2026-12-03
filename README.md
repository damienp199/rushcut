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

1. Dépose une vidéo dans l'inbox (`~/Desktop/montage/_inbox/` par défaut ; dossiers et look se règlent dans l'app (roue) ou avec `pnpm rushcut reglages`). Elle part dans son propre dossier de projet et se prépare toute seule (environ 1 min pour 3 min de vidéo) ; app fermée : `pnpm rushcut import`.
2. Ouvre-la dans l'app. Corrige dans la transcription, ou demande à Claude dans le chat (« coupe le passage sur… », « accroche plus courte »).
3. **Exporter** → `<vidéo>_final.mp4` arrive dans le dossier du projet, vérifié automatiquement ; l'export continue si tu changes de vidéo ou fermes l'app.

Tout se pilote aussi sans l'app : `pnpm rushcut status`, `import`, `export <projet>`, `bilan` (skill `.claude/skills/rushcut`).

## Faire évoluer l'outil

Ouvre Claude Code dans ce dossier et décris ce que tu veux changer. `AGENTS.md` et `GLOSSARY.md` lui expliquent le fonctionnement.

Remotion (rendu vidéo) : licence gratuite pour un indépendant ou une équipe de 3 personnes maximum.
