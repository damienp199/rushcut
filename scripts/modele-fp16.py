# Convertit le modèle d'alignement MMS en fp16 (ADR 0006). Lancé par scripts/installer.sh :
# uv run --no-project --with ... python -I scripts/modele-fp16.py <fp32.onnx> <fp16.onnx>
import sys

import onnx
from onnxruntime.transformers.float16 import convert_float_to_float16

model = onnx.load(sys.argv[1])
onnx.save(convert_float_to_float16(model, keep_io_types=True), sys.argv[2])
