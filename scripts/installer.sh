#!/bin/bash
# Installe ou met à jour Rushcut sur ce Mac (Apple Silicon) : outils, dépendances, modèles, app dans ~/Applications.
# Relançable : ce qui est déjà là n'est pas refait.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"

[ "$(uname -m)" = arm64 ] || { echo "Rushcut demande un Mac Apple Silicon." >&2; exit 1; }
# iCloud peut décharger des fichiers de l'app (« Optimiser le stockage ») : Chrome du rendu ne démarre plus.
case "$ROOT" in
  "$HOME/Library/Mobile Documents"*) ICLOUD=1 ;;
  "$HOME/Documents"* | "$HOME/Desktop"*) [ -d "$HOME/Library/Mobile Documents/com~apple~CloudDocs/Documents" ] && ICLOUD=1 ;;
esac
[ -n "${ICLOUD:-}" ] && echo "⚠ Rushcut est dans un dossier synchronisé par iCloud ($ROOT). Si l'export échoue, déplacer le dossier hors de Documents et du Bureau (par ex. ~/Rushcut), puis relancer ce script." >&2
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
# Electron repris du cache de pnpm : son script d'installation (téléchargement de dist/) peut ne pas avoir tourné.
[ -d node_modules/electron/dist/Electron.app ] && [ -s node_modules/electron/path.txt ] || node node_modules/electron/install.js
[ -d node_modules/electron/dist/Electron.app ] || { echo "Electron n'a pas pu être téléchargé." >&2; exit 1; }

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

echo "→ Navigateur de rendu"
pnpm exec remotion browser ensure
# Un fichier déchargé par iCloud (« dataless ») paraît présent mais Chrome ne peut pas le lire (« icudtl.dat not found »).
if ls -lOR node_modules/.remotion 2>/dev/null | grep -q dataless; then
  echo "Des fichiers du navigateur de rendu sont déchargés par iCloud : déplacer le dossier Rushcut hors de Documents et du Bureau (par ex. ~/Rushcut), supprimer node_modules/.remotion, puis relancer ce script." >&2
  exit 1
fi

echo "→ App"
APP="${RUSHCUT_APP:-$HOME/Applications/Rushcut.app}"
# Construite à côté : l'ancienne app ne part à la Corbeille qu'une fois la nouvelle prête.
FINAL="$APP"
APP="$(dirname "$FINAL")/.Rushcut-nouvelle.app"
mkdir -p "$(dirname "$FINAL")"
[ -e "$APP" ] && mv "$APP" "$HOME/.Trash/Rushcut-inachevee-$(date +%s).app"
# Copie d'Electron renommée (le Dock affiche le nom du bundle), qui charge le projet par Resources/app.
cp -Rc node_modules/electron/dist/Electron.app "$APP"
ln -s "$ROOT" "$APP/Contents/Resources/app"
for k in CFBundleName CFBundleDisplayName; do /usr/libexec/PlistBuddy -c "Set :$k Rushcut" "$APP/Contents/Info.plist"; done
/usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier ch.rushcut.app" "$APP/Contents/Info.plist"
ICONSET="$(mktemp -d)/icon.iconset"
mkdir -p "$ICONSET"
for n in 16 32 128 256 512; do
  sips -z $n $n assets/icon.png --out "$ICONSET/icon_${n}x${n}.png" >/dev/null
  sips -z $((n * 2)) $((n * 2)) assets/icon.png --out "$ICONSET/icon_${n}x${n}@2x.png" >/dev/null
done
iconutil -c icns -o "$APP/Contents/Resources/electron.icns" "$ICONSET"
# Les attributs étendus (Finder, iCloud) font refuser la signature (« resource fork… detritus not allowed »).
xattr -cr "$APP"
codesign --force --deep -s - "$APP"
[ -e "$FINAL" ] && mv "$FINAL" "$HOME/.Trash/Rushcut-$(date +%s).app"
mv "$APP" "$FINAL"

echo "Rushcut est installé : $FINAL"
