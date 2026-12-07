# Les notes de revue et la publication vivent à côté du montage, dans revue.json

En revue, on note ce qui cloche (bouton Note ou N, à l'instant de lecture) et on prépare la publication (titre choisi parmi des propositions, description, tags). Les deux vivent dans `rushcut/revue.json`, pas dans `projet.json` : une vidéo n'est « à valider » que si l'export est plus récent que la dernière modification de `projet.json` (ADR 0024) ; y écrire une note ou un tag la ferait repasser « à monter » sans que le montage ait changé. `projet.json` reste la seule source de vérité du montage ; `revue.json`, celle de la revue.

Une note est datée en temps de la vidéo brute, comme le reste : prise sur l'export, elle est convertie par les passages gardés de cet export, rangés dans `revue.json` à l'export : on note encore après avoir retouché le montage (sur un export plus ancien, ou une vidéo terminée, on ne note pas). Le passage qu'elle vise se déduit à l'affichage : les mots gardés des 3 s qui précèdent, puisqu'on note après avoir entendu. Au montage, les notes s'affichent en liste en haut de la colonne Claude (ADR 0029), numérotées dans le texte et sur la mini-carte ; Fait la coche. Ouverte, une note accompagne en arrière-plan ce qu'on écrit à Claude (son texte, son passage sélectionné) : ni bouton ni recopie. Les notes faites disparaissent au prochain export, toutes à la validation.

La publication est générée par Claude à l'export, en même temps que le rendu (le texte est alors définitif), d'après `instructions/publication.md`, puis plus regénérée sans qu'on le demande : un nouvel export garde ce qu'on a choisi et modifié. `publication.md`, à côté du `_final.mp4` (il part avec lui dans `_final/`), en est la copie lisible, réécrite à chaque modification ; on ne l'édite pas.

## Considered Options

- Dans `projet.json` : la règle « à valider » passerait d'une date de fichier à une date de montage écrite dans le projet, à tenir à jour par chaque geste du montage ; plus de code et un risque d'oubli, pour des données qui ne sont pas du montage.
- Générer à la passe Claude : prêt dès la première revue, mais faux dès la première retouche.
- Regénérer à chaque export : on perdrait le titre choisi et ce qu'on a réécrit.
- Notes en temps de l'export : fausses dès que le montage change, alors qu'on retouche justement à cause d'elles.
