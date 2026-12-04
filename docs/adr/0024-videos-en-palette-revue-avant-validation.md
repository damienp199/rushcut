# Les vidéos dans une palette (⌘O), pas dans une liste à côté ; on valide après avoir revu l'export

Plus de bande de vidéos à gauche : la vidéo ouverte prend toute la fenêtre, les autres sont dans une palette (⌘O, clic sur le titre ou sur l'activité de l'en-tête), avec recherche, « À valider » d'abord. Sans vidéo ouverte, la palette reste affichée : c'est l'accueil. Le titre d'une vidéo est son accroche. Un clic ouvre la vue de son état ; une vidéo à valider s'ouvre sur son `_final.mp4` (revue), d'où l'on valide ou l'on retouche. Elle n'est « à valider » que si l'export est plus récent que la dernière retouche du montage (`core/videostate.ts`).

## Considered Options

- Page « bibliothèque » dédiée : une vue de plus à maintenir pour une dizaine de vidéos en cours, que la palette montre d'un coup d'œil.
- Fenêtre séparée : de la gestion de fenêtres pour rien.
- Actions (Valider, Revoir) dans la liste : on validait sans avoir regardé l'export.
