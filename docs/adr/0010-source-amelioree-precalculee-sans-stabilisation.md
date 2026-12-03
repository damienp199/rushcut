# Source améliorée précalculée, sans stabilisation

_Remplacé par l'ADR 0019 pour le moment de l'amélioration ; le refus de la stabilisation tient toujours._

Étalonnage, look (LUT) et nettoyage du son sont appliqués une fois à la source (`source-<look>-v<N>.mp4`), lue ensuite par l'aperçu et le rendu, plutôt qu'à la volée. La stabilisation (vid.stab) a été testée et rejetée : sur des vidéos d'iPhone déjà stables, elle recadrait et adoucissait l'image pour un gain nul.
