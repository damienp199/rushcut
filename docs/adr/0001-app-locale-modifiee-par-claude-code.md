# App locale lancée depuis son dossier, que le client fait évoluer avec Claude Code

Rushcut doit servir à Damien et à un client non développeur, qui le fera évoluer en demandant des changements à Claude Code dans le dossier du projet. On a donc retenu une app Electron lancée depuis son code (`pnpm start`), sans compilation native ni installeur à reconstruire à chaque changement, plutôt qu'un SaaS (Submagic, Descript : abonnement, envoi des vidéos) ou une app native SwiftUI (aperçu plus fluide, mais Xcode et signature hors de portée du client).

## Considered Options

- DaVinci Resolve comme écran de validation : rejeté, c'est un outil de monteur (timeline, pistes), alors que le besoin est « regarder, dire 2-3 corrections, valider ».

## Consequences

- À revoir : l'app doit pouvoir être livrée au client autonome, avec ses dépendances (whisper.cpp, ffmpeg, modèles, Python de l'alignement) embarquées ou téléchargées au premier lancement.
