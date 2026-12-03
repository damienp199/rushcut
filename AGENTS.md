# Rushcut

App Electron de montage vidéo simple : vidéo brute → coupes, sous-titres animés, accroche → MP4. Claude monte, l'app sert à regarder, corriger et valider.

## Flux

1. `engine/prepare.ts` : audio 16 kHz → transcription whisper.cpp (DTW) → alignement forcé des mots (`engine/align.ts` + `scripts/align.py`, modèle MMS ONNX, via `uv`) → raccord automatique (`core/raccord.ts` : bords de mots prolongés sur le son qui continue, MMS les coupe trop tôt) → blancs mesurés par Silero (`whisper-vad-speech-segments`, `core/cuts.ts` : intonation, fondus, ambiance ; ils ne décident pas des coupes) → `projet.json`. En parallèle de la passe Claude : `engine/enhance.ts` (balance des blancs auto, look LUT, son RNNoise/EQ/compression) → `projets/<id>/source-<look>-v<N>.mp4`.
2. `engine/autoedit.ts` : passe Claude (`claude -p`), réglée par `settings.density` (fidèle / équilibré / serré) et `settings.targetDuration` : coupes de forme et de fond avec type et raison (`cutType`, `cutReason`, logique dans `core/editing.ts`), sous-titres par le sens (`breakAfter`), mots-clés (`emphasis`), pauses à garder (`hold`), accroche. Une nouvelle passe remplace les décisions de Claude, jamais les coupes manuelles.
3. App (`renderer/`, thème Paradigm dans `styles.css`) : un seul écran. Gauche = toute la vidéo (aperçu, `VideoSettings` : accroche, look ; `ExportBox` : Exporter). Centre : `TextToolbar.tsx` au-dessus du texte (on sélectionne puis on applique : retirer / remettre (même geste quelle que soit l'origine, IA ou manuelle n'est qu'une couleur) / garder ce blanc, mot clé ⌘B, fin de sous-titre Entrée, corriger ✎ ou double-clic, filtres), `Document.tsx` (transcription, sélection au glissé, « | » cliquables, mots clés en couleur, chaque passage retiré = marqueur `core/cutlist.ts`), puis `Cadrage.tsx` = l'audio de la sélection (écoute, boucle ⌘L, vitesse L, forme d'onde : chaque mot est un bloc entre deux frontières réglables). Droite : `ClaudePanel.tsx`, le chat : Claude voit le montage en briques et la sélection (`core/operations.ts` : `bricks`) et répond par des opérations validées et appliquées par l'app (`applyOps`), annulables avec ⌘Z. `Panels.tsx` : réglages vidéo, export, minimap. Aperçu = composition Remotion (`video/Main.tsx`) dans `@remotion/player`. Toute modification réécrit `projet.json` ; une modification externe (passe Claude, autre outil) est rechargée en direct.
4. `engine/render.ts` : rendu Remotion CLI → normalisation du son ffmpeg → `engine/verify.ts` retranscrit la sortie et signale les mots attendus absents.

## Règles

- `projet.json` (schéma : `core/project.ts`, version 2 ; la v1 est migrée à la lecture) est la seule source de vérité du montage. Les temps `start`/`end` sont en secondes **source** ; `core/timeline.ts` calcule segments et temps de sortie.
- Montage = frontières des mots (ADR-0011, `core/bounds.ts`) : tout ce qui est hors des frontières des mots gardés est retiré. Frontières automatiques = voix alignée + air selon la ponctuation ; réglages manuels = `startOffset` / `endOffset` (ms) ; `hold` garde entier le blanc après un mot. Une poignée va jusqu'à la suivante ; deux mots qui se touchent partagent leur frontière (`moveFrontier`). Un silence = une coupe entre deux poignées, automatique ou ajouté à la main (`cutSilence` / `closeSilence`) : jamais de durée ajoutée.
- `core/` reste pur (pas de Node, pas d'Electron) : il est importé par l'interface, la composition Remotion et le moteur. Tests Vitest à côté (`*.test.ts`).
- Le style des sous-titres vit dans `core/style.ts` + `video/Main.tsx` ; l'aperçu et le rendu utilisent le même composant : ne jamais dupliquer le style ailleurs.
- La vidéo est servie à Remotion par `engine/media-server.ts` (http local, limité au dossier de travail).
- Profils : `short` (vertical 1080×1920) et `long` (1920×1080), déduits de l'orientation de la source.

## Interface

- Aucune légende ni texte explicatif dans l'interface : elle se comprend d'elle-même. Au plus une infobulle (`title`) au survol. Libellés courts, une action principale par contexte.

## Commandes

- `pnpm start` : construire et lancer l'app.
- `pnpm dev:ui` : l'interface seule dans un navigateur (http://localhost:5199), avec `renderer/devApi.ts` qui simule l'app à partir de `dev-public/` (hors git : `dev-fixture.json` = un projet.json, `montage.mp4` = une vidéo).
- `pnpm test`, `pnpm typecheck` : à lancer après chaque modification.
- `pnpm tsx src/cli.ts bilan` : ce que l'utilisateur corrige (frontières réglées, coupes de Claude remises, coupes manuelles, sous-titres changés depuis la passe Claude, `reference.json`) ; sert à régler le raccord et la passe Claude.
- `pnpm prepare-video <vidéo>`, `pnpm render-video <vidéo>`, `pnpm tsx src/cli.ts auto <vidéo>` : pipeline sans interface.

## Pièges

- Temps des mots : ceux de Whisper (même DTW, qui exige `-nfa`) sont à ±0,1 s, insuffisant pour couper un mot. L'alignement forcé est indispensable ; ne pas le remplacer par un recalage sur les creux d'énergie (dans la parole continue, le creux tombe souvent dans un mot).
- MMS coupe la fin des mots ~85 ms trop tôt et les commence ~50 ms trop tard (mesure du 03.12.2026) : l'air des frontières automatiques compense en partie ; MFA a été testé et écarté (ADR-0006).
- Whisper « nettoie » : il saute faux départs, répétitions et bredouillements. `engine/recover.ts` retranscrit chaque trou (temps entre deux mots qui n'est pas un blanc) et insère `recovered: true`, mais seulement les mots confirmés par une contre-écoute en contexte (trou + 2 mots de chaque côté). Sinon : débord du mot voisin (l'alignement l'avait placé trop serré → doublon), respiration ou texte inventé (« Sous-titrage Société Radio-Canada ») ; rien n'est ajouté, car couper ça en pleine phrase donne une coupe brutale.
- pnpm 11 : les dépendances à script d'installation doivent être listées dans `pnpm-workspace.yaml` (`allowBuilds`). Le binaire `esbuild` en shim pnpm ne s'exécute pas : passer par `scripts/build-main.mjs`.
- Une app lancée depuis le Dock n'a pas le PATH du terminal : `engine/run.ts` ajoute Homebrew et `~/.local/bin`.
- Politique de sécurité de la page (`renderer/index.html`) : Remotion a besoin de `data:` en `media-src`.

## Agent skills

### Issue tracker

Issues en markdown local sous `.scratch/<feature>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Les cinq libellés par défaut (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context : `GLOSSARY.md` + `docs/adr/` à la racine. See `docs/agents/domain.md`.
