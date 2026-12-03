# TypeScript partout, briques lourdes appelées comme programmes

Toute l'app (interface, moteur, composition vidéo) est en TypeScript ; les briques lourdes (`whisper-cli`, `ffmpeg`, `claude`) sont appelées comme programmes externes plutôt que via des bibliothèques Python. Un seul langage typé limite les erreurs quand le client modifie l'outil avec Claude Code, et évite d'embarquer un environnement Python ; seule exception assumée, l'alignement forcé (ADR-0006).
