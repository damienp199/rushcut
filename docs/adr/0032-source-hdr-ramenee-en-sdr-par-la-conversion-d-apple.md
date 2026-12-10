# Source HDR ramenée en SDR par la conversion d'Apple

Une vidéo iPhone filmée en HDR (HEVC 10 bits, HLG, bt2020) donnait un export noir : le montage gardait les marqueurs HDR et le rendu Remotion lisait une image noire, sans erreur (issue #1). L'assemblage du montage (`engine/montage.ts`) convertit donc toute source HLG ou PQ en SDR bt709 avant le reste, par VideoToolbox (`scale_vt`) : la même image que Photos ou QuickTime en SDR (luminance mesurée 117 contre 118 pour `avconvert`). Le montage sort toujours marqué bt709.

## Considered Options

- Changer seulement les marqueurs (bt709) : l'image n'est plus noire, mais pâle et délavée.
- Tonemap `zscale` + `hable` : rejeté, image trop claire (luminance 139) une fois le look appliqué, et `zscale` manque dans le ffmpeg 9.1 de Homebrew (« No such filter »).
