# Le cadrage est une vue zoomable de toute la vidéo brute, recadrée à chaque sélection

Le cadrage montre n'importe quelle portion de la vidéo brute : on y zoome (⌘+ / ⌘−, pincement), on y défile, et la mini-carte encadre la portion affichée. Chaque nouvelle sélection le recadre sur la zone éditée avec de la marge (⇧Z : à nouveau). Pendant la lecture la vue suit la tête de lecture, mais tout zoom ou défilement à la main décroche ce suivi jusqu'au prochain recadrage ou « Écouter » : sinon une boucle plus large que la vue zoomée l'arrache sans cesse. La forme d'onde est à l'échelle de toute la vidéo, pour ne pas changer de hauteur à chaque zoom ; ⌥ + molette règle l'amplitude.

## Considered Options

- Bouton de suivi (Logic, Pro Tools) : un réglage de plus à surveiller, contraire à l'interface sans légende.
- Ne pas suivre pendant une boucle seulement : ne règle pas le zoom pendant une lecture normale.
- Garder le zoom d'une sélection à l'autre : chaque clic dans le texte tomberait hors champ.
