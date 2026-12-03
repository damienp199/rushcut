# Finition de l'image et du son à l'export seulement

L'édition lit la vidéo brute ; l'étalonnage, le look et le nettoyage du son (`engine/enhance.ts`) ne s'appliquent qu'à l'export, dans l'assemblage du montage, aux seuls passages gardés. Avant (ADR 0010), toute la vidéo était améliorée à la préparation pour que l'aperçu montre le résultat final : 26 min de vidéo occupaient le processeur plusieurs minutes, coupes comprises, à chaque look, et même pour une vidéo exportée sans être ouverte, ce qui contredit le pipeline sans app (ADR 0018). L'aperçu ne montre donc ni le look ni le son nettoyé ; le look devient un réglage de l'app, le même pour toutes les vidéos (`~/.config/rushcut/config.json`).

## Considered Options

- Améliorer à l'ouverture dans l'app, en arrière-plan : garde un aperçu fidèle, mais refait le travail pour toute la vidéo.
