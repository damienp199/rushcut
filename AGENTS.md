# Rushcut

App Electron de montage vidéo simple : vidéo brute → coupes, sous-titres animés, accroche → MP4. Claude monte, l'app sert à regarder, corriger et valider.

## Flux

1. `engine/prepare.ts` : audio 16 kHz → transcription whisper.cpp avec alignement DTW (temps par mot) → blancs détectés par Silero (`whisper-vad-speech-segments`), bords recalés sur le point le plus calme (`core/cuts.ts`) → `projet.json`.
2. `engine/autoedit.ts` : passe Claude (`claude -p`) : coupures de sous-titres par le sens (`breakAfter`), mots-clés (`emphasis`), prises ratées (`cut`), pauses à garder, accroche.
3. App : aperçu = composition Remotion (`video/Main.tsx`) dans `@remotion/player`. Toute modification réécrit `projet.json` ; une modification externe (chat Claude, `main/claude.ts`) est rechargée en direct.
4. `engine/render.ts` : rendu Remotion CLI → normalisation du son ffmpeg → `engine/verify.ts` retranscrit la sortie et signale les mots attendus absents.

## Règles

- `projet.json` (schéma : `core/project.ts`) est la seule source de vérité du montage. Les temps `start`/`end` sont en secondes **source** ; `core/timeline.ts` calcule segments et temps de sortie.
- `core/` reste pur (pas de Node, pas d'Electron) : il est importé par l'interface, la composition Remotion et le moteur. Tests Vitest à côté (`*.test.ts`).
- Le style des sous-titres vit dans `core/style.ts` + `video/Main.tsx` ; l'aperçu et le rendu utilisent le même composant : ne jamais dupliquer le style ailleurs.
- La vidéo est servie à Remotion par `engine/media-server.ts` (http local, limité au dossier de travail).
- Profils : `short` (vertical 1080×1920) et `long` (1920×1080), déduits de l'orientation de la source.

## Commandes

- `pnpm start` : construire et lancer l'app.
- `pnpm test`, `pnpm typecheck` : à lancer après chaque modification.
- `pnpm prepare-video <vidéo>`, `pnpm render-video <vidéo>`, `pnpm tsx src/cli.ts auto <vidéo>` : pipeline sans interface.

## Pièges

- whisper.cpp : le DTW exige `-nfa` ; sans DTW, les temps de mots dérivent et des mots tombent dans les blancs.
- pnpm 11 : les dépendances à script d'installation doivent être listées dans `pnpm-workspace.yaml` (`allowBuilds`). Le binaire `esbuild` en shim pnpm ne s'exécute pas : passer par `scripts/build-main.mjs`.
- Une app lancée depuis le Dock n'a pas le PATH du terminal : `engine/run.ts` ajoute Homebrew et `~/.local/bin`.
- Politique de sécurité de la page (`renderer/index.html`) : Remotion a besoin de `data:` en `media-src`.
