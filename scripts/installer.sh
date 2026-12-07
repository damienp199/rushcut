#!/bin/bash
# Installe ou met à jour Rushcut sur ce Mac (Apple Silicon) : outils, dépendances, modèles, app dans ~/Applications.
# Relançable : ce qui est déjà là n'est pas refait.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"

[ "$(uname -m)" = arm64 ] || { echo "Rushcut demande un Mac Apple Silicon." >&2; exit 1; }
if ! command -v brew >/dev/null; then
  for b in /opt/homebrew/bin/brew /usr/local/bin/brew; do [ -x "$b" ] && eval "$("$b" shellenv)"; done
fi
command -v brew >/dev/null || {
  echo 'Homebrew manquant : lancer dans le Terminal (mot de passe demandé), puis relancer ce script :' >&2
  echo '/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"' >&2
  exit 1
}
command -v claude >/dev/null || [ -x "$HOME/.local/bin/claude" ] || { echo "Claude Code (claude) manquant." >&2; exit 1; }

echo "→ Outils"
brew install node pnpm ffmpeg whisper-cpp uv

echo "→ Dépendances"
pnpm install --frozen-lockfile

echo "→ Modèles"
mkdir -p models
get() { [ -s "models/$1" ] || { curl -fL --progress-bar -o "models/$1.part" "$2" && mv "models/$1.part" "models/$1"; }; }
get ggml-large-v3-turbo-q5_0.bin https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin
get ggml-silero-v5.1.2.bin https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin
get voix.rnnn https://raw.githubusercontent.com/GregorR/rnnoise-models/master/somnolent-hogwash-2018-09-01/sh.rnnn
if [ ! -s models/mms-align-fp16.onnx ]; then
  get mms-align.onnx https://huggingface.co/deskpai/ctc_forced_aligner/resolve/main/04ac86b67129634da93aea76e0147ef3.onnx
  uv run -q --no-project --with onnx==1.23.2 --with onnxruntime==1.32.0 --with sympy --with packaging \
    python -I scripts/modele-fp16.py models/mms-align.onnx models/mms-align-fp16.onnx.part
  mv models/mms-align-fp16.onnx.part models/mms-align-fp16.onnx
  mv models/mms-align.onnx "$HOME/.Trash/mms-align-$(date +%s).onnx"
fi

echo "→ Compilation"
pnpm build

echo "→ App"
APP="${RUSHCUT_APP:-$HOME/Applications/Rushcut.app}"
[ -e "$APP" ] && mv "$APP" "$HOME/.Trash/Rushcut-$(date +%s).app"
mkdir -p "$HOME/Applications"
osacompile -o "$APP" -e "do shell script \"cd \" & quoted form of \"$ROOT\" & \" && PATH=/opt/homebrew/bin:\$PATH ./node_modules/.bin/electron . >/dev/null 2>&1 &\""
ICONSET="$(mktemp -d)/icon.iconset"
mkdir -p "$ICONSET"
for n in 16 32 128 256 512; do
  sips -z $n $n assets/icon.png --out "$ICONSET/icon_${n}x${n}.png" >/dev/null
  sips -z $((n * 2)) $((n * 2)) assets/icon.png --out "$ICONSET/icon_${n}x${n}@2x.png" >/dev/null
done
iconutil -c icns -o "$APP/Contents/Resources/applet.icns" "$ICONSET"
# L'icône d'osacompile (Assets.car) passe sinon avant applet.icns.
[ -e "$APP/Contents/Resources/Assets.car" ] && mv "$APP/Contents/Resources/Assets.car" "$(dirname "$ICONSET")/"
/usr/libexec/PlistBuddy -c "Delete :CFBundleIconName" "$APP/Contents/Info.plist" 2>/dev/null || true
codesign --force -s - "$APP"

echo "Rushcut est installé : $APP"
