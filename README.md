# Rushcut

Montage vidéo automatique pour vidéos face caméra : tu déposes la vidéo brute, Claude fait le montage (blancs, prises ratées, sous-titres animés, accroche), tu regardes, tu corriges si besoin, tu valides.

## Installation (une fois)

Prérequis : Mac Apple Silicon, [Claude Code](https://claude.com/claude-code). Copier-coller dans Claude Code :

```text
Installe Rushcut sur ce Mac. Demande-moi d'abord dans quel dossier l'enregistrer, crée-y un dossier Rushcut et clone-y https://github.com/damienp199/rushcut. Lance ensuite scripts/installer.sh et corrige ce qui échoue. S'il demande Homebrew, donne-moi la commande à lancer dans le Terminal et attends. À la fin, ouvre ~/Applications/Rushcut.app.
```

Le script installe ffmpeg, whisper.cpp, Node et pnpm (Homebrew), les dépendances, les modèles (~1,3 Go à télécharger, dont le modèle d'alignement converti en fp16) et crée le lanceur `~/Applications/Rushcut.app`.

Mise à jour, dans Claude Code :

```text
Mets à jour Rushcut : dans son dossier (celui qu'ouvre ~/Applications/Rushcut.app), fais git pull puis relance scripts/installer.sh et corrige ce qui échoue.
```

## Utilisation

Ouvrir Rushcut depuis `~/Applications` (ou `pnpm start` dans le dossier).

1. Dépose une vidéo dans l'inbox (`~/Desktop/montage/_inbox/` par défaut ; dossiers et look se règlent dans l'app (roue) ou avec `pnpm rushcut reglages`). Elle part dans son propre dossier de projet et se prépare toute seule (environ 1 min pour 3 min de vidéo) ; app fermée : `pnpm rushcut import`.
2. Ouvre-la dans l'app. Corrige dans la transcription, ou demande à Claude dans le chat (« coupe le passage sur… », « accroche plus courte »).
3. **Exporter** → `<vidéo>_final.mp4` arrive dans le dossier du projet, vérifié automatiquement ; l'export continue si tu changes de vidéo ou fermes l'app.

Tout se pilote aussi sans l'app : `pnpm rushcut status`, `import`, `export <projet>`, `bilan` (skill `.claude/skills/rushcut`).

## Faire évoluer l'outil

Ouvre Claude Code dans ce dossier et décris ce que tu veux changer. `AGENTS.md` et `GLOSSARY.md` lui expliquent le fonctionnement.

Remotion (rendu vidéo) : licence gratuite pour un indépendant ou une équipe de 3 personnes maximum.
