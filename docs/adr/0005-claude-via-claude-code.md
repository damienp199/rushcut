# Claude piloté par la CLI Claude Code, pas par l'API

Les passes de montage et le chat appellent `claude -p` plutôt que l'API Anthropic. Pas de clé API à gérer ni de coût à l'usage à facturer : l'app s'appuie sur le Claude Code que l'utilisateur a déjà, celui-là même avec lequel il fait évoluer l'outil (ADR-0001).
