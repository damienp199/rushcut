# Rushcut

Montage d'une vidéo face caméra : Claude monte, l'utilisateur regarde, corrige et valide.

## Source

**Vidéo brute** :
La vidéo telle que filmée, jamais modifiée ; tous les temps du montage s'y rapportent.
_Avoid_ : rush, original

**Valider** :
Ranger un projet exporté, dossier entier, dans `_final/` : il passe dans les vidéos terminées.

**Finition** :
Étalonnage, look et nettoyage du son, appliqués à l'export aux seuls passages gardés ; l'édition lit la vidéo brute.
_Avoid_ : source améliorée

**Look** :
Rendu couleur appliqué à l'export, réglé une fois pour toutes les vidéos (cinéma par défaut).

**Profil** :
Format de sortie déduit de l'orientation de la vidéo brute : `short` (vertical) ou `long` (horizontal).

## Parole

**Mot** :
Unité du montage : un mot transcrit, avec deux frontières.

**Frontière** :
Début ou fin d'un mot dans la vidéo brute ; tout ce qui est hors des frontières des mots gardés est retiré.
_Avoid_ : bord, trim

**Air** :
Marge ajoutée autour de la voix d'un mot selon la ponctuation, pour que la coupe respire.

**Raccord** :
Ajustement automatique des frontières pour ne pas couper le son d'un mot qui continue.

**Blanc** :
Absence de parole mesurée entre deux mots ; une mesure, jamais une décision de coupe.
_Avoid_ : pause, silence (au sens de mesure)

**Silence** :
Coupe dans la piste entre deux poignées, automatique ou ajoutée à la main ; ne rallonge jamais la vidéo.

**Garder ce blanc** :
Exception qui garde entier le blanc après un mot.
_Avoid_ : hold (hors code)

**Trou** :
Temps entre deux mots qui n'est pas un blanc : parole que la transcription a sautée.

**Mot récupéré** :
Mot retrouvé dans un trou et confirmé par une contre-écoute.

## Montage

**Passage retiré** :
Suite de mots retirés du montage, par Claude ou à la main ; se remet par le même geste.
_Avoid_ : suggestion, coupe acceptée / refusée

**Retirer / Remettre** :
Les deux seuls gestes sur un passage, quelle que soit son origine.

**Passe Claude** :
Montage automatique complet par Claude ; remplace ses décisions précédentes, jamais celles de l'utilisateur.

**Avis** :
Retour de Claude sur la vidéo, comme un monteur : l'idée centrale qu'il comprend et ce qu'il couperait pour la servir ; premier message de la discussion, rien n'est retiré sans demande.
_Avoid_ : suggestion

**Coupe de forme / de fond** :
Coupe de Claude : défaut de parole (forme) ou discours resserré (fond).

**Fin de sous-titre** :
Coupure de sous-titre posée après un mot, selon le sens.

**Mot clé** :
Mot mis en valeur dans les sous-titres.
_Avoid_ : emphase, highlight

**Accroche** :
Texte affiché au début de la vidéo pour retenir le spectateur ; s'écrit en tête du texte.
_Avoid_ : hook (hors code), titre

**Bilan** :
Ce que l'utilisateur a corrigé dans les décisions automatiques, sur les vidéos validées, par version : l'actuelle et la précédente, son repère.

**Version** :
Version du montage (code de la passe Claude et règles) ou des frontières, gardée avec chaque décision ; un changement de fond en ouvre une nouvelle.

**Fusionner** :
Faire un seul mot de deux mots voisins, quand la transcription en a fait deux : on corrige les deux mots en retirant l'espace.

## Interface

**Brique** :
Élément du montage tel que Claude le voit quand on lui écrit : un mot numéroté avec ses marques, ou un blanc.

**Opération** :
Modification typée que Claude propose en réponse et que l'app valide puis applique comme un geste de l'utilisateur.

**Cadrage** :
Forme d'onde de la vidéo brute sous le texte, recadrée sur chaque sélection ; on y zoome et on y glisse les poignées.
_Avoid_ : bande, timeline

**Mini-carte** :
Toute la vidéo brute en une ligne, avec les passages retirés et un cadre sur la portion montrée par le cadrage.
_Avoid_ : minimap, vue d'ensemble

**Poignée** :
Frontière de mot qu'on glisse sur le cadrage.

**Crochet** :
Bout de la sélection dans le texte, qu'on tire pour l'étendre ou la réduire.
_Avoid_ : poignée (réservé aux frontières)

**Original** :
Mode d'écoute où l'aperçu joue la vidéo brute entière et le texte montre les passages retirés barrés ; ne change ni le projet ni l'export.
_Avoid_ : brut (pour ce mode), aperçu complet

**Boucle** :
Lecture répétée des mots sélectionnés, dès qu'il y en a plusieurs ; le bouton Boucle (⌘L) la coupe pour cette sélection.

**Palette** :
Liste des vidéos qui s'ouvre par-dessus l'écran (⌘O, clic sur le titre), groupée par ce qu'elles attendent ; l'accueil quand aucune vidéo n'est ouverte.
_Avoid_ : bibliothèque, liste des vidéos

**Revue** :
Vue d'un export (le `_final.mp4`) d'où l'on valide ou l'on retouche.

**Note** :
Remarque prise en revue à un instant de l'export (bouton Note ou N), retrouvée au montage avec le passage qu'elle vise ; ouverte, Claude la voit quand on lui écrit ; Fait la coche.
_Avoid_ : commentaire, marqueur

**Publication** :
Titre, description et tags préparés par Claude à l'export, choisis et retouchés en revue ; copiés dans `publication.md`.
_Avoid_ : métadonnées, légende

**Instructions** :
Consignes éditoriales données à Claude, un fichier par usage dans `instructions/`.
_Avoid_ : prompt, règles (hors règles de montage)

**À valider** :
Vidéo dont l'export est plus récent que la dernière retouche du montage.

**Barre de commandes** :
La barre unique en bas de l'écran : lecture, texte, son. Claude a sa colonne à droite.
_Avoid_ : toolbar, barre d'outils

**Bilan** :
Relevé de ce que l'utilisateur a corrigé après la passe Claude, pour régler le raccord et la passe.
