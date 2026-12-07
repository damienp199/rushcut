---
name: calibrer
description: Règle la passe Claude (instructions/montage.md) ou les frontières automatiques d'après ce que l'utilisateur a corrigé dans Rushcut. À utiliser quand l'utilisateur veut calibrer, régler ou améliorer le montage automatique à partir de ses corrections, ou lire le bilan pour en tirer des changements.
---

1. `pnpm -s rushcut bilan --exemples` : vidéos validées de la version actuelle, comparées à la précédente. Moins de 5 vidéos sur la version actuelle : le dire et s'arrêter.
2. Version actuelle nettement moins bonne que la précédente (plus de coupes remises, plus de secondes retirées en plus) : proposer de revenir au `montage.md` précédent (`git log -p instructions/montage.md`) plutôt que d'ajouter une règle.
3. Sinon, chercher dans les exemples les motifs vus dans au moins 2 vidéos. Un cas isolé ne devient pas une règle.
4. Proposer le diff de `instructions/montage.md`, chaque changement avec les exemples qui le justifient. Le fichier ne grossit pas : préciser ou remplacer une règle plutôt qu'en ajouter, retirer celles que les corrections contredisent. Seul l'éditorial y va (ADR 0026).
5. Frontières : une médiane nette et répétée dans une famille de son se corrige dans le code (`core/raccord.ts`, `core/bounds.ts`), puis incrémenter `VERSIONS.frontieres` (`core/learning.ts`).
6. N'appliquer qu'après accord, puis `pnpm test`, `pnpm typecheck` et commit. Changer `montage.md` ouvre une nouvelle version du montage : le bilan repart de zéro.
