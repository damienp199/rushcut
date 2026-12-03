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

**Coupe de forme / de fond** :
Coupe de Claude : défaut de parole (forme) ou discours resserré (fond).

**Fin de sous-titre** :
Coupure de sous-titre posée après un mot, selon le sens.

**Mot clé** :
Mot mis en valeur dans les sous-titres.
_Avoid_ : emphase, highlight

**Accroche** :
Texte affiché au début de la vidéo pour retenir le spectateur.
_Avoid_ : hook (hors code), titre

## Interface

**Brique** :
Élément du montage tel que Claude le voit dans le chat : un mot numéroté avec ses marques, ou un blanc.

**Opération** :
Modification typée que Claude propose dans le chat et que l'app valide puis applique comme un geste de l'utilisateur.

**Cadrage** :
Forme d'onde de la vidéo brute sous le texte, recadrée sur chaque sélection ; on y zoome et on y glisse les poignées.
_Avoid_ : bande, timeline

**Mini-carte** :
Toute la vidéo brute en une ligne, avec les passages retirés et un cadre sur la portion montrée par le cadrage.
_Avoid_ : minimap, vue d'ensemble

**Poignée** :
Frontière de mot qu'on glisse sur le cadrage.

**Bilan** :
Relevé de ce que l'utilisateur a corrigé après la passe Claude, pour régler le raccord et la passe.
