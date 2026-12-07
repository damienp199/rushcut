# Claude en colonne à droite, sur toute la hauteur

Avec l'avis (ADR 0028), Claude ouvre la discussion par un retour long et on lui répond : ce n'est plus un ordre ponctuel. La bulle au-dessus du champ masquait le texte et se refermait au moindre clic. Claude a donc sa colonne, à droite, de l'en-tête au bas de la fenêtre (340 px, toujours affichée) : en haut les notes de revue s'il y en a (une note ouverte part déjà avec ce qu'on écrit à Claude, ADR 0025), puis la discussion sous un petit en-tête (Effacer la conversation), et le champ en bas, aligné sur la barre de commandes. La forme d'onde et la barre de commandes s'arrêtent à sa gauche : moins larges, surtout pour une vidéo en paysage, compromis accepté.

## Considered Options

- Bulle repliable dans la barre de commandes (ADR 0023) : cache le texte, la discussion ne reste pas visible.
- Colonne repliable : un bouton de plus pour une colonne qu'on garde ouverte.
- Notes et Claude en deux colonnes, ou en onglets : le texte passe sous sa largeur minimale en paysage ; les onglets cachent l'un ou l'autre.
