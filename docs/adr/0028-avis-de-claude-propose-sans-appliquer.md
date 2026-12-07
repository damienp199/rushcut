# L'avis de Claude : l'idée centrale et des coupes proposées, appliquées sur décision

La passe Claude reste prudente sur le fond (digressions, exemples gardés). Dans le même appel, elle rend un avis : l'idée centrale de la vidéo et trois passages au plus qui s'en écartent (`instructions/avis.md`). Il est rangé dans `rushcut/revue.json` (pas un geste de montage : `projet.json` n'est pas touché), en secondes de la vidéo brute pour survivre aux corrections de texte, et affiché d'office dans la bulle de Claude à l'ouverture : chaque proposition sélectionne et fait écouter son passage ; « Appliquer » retire le passage sélectionné s'il en est un, sinon tous, comme un geste (⌘Z). Une proposition dont tous les mots sont retirés disparaît ; remise, elle revient. Pas d'état « suggéré » dans le texte (ADR 0013). Dans le chat, Claude relit l'avis en cours et peut en rendre un nouveau, notamment quand l'utilisateur corrige l'idée centrale.

## Considered Options

- Avis calculé à l'ouverture : quelques secondes d'attente à chaque fois.
- Avis en texte libre dans le chat : appliquer demanderait un nouvel appel à Claude, plus lent et non déterministe.
- Couper le fond d'office dans la passe : une coupe de trop fait chercher ce qui a disparu ; l'utilisateur garde la décision.
