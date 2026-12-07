# Une seule barre de commandes en bas ; Claude répond en bulle

_Remplacé par l'ADR 0029 pour Claude (colonne à droite) ; la barre de commandes unique tient toujours._

Toutes les actions vivent dans une barre en bas de l'écran, en groupes : lecture (▶, temps, durée retirée, vitesse, original), texte (retirer / remettre, mot clé, fin de sous-titre, corriger), son (frontières automatiques), Claude. Icônes seules, libellé et raccourci en infobulle. Claude n'a plus de colonne : un champ dans la barre, et sa dernière réponse en bulle au-dessus (clic : l'historique). L'accroche s'écrit en titre du texte, la colonne de gauche ne garde que l'aperçu ; Exporter, l'action qui termine le montage, est en haut à droite de l'en-tête. Le texte et la forme d'onde prennent toute la largeur.

## Considered Options

- Outils de texte au-dessus du texte, près de la sélection (proximité) : deux barres d'outils et une ligne de lecture en plus ; les raccourcis (⌫, ⌘B, ↵) compensent la distance.
- Barre flottante au-dessus de la sélection (Notion, Medium) : écartée pour l'instant, à reprendre si la distance gêne à l'usage.
- Chat complet en colonne : ~320 px pour des ordres ponctuels, rarement une conversation.
