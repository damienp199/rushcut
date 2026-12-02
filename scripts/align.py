"""Alignement forcé (MMS, ONNX) : recale chaque mot de projet.json sur le son, à ~20 ms près.

Usage : uv run --with ctc-forced-aligner==1.0.2 --with unidecode python scripts/align.py <audio.wav> <mots.json> <modèle.onnx> <sortie.json>
mots.json : liste de textes. Sortie : liste [{start, end, text, score}] dans le même ordre.
Le modèle (~1,2 Go) est téléchargé au premier lancement.
"""
import json
import sys

import onnxruntime
from ctc_forced_aligner import (
    MODEL_URL,
    Tokenizer,
    ensure_onnx_model,
    generate_emissions,
    get_alignments,
    get_spans,
    load_audio,
    postprocess_results,
    preprocess_text,
)

audio, words_json, model, out = sys.argv[1:5]
ensure_onnx_model(model, MODEL_URL)
session = onnxruntime.InferenceSession(model, providers=["CPUExecutionProvider"])
words = json.load(open(words_json, encoding="utf-8"))
emissions, stride = generate_emissions(session, load_audio(audio), batch_size=4)
tokens, text = preprocess_text(" ".join(words), romanize=True, language="fra")
segments, scores, blank = get_alignments(emissions, tokens, Tokenizer())
stamps = postprocess_results(text, get_spans(tokens, segments, blank), stride, scores)
json.dump(stamps, open(out, "w", encoding="utf-8"), ensure_ascii=False)
