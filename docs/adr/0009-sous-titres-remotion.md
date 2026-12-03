# Sous-titres animés avec Remotion, même composant pour l'aperçu et le rendu

Les sous-titres (pop, mot actif, mots-clés) sont une composition React rendue par Remotion, et l'app affiche la même composition dans `@remotion/player`. L'aperçu est ainsi identique au rendu, alors qu'une incrustation ffmpeg (ASS) aurait demandé de reproduire le style à part dans l'interface.
