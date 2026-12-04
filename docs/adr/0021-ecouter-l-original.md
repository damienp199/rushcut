# Écouter l'original : l'aperçu joue la source entière, l'export reste le montage

Un interrupteur affiche les passages retirés (mots barrés, sans pastille) et fait jouer à l'aperçu la vidéo brute entière, sans sous-titres, accroche ni zoom, pour entendre ce qui a été coupé sans le remettre. C'est un mode d'écoute, pas un état du projet : `projet.json` n'en garde rien et l'export produit toujours le montage. La tête de lecture reste au même instant de la source à la bascule.

## Considered Options

- Afficher les passages retirés sans les jouer : il fallait les remettre pour les entendre, puis les retirer de nouveau.
- Jouer seulement le passage retiré cliqué : ne permet pas de réécouter un enchaînement entier tel qu'il a été dit.
