# Un journal par projet, pour diagnostiquer chez le client

Les pannes arrivent sur des Mac qu'on n'a pas sous la main (autre puce, autre Node, Claude Code en Intel ou déconnecté) : l'erreur affichée (2 000 derniers caractères de stderr) ne suffit pas, et la tâche n'en laisse aucune trace. Chaque tâche (ADR 0018) écrit donc dans `rushcut/journal.log` du projet : la fiche de la machine (macOS, puce, mémoire, Node, Claude Code et son architecture, Remotion, Chrome, disque, commit de Rushcut), chaque étape, chaque programme lancé (commande, durée, code, fin de la sortie) et les échecs rattrapés (passe Claude, publication). Le rendu Remotion tourne en `--log=verbose`, son détail image par image retiré. `rushcut diagnostic [<projet>]` rend la fiche et la dernière tâche, à joindre telle quelle à une issue : c'est le Claude Code du client qui crée les issues. Chaque demande à Claude a un délai maximum (10 min) : passé ce délai, une erreur claire remplace une attente sans fin (issue #2). `diagnostic` ajoute ce qui départage une tâche plantée ou figée : une image rendue par Chrome avec et sans GPU (composition `Diagnostic`), les rapports de plantage macOS des programmes du pipeline, les mises en veille, et si le dossier des projets est synchronisé par iCloud.

Une barre « bloquée » avait deux causes dans l'app elle-même : une tâche morte n'écrit plus `tache.json`, donc l'app ne voyait rien (elle revérifie maintenant toutes les 5 s tant qu'une tâche tourne, et affiche « Interrompu ») ; et le Mac s'endormait pendant les longues tâches (chacune lance `caffeinate -is` ; un écran rabattu sur batterie endort quand même le Mac, ce que le journal signale par un trou dans son battement de 30 s).

## Considered Options

- Journal global de l'app : mélange les projets, et une vidéo déplacée (ADR 0017) perdrait son histoire.
- Bouton « Copier le diagnostic » dans l'app : inutile, le client signale par Claude Code, qui lance la commande.
- Envoi automatique (télémétrie) : refusé, rien ne quitte la machine sans le client.

## Consequences

- Le journal est réduit à son dernier million de caractères à l'ouverture d'une tâche quand il dépasse 2 Mo ; chaque sortie de programme est limitée à ses 100 000 derniers caractères.
- Le chat (process Electron, hors tâche) n'écrit pas au journal ; il a le même délai maximum.
