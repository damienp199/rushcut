# Ce qu'on dit à Claude vit dans instructions/, un fichier par usage

Les consignes éditoriales données à Claude (passe de montage, chat, publication) sont des fichiers Markdown dans `instructions/`, relus à chaque appel : on les modifie sans toucher au code ni redémarrer l'app. Le code n'assemble que les données (transcription, briques, sélection, historique) et le format de réponse JSON, qu'il lit : un format modifié dans un fichier éditable casserait l'app sans prévenir. Le dossier est dans le dépôt, versionné, modifié comme le reste de l'app (ADR 0001).

## Considered Options

- `~/.config/rushcut/instructions/` : éditable sans le dépôt, mais hors de git et à recopier à chaque installation.
- Format de réponse dans le Markdown : tout au même endroit, mais deux endroits à garder d'accord, dont un qu'aucun test ne vérifie.
