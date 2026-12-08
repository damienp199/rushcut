# Installation par un prompt Claude Code, depuis le dépôt public

Le client reçoit un prompt (README) à coller dans Claude Code : il choisit un dossier, Claude y clone le dépôt public `damienp199/rushcut` et lance `scripts/installer.sh` (Homebrew, dépendances, modèles, lanceur `~/Applications/Rushcut.app` signé ad hoc). Tout est construit sur sa machine : pas de quarantaine, donc rien à autoriser, et la mise à jour est un `git pull` suivi du même script. Prolonge l'ADR-0001.

## Considered Options

- `.dmg` empaqueté : rejeté. Sans compte Apple (refusé), pas de notarisation (déblocage manuel à chaque version) ni de mise à jour automatique (elle exige une app signée), et ffmpeg, whisper.cpp et les modèles seraient à embarquer.
- Lanceur AppleScript (`osacompile`) qui ouvre Electron : rejeté, le Dock affiche « Electron ». Le lanceur est une copie d'`Electron.app` renommée, qui charge le dépôt par le lien `Resources/app` ; une mise à jour d'Electron exige de relancer le script.
- Héberger le modèle d'alignement fp16 (Hugging Face) : inutile, l'installation télécharge le fp32 public et le convertit sur place (`scripts/modele-fp16.py`).

## Consequences

- Le client doit avoir Claude Code et un Mac Apple Silicon ; Homebrew demande son mot de passe, qu'il saisit lui-même dans le Terminal.
- S'il modifie l'outil lui-même, le `git pull` d'une mise à jour peut entrer en conflit : non résolu.
