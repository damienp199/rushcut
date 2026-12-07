---
status: accepted
---

# Alignement forcé des mots (MMS, CTC)

Les temps de mots de Whisper, même avec DTW, sont à ±0,1 s, insuffisant pour retirer un mot ; on réaligne donc le texte sur l'audio avec l'algorithme de `ctc-forced-aligner` (modèle MMS ONNX, 1,2 Go), porté en TypeScript (`engine/ctc.ts`, `onnxruntime-node`) le 07.12.2026 pour se passer de Python : temps identiques à la version Python sur 3 rushs (1 370 mots). Le recalage des bords sur les creux d'énergie a été essayé et rejeté : dans la parole continue, le creux tombe souvent à l'intérieur d'un mot.

## Consequences

- Le modèle tourne en fp16 (632 Mo, converti à l'installation par `scripts/installer.sh`) : coupes identiques au fp32 sur 575 coupes de 13 projets (07.12.2026), alignement ~30 % plus lent. L'int8 (317 Mo) a été rejeté : écart > 50 ms sur ~5 % des coupes, moins bonnes à l'écoute à l'aveugle (5 contre 2).

- Comme l'original, un mot sans lettre (« ≈ ») reste dans la suite et prend le temps de ce qui le précède.
- MMS coupe la fin des mots ~85 ms trop tôt et les commence ~50 ms trop tard (médianes, 3 rushs, référence énergie) : c'est ce que le raccord automatique de l'ADR-0011 doit compenser.

## Considered Options

- Montreal Forced Aligner (testé le 03.12.2026) : bornes justes en médiane, mais il s'accroche au faux départ quand le texte omet une reprise (« automati- automatiser »), n'est pas déterministe, et pèse 1,3 Go avec ~1 300 binaires à signer. Rejeté comme remplaçant ; un hybride (MMS choisit la prise, MFA affine les bornes à moins de 300 ms) reste possible.
