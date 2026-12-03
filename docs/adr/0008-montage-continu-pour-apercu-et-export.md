# Un seul fichier de montage continu pour l'aperçu et l'export

L'aperçu lisait la vidéo brute en sautant les coupes, avec une hésitation à chaque saut. On assemble désormais un montage continu (ffmpeg, ~10 s, régénéré quand les coupes changent), lu d'un trait par l'aperçu et réutilisé par l'export, pour que ce qu'on entend en validant soit exactement ce qui sort. Sa clé (`montageKey`) inclut une version et les fondus : la changer force la régénération.
