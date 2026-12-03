# Un dossier par vidéo, déplaçable tel quel

Tout ce qui concerne une vidéo vit dans un seul dossier à la racine du dossier de travail : la vidéo originale, `<vidéo>_final.mp4` (réécrit à chaque export) et `rushcut/` (`projet.json`, `reference.json`, `verification.json`, `whisper.json`, et `cache/` qui se régénère). On dépose une vidéo dans l'inbox (par défaut `_inbox/` dans le dossier des projets, réglable ailleurs) ; une fois copiée, elle est déplacée (pas copiée) dans un nouveau dossier nommé d'après elle. Un projet = un dossier qui contient `rushcut/` : le sortir de la racine le retire de la liste, l'y remettre l'y fait revenir. Valider un projet exporté range tout son dossier dans `_final/` (section Terminées) ; le reprendre le remet à la racine. Sur disque, `projet.json` ne porte que des chemins relatifs au dossier du projet ; `engine/workspace.ts` les rend absolus au chargement.

## Considered Options

- `brut/`, `projets/`, `edit/` séparés (avant) : un projet éparpillé sur trois dossiers, impossible à déplacer ou archiver d'un geste, et des chemins absolus qui cassaient au moindre déplacement.
- Exports dans un sous-dossier `exports/` : un seul livrable par projet, autant qu'il se voie à la racine.
- Dossier système caché (`.rushcut/`) : plus propre dans le Finder, mais moins facile à inspecter.
