# Le chat Claude agit par opérations validées, pas en modifiant projet.json

Claude voit le montage en « briques » (mots numérotés avec leurs marques, blancs, sélection de l'utilisateur) et répond par des opérations typées (`core/operations.ts` : retirer, remettre, mot clé, fin de sous-titre, garder un blanc, frontière, corriger, accroche) que l'app valide et applique comme un geste de l'utilisateur, annulable avec ⌘Z. On l'a préféré à l'édition directe du fichier par Claude Code, qui produisait des modifications invérifiables, non annulables et ignorait la sélection.
