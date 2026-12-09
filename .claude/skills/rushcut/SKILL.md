---
name: rushcut
description: Pilote le montage Rushcut sans ouvrir l'app — importer les vidéos déposées dans l'inbox, voir l'état des projets, relancer la passe Claude, exporter le _final.mp4, lire le bilan des corrections, diagnostiquer un problème. À utiliser quand l'utilisateur parle de ses vidéos à monter, d'export, d'inbox, d'un bug ou de Rushcut.
---

Commandes, depuis le dépôt Rushcut (`pnpm -C <dépôt> -s rushcut …` ailleurs). `<projet>` = nom du dossier, son chemin ou sa vidéo.

- `status --json` : réglages, vidéos en attente dans l'inbox, et par projet `ready`, `task` (préparation ou export en cours, `erreur` si échec), `final` (fichier, date). Commencer par là.
- `import` : déplace chaque vidéo de l'inbox dans son propre dossier puis la prépare (plusieurs minutes par vidéo ; lancer en arrière-plan).
- `prepare <projet>` : relance une préparation échouée.
- `auto <projet>` : relance la passe Claude (écrase ses décisions, jamais celles de l'utilisateur).
- `export <projet>` : écrit `<vidéo>_final.mp4` dans le dossier du projet, puis le vérifie ; refusé si une tâche tourne déjà sur ce projet. Prépare aussi la publication (`publication.md` à côté), si elle n'existe pas encore.
- `publication <projet>` : regénère titres, description et tags (écrase les choix faits en revue) ; écrit `publication.md`.
- `valider <projet>` : range un projet exporté (tout son dossier) dans `_final/` ; `reprendre <projet>` le remet en cours.
- `cancel <projet>` : annule la tâche en cours ; le `_final` précédent reste intact.
- `bilan [--exemples]` : ce que l'utilisateur a corrigé sur les vidéos validées, version actuelle et précédente ; `--exemples` cite les corrections en contexte.
- `diagnostic [<projet>]` : la machine et la dernière tâche du projet (sans projet : de ceux en échec), tirées de `rushcut/journal.log`. Pour signaler un problème (issue GitHub `damienp199/rushcut`), joindre sa sortie dans un bloc de code.
- `reglages [--dossier <chemin>] [--inbox <chemin>] [--look <look>]` : lit ou règle les dossiers et le look de toutes les vidéos (naturel, cinema, chaud, froid, film, sombre).

N'exporter que sur demande : l'utilisateur relit le montage dans l'app avant. L'app ouverte affiche tout ce que ces commandes font.
