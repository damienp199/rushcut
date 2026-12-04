# Pas de vérification par retranscription après l'export

L'export retranscrivait le `_final.mp4` (Whisper) et signalait les mots attendus non entendus (« Mots introuvables »). On l'a retiré : l'aperçu joue les mêmes coupes que l'export (ADR 0008), donc un mot mangé s'entend déjà en validant, et l'alerte arrivait trop tard, après l'export. En pratique, elle ne remontait que du bruit de Whisper (noms propres, mots courts, fillers), au prix de deux passes Whisper par export.
