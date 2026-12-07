# Les corrections sont rangées par version du système qui a décidé

Le bilan mesure ce que l'utilisateur corrige dans les décisions automatiques, pour les régler. Une correction ne dit quelque chose que du système qui a pris la décision : après un changement de fond, celles d'avant décrivent des défauts qui n'existent peut-être plus, et les mélanger fausse le réglage. Chaque décision garde donc la version de son système, et le bilan ne compare que des vidéos d'une même version ; la version précédente sert de repère (la nouvelle doit faire mieux), les plus anciennes sont ignorées.

Deux systèmes, versionnés à part pour qu'une mise à jour de l'un garde les repères de l'autre (`VERSIONS`, `core/learning.ts`) :

- **Montage** (passe Claude) : numéro du code, plus l'empreinte d'`instructions/montage.md`, qui change seule quand on modifie les règles. Écrite dans `reference.json`, la photo de la passe.
- **Frontières** (alignement, raccord, air) : numéro du code, écrit dans `projet.json` à la préparation.

Le numéro du code s'incrémente à la main, pour un changement de ce que le système produit, pas pour un refactor. Seules les vidéos validées comptent : avant, les corrections ne sont pas finies. La photo d'avant les versions est ignorée. Le montage se compare à la photo mot à mot par le temps (corriger ou fusionner change le nombre de mots, pas leur place), donc les coupes du chat comptent comme des corrections de la passe.

Le calibrage se fait hors de l'app, avec Claude Code (skill `calibrer`) : il lit le bilan, propose un diff de `montage.md` ou du code des frontières, l'utilisateur l'accepte ou non. Rien ne se règle tout seul.

## Considered Options

- Empreinte du code : changerait à chaque refactor et effacerait les repères pour rien.
- Un seul numéro pour tout : un réglage du raccord effacerait les repères du montage.
- Tout l'historique dans le bilan : les défauts corrigés continueraient de peser.
- Calibrage automatique dans l'app (lancé à la validation, proposition à accepter dans la palette) : tâche de fond et interface en plus, pour une opération rare dont le risque est une dérive lente des règles ; refusé.
