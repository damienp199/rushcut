# Rushcut

App Electron de montage d'une vidéo face caméra : Claude monte, l'utilisateur regarde, corrige et valide, l'app exporte un MP4. Vocabulaire : `GLOSSARY.md`. Avant de modifier une zone, lire les ADR qui la touchent (`docs/adr/`).

## Architecture

- `src/core/` : logique pure du montage, importée par l'interface, la composition vidéo et le moteur. Pas de Node ni d'Electron. Tests Vitest à côté (`*.test.ts`).
- `src/engine/` : pipeline. `prepare.ts` (transcription, alignement, raccord, blancs) → `autoedit.ts` (passe Claude) → `render.ts` (rendu Remotion).
- `instructions/` : tout ce qu'on dit à Claude, un fichier par usage (`montage.md` : la passe Claude ; `avis.md` : l'idée centrale et les coupes proposées, passe et chat ; `chat.md` : le chat), relu à chaque appel par `engine/instructions.ts`. Seul le contenu éditorial y vit ; le format de réponse reste dans le code qui le lit.
- `src/main/` : process Electron. `src/renderer/` : l'interface, un seul écran. `src/video/Main.tsx` : la composition Remotion, partagée par l'aperçu et le rendu.

## Règles

- L'app n'est qu'un client : toute action hors édition manuelle passe par `engine/pipeline.ts` et existe en ligne de commande ; l'état des tâches vit sur disque (`rushcut/tache.json`, ADR 0018).
- `projet.json` (schéma `core/project.ts`) est la seule source de vérité ; les temps `start`/`end` sont en secondes de la vidéo brute, `core/timeline.ts` en déduit les temps de sortie.
- Le style des sous-titres vit uniquement dans `core/style.ts` + `video/Main.tsx`.
- Interface sans légende ni texte explicatif : libellés courts, une action principale par contexte, au plus une infobulle (`title`).
- Changement de fond de ce que produit la passe Claude ou des frontières automatiques (pas un refactor) : incrémenter sa version dans `VERSIONS` (`core/learning.ts`, ADR 0027).
- Après chaque modification : `pnpm test` et `pnpm typecheck`.

## Outils

- `pnpm dev:ui` : l'interface seule dans un navigateur (http://localhost:5199), simulée par `renderer/devApi.ts` à partir de `dev-public/` (hors git : `dev-fixture.json` = un projet.json, `montage.mp4` = une vidéo).
- `pnpm -s rushcut <commande>` (`src/cli.ts`, skill `.claude/skills/rushcut`) : tout le pipeline sans l'app (import, prepare, auto, export, valider, cancel, status, bilan, diagnostic, reglages). `bilan [--exemples]` : ce que l'utilisateur a corrigé, par version ; sert à régler le raccord et la passe Claude.

## Pièges

- Le client installe et met à jour par `scripts/installer.sh` (ADR 0030) : tout nouvel outil, modèle ou étape de build y va.
- Dossier de l'app synchronisé par iCloud avec « Optimiser le stockage » : iCloud décharge des fichiers de `node_modules/.remotion`, Chrome s'arrête au démarrage (« icudtl.dat not found in bundle ») et l'export échoue à 30 %. `installer.sh` télécharge Chrome et refuse les fichiers déchargés ; `diagnostic` les compte. Remède : déplacer le dossier hors de Documents et du Bureau.
- pnpm 11 : une dépendance à script d'installation doit figurer dans `allowBuilds` (`pnpm-workspace.yaml`). Le shim pnpm d'`esbuild` ne s'exécute pas : passer par `scripts/build-main.mjs`.
- Un bug chez un client : lire la sortie de `rushcut diagnostic` jointe à l'issue (journal de la tâche, ADR 0031). Un programme lancé passe par `engine/run.ts`, qui le note au journal ; toute demande à Claude par `askClaudeCode` (délai maximum).
- Lancée depuis le Dock, l'app n'a pas le PATH du terminal : `engine/run.ts` ajoute Homebrew et `~/.local/bin`.
- La vidéo est servie à Remotion par `engine/media-server.ts` (http local, limité au dossier de travail) ; la CSP de `renderer/index.html` doit garder `data:` en `media-src`.

## Agent skills

- Issues : markdown local sous `.scratch/<feature>/` (`docs/agents/issue-tracker.md`, libellés `docs/agents/triage-labels.md`).
- Docs du domaine : `docs/agents/domain.md`.
