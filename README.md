# Rushcut

Montage vidéo automatique pour vidéos face caméra : tu déposes la vidéo brute, Claude fait le montage (blancs, prises ratées, sous-titres animés, accroche), tu regardes, tu corriges si besoin, tu valides.

## Installation (une fois)

Prérequis : Node 22+, pnpm, ffmpeg, whisper.cpp (`whisper-cli`), Claude Code (`claude`).

```bash
brew install node pnpm ffmpeg whisper-cpp
```

```bash
pnpm install
```

```bash
mkdir -p models && curl -L -o models/ggml-large-v3-turbo-q5_0.bin https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin && curl -L -o models/ggml-silero-v5.1.2.bin https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin
```

## Utilisation

```bash
pnpm start
```

1. Dépose une vidéo dans `~/Desktop/montage/brut/` (ou le dossier de `RUSHCUT_DIR`).
2. Dans l'app : choisis-la → **Préparer le montage** (environ 1 min pour 3 min de vidéo).
3. Regarde l'aperçu. Corrige au clic dans la transcription, ou demande à Claude en bas (« coupe le passage sur… », « accroche plus courte »).
4. **Valider et exporter** → le MP4 arrive dans `montage/edit/`, vérifié automatiquement.

Raccourcis de la transcription : clic = aller au mot · Maj+clic = sélectionner · Suppr = couper/remettre · double-clic = corriger · ⌥+clic = fin de sous-titre · clic sur ⏸ = garder/couper un blanc · ⌘Z = annuler.

## Faire évoluer l'outil

Ouvre Claude Code dans ce dossier et décris ce que tu veux changer. `AGENTS.md` lui explique le fonctionnement.

Remotion (rendu vidéo) : licence gratuite pour un indépendant ou une équipe de 3 personnes maximum.
