# L'avis de Claude : un retour de monteur qui ouvre la discussion, sans rien couper

La passe Claude reste prudente sur le fond (digressions, exemples gardés). Dans le même appel, elle rend un avis (`instructions/avis.md`) : un message, comme un monteur qui vient de regarder la vidéo (« Si je comprends bien, ton idée centrale, c'est… Si c'est bien ça, voici ce que je couperais : … »), et derrière lui l'idée centrale et les passages proposés, en secondes de la vidéo brute. Il est rangé dans `rushcut/revue.json` (pas un geste de montage : `projet.json` n'est pas touché) et ouvre la discussion avec Claude à l'ouverture de la vidéo : du texte simple, paragraphes et tirets. L'utilisateur corrige l'idée centrale, fait ses coupes lui-même ou demande à Claude de les appliquer ; Claude relit l'avis en cours (ses passages, avec les numéros de mots du moment) et peut en rendre un nouveau.

## Considered Options

- Avis calculé à l'ouverture : quelques secondes d'attente à chaque fois.
- Propositions en liste cliquable avec un bouton Appliquer : essayé, illisible à l'ouverture (une idée centrale sans contexte, des citations tronquées) ; un retour rédigé se comprend sans mode d'emploi.
- Couper le fond d'office dans la passe : une coupe de trop fait chercher ce qui a disparu ; l'utilisateur garde la décision.
