---
status: accepted
---

# Le montage se décrit par les frontières des mots : tout ce qui est hors d'un mot est retiré

Chaque mot a un début et une fin réglables ; tout ce qui est entre deux mots est retiré (son et image) et les deux mots sont recollés avec un fondu court. Une respiration ou une pause à garder s'inclut dans le mot en poussant sa frontière, et la préparation place ces frontières en ajoutant l'air selon la ponctuation. Ce modèle unique remplace les blancs coupés ou gardés, l'air imposé, les rognages (`trimIn`/`trimOut`) et les ajustements de bords (`adjust`) ; les blancs détectés ne restent qu'une mesure (intonation, fondus, ambiance).

## Consequences

- La précision des frontières devient critique : le raccord automatique (`core/raccord.ts`, à la préparation) prolonge, dans le blanc seulement et sur 200 ms au plus, la traîne du mot précédent et l'attaque du suivant (détection énergie + passages à zéro, à la Rabiner-Sambur), cale la coupe sur un passage à zéro et adapte le fondu. Il ne déplace pas une frontière réglée à la main, sauf de quelques ms.
- Les trous sans mot transcrit (respirations, bredouillements, parole non confirmée par l'ADR-0007) sont désormais retirés : 11 à 21 s de plus par reel de Jonathan que l'ancien modèle.
- Exception gardée volontairement : « Garder ce blanc » (`hold`) garde entier le blanc après un mot, et la passe Claude peut le défaire.
- Un blanc est identifié par sa position (« après le mot i ») : à stabiliser si une correction de texte change le nombre de mots.
