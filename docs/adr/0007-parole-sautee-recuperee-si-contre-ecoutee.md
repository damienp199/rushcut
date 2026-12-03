# Parole sautée par Whisper : récupérée seulement si confirmée par une contre-écoute

Whisper « nettoie » le texte (faux départs, répétitions, bredouillements), ce qui laisse dans les trous des sons qu'on ne peut pas retirer. `engine/recover.ts` retranscrit chaque trou, mais n'ajoute un mot que s'il est confirmé par une seconde transcription en contexte (trou + 2 mots de chaque côté) ; sinon rien n'est ajouté, car Whisper invente du texte dans les respirations et les débords des mots voisins, et retirer un mot inventé produit une coupe brutale.
