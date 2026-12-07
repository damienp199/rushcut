# Le pipeline se pilote sans l'app ; l'état des tâches vit sur disque

À terme, le montage doit se faire sans ouvrir l'app : tout ce qui n'est pas l'édition manuelle (import, préparation, passe Claude, export, état, bilan) est une commande (`pnpm rushcut`, `engine/pipeline.ts`), que l'app lance elle-même en processus détachés et qu'un skill Claude lance de la même façon. Une tâche longue écrit son état dans `rushcut/tache.json` du projet (progression, étape, pid, erreur) : il sert de verrou, survit à la fermeture de l'app, et l'app le surveille pour afficher les barres. Le fichier disparaît à la fin ; en cas d'échec il garde l'erreur (sauf la publication, ADR 0025 : son échec ne met pas la vidéo en échec, la revue propose de la regénérer) ; un pid disparu signifie « interrompu ». Annuler (`cancel`) envoie SIGTERM au pid : la tâche arrête ses programmes (lancés chacun dans son groupe de processus, pour emporter les sous-processus de Remotion), efface `tache.json`, et l'export n'écrase le `_final` qu'à la toute fin. L'inbox est surveillée seulement quand l'app est ouverte ; sinon on lance `import` (skill).

## Considered Options

- Tâches dans le processus Electron : état perdu en changeant de vidéo ou en fermant l'app, invisible pour Claude.
- Agent launchd sur l'inbox : refusé, l'import sans app passe par la commande.
