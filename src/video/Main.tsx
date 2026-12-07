import { measureText } from "@remotion/layout-utils";
import { useMemo } from "react";
import {
  AbsoluteFill,
  continueRender,
  delayRender,
  interpolate,
  OffthreadVideo,
  Sequence,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import type { Project } from "../core/project";
import { captionStyle, FPS } from "../core/style";
import { frameSegments, originalSegments, outputDuration, segments, timedCaptions, type Segment, type TimedCaption } from "../core/timeline";
import montserratLatin from "./fonts/montserrat-latin.woff2";
import montserratLatinExt from "./fonts/montserrat-latin-ext.woff2";

/** Montserrat 900 embarquée (fonts/), pour ne dépendre ni du réseau ni de Google. */
const fontFamily = "Montserrat";
const fontsLoading = delayRender("Montserrat");
Promise.all(
  [
    [montserratLatin, "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD"],
    [montserratLatinExt, "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF"],
  ].map(async ([url, unicodeRange]) => {
    const face = new FontFace(fontFamily, `url(${url}) format("woff2")`, { weight: "900", unicodeRange });
    document.fonts.add(await face.load());
  }),
).finally(() => continueRender(fontsLoading));

export type MainProps = {
  project: Project;
  /** URL http de la vidéo brute (servie en local). */
  src: string;
  /**
   * URL du montage continu (engine/montage.ts) s'il est à jour : lu d'un trait, sans bascule entre
   * lecteurs à chaque coupe. Sinon, repli sur un lecteur par plan (aperçu en attendant l'assemblage).
   */
  montage?: string;
  /** Aperçu seulement : la vidéo brute entière, passages retirés compris, sans sous-titres ni accroche. */
  original?: boolean;
};

export function durationInFrames(p: Project, original = false): number {
  return Math.max(1, Math.round(outputDuration(original ? originalSegments(p) : segments(p)) * FPS));
}

/** La vidéo montée : segments conservés bout à bout, zooms, sous-titres animés, accroche. */
export function Main({ project, src, montage, original }: MainProps) {
  const segs = useMemo(() => segments(project), [project]);
  const caps = useMemo(() => timedCaptions(project, segs), [project, segs]);
  if (original)
    return (
      <AbsoluteFill style={{ backgroundColor: "black" }}>
        <OffthreadVideo src={src} onAutoPlayError={keepSound} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      </AbsoluteFill>
    );

  return (
    <AbsoluteFill style={{ backgroundColor: "black" }}>
      {montage ? (
        <Continuous src={montage} segs={segs} zoomScale={project.settings.zoomScale} />
      ) : (
        frameSegments(segs, FPS).map(({ seg, from, to, srcFrom }) => (
        // Préchargement 2 s avant : le plan suivant est déjà calé quand la coupe arrive (aperçu sans accroc).
        <Sequence key={seg.index} from={from} durationInFrames={to - from} premountFor={FPS * 2}>
          <Shot seg={seg} srcFrom={srcFrom} frames={to - from} src={src} zoomScale={project.settings.zoomScale} />
        </Sequence>
      ))
      )}
      {project.settings.captions && <Captions caps={caps} />}
      {project.hook.trim() && (
        <Sequence durationInFrames={Math.round(project.hookDuration * FPS)}>
          <Hook text={project.hook.trim()} frames={Math.round(project.hookDuration * FPS)} />
        </Sequence>
      )}
    </AbsoluteFill>
  );
}

/** Cadrage d'un plan à l'instant t (temps de sortie) : punch-in éventuel + zoom lent continu sur le cadrage. */
function shotScale(seg: Segment, t: number, zoomScale: number): number {
  const drift = interpolate(t, [seg.runStart, Math.max(seg.runStart + 0.1, seg.runEnd)], [1, captionStyle.drift], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return (seg.zoomed ? zoomScale : 1) * drift;
}

/**
 * Un play() refusé (ex. saut en arrière de la boucle) : Remotion couperait le son de la vidéo pour de bon.
 * Electron n'a pas de restriction d'autoplay : on ignore, la synchro suivante relance la lecture avec le son.
 */
const keepSound = () => {};

/** Montage continu : une seule vidéo, le cadrage change à chaque plan. */
function Continuous({ src, segs, zoomScale }: { src: string; segs: Segment[]; zoomScale: number }) {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const seg = segs.find((s) => t < s.outStart + (s.end - s.start)) ?? segs[segs.length - 1];
  const scale = seg ? shotScale(seg, t, zoomScale) : 1;
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <OffthreadVideo src={src} onAutoPlayError={keepSound} style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${scale})` }} />
    </AbsoluteFill>
  );
}

function Shot(props: { seg: Segment; srcFrom: number; frames: number; src: string; zoomScale: number }) {
  const { seg, srcFrom, frames, src, zoomScale } = props;
  // Dans une Sequence, useVideoConfig() donne la durée de la composition entière : on passe celle du plan.
  const frame = useCurrentFrame();
  const scale = shotScale(seg, seg.outStart + frame / FPS, zoomScale);
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <OffthreadVideo
        src={src}
        onAutoPlayError={keepSound}
        startFrom={srcFrom}
        endAt={srcFrom + frames}
        style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${scale})` }}
      />
    </AbsoluteFill>
  );
}

function Captions({ caps }: { caps: TimedCaption[] }) {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const t = frame / FPS;
  const cap = caps.find((c) => t >= c.start && t < c.end);
  if (!cap) return null;

  // Taille réduite si le mot le plus long ne tient pas dans la largeur.
  const base = width * captionStyle.sizeRatio;
  const available = width * 0.86;
  const longest = Math.max(
    ...cap.words.map(
      (w) =>
        measureText({ text: w.text, fontFamily, fontSize: base, fontWeight: captionStyle.weight, textTransform: "uppercase" }).width *
          (w.emphasis ? captionStyle.emphasisScale : 1) +
        base * 0.24,
    ),
  );
  const size = Math.min(base, (base * available) / longest);
  const capFrame = frame - Math.round(cap.start * FPS);
  const enter = spring({ frame: capFrame, fps: FPS, config: { damping: 14, stiffness: 220, mass: 0.6 } });
  const active = cap.words.reduce((a, w, i) => (t >= w.at ? i : a), 0);

  return (
    <AbsoluteFill
      style={{
        justifyContent: "flex-end",
        alignItems: "center",
        paddingBottom: height * captionStyle.bottomRatio,
        paddingLeft: width * 0.07,
        paddingRight: width * 0.07,
      }}
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "center",
          alignItems: "center",
          gap: `${size * 0.12}px ${size * 0.22}px`,
          fontFamily,
          fontWeight: captionStyle.weight,
          fontSize: size,
          lineHeight: 1.1,
          textTransform: "uppercase",
          transform: `translateY(${(1 - enter) * size * 0.5}px) scale(${0.8 + 0.2 * enter})`,
          opacity: Math.min(1, enter * 1.5),
        }}
      >
        {cap.words.map((w, i) => (
          <Word key={w.wordIndex} text={w.text} emphasis={w.emphasis} isActive={i === active} sinceFrames={frame - Math.round(w.at * FPS)} size={size} />
        ))}
      </div>
    </AbsoluteFill>
  );
}

function Word(props: { text: string; emphasis: boolean; isActive: boolean; sinceFrames: number; size: number }) {
  const { text, emphasis, isActive, sinceFrames, size } = props;
  // Pop à l'apparition du mot : léger dépassement puis retour.
  const pop = sinceFrames >= 0 ? spring({ frame: sinceFrames, fps: FPS, config: { damping: 9, stiffness: 260, mass: 0.5 } }) : 0;
  const popScale = sinceFrames >= 0 ? 1 + 0.18 * (1 - pop) * (pop > 0.05 ? 1 : 0) : 1;
  const base = emphasis ? captionStyle.emphasisScale : 1;
  const stroke = size * captionStyle.strokeRatio * 10;

  return (
    <span
      style={{
        display: "inline-block",
        position: "relative",
        padding: `${size * 0.02}px ${size * 0.12}px`,
        borderRadius: size * 0.16,
        backgroundColor: isActive ? captionStyle.activeBg : "transparent",
        color: isActive ? captionStyle.activeColor : emphasis ? captionStyle.emphasisColor : captionStyle.color,
        transform: `scale(${base * (isActive ? popScale : 1)}) rotate(${isActive ? -2 : 0}deg)`,
        WebkitTextStroke: isActive ? undefined : `${stroke}px black`,
        paintOrder: "stroke fill",
        textShadow: isActive ? undefined : `0 ${size * 0.06}px ${size * 0.12}px rgba(0,0,0,0.55)`,
      }}
    >
      {text}
    </span>
  );
}

function Hook({ text, frames }: { text: string; frames: number }) {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const durationInFrames = frames;
  const enter = spring({ frame, fps: FPS, config: { damping: 13, stiffness: 180 } });
  const exit = interpolate(frame, [durationInFrames - 8, durationInFrames], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const size = width * captionStyle.sizeRatio * 0.72;
  return (
    <AbsoluteFill style={{ alignItems: "center", paddingTop: height * 0.11, paddingLeft: width * 0.08, paddingRight: width * 0.08 }}>
      <div
        style={{
          fontFamily,
          fontWeight: 900,
          fontSize: size,
          lineHeight: 1.15,
          textAlign: "center",
          textTransform: "uppercase",
          color: "#111",
          backgroundColor: "white",
          padding: `${size * 0.3}px ${size * 0.5}px`,
          borderRadius: size * 0.3,
          boxShadow: `0 ${size * 0.15}px ${size * 0.5}px rgba(0,0,0,0.35)`,
          transform: `translateY(${(1 - enter) * -height * 0.15}px) rotate(${(1 - enter) * -4}deg)`,
          opacity: exit,
        }}
      >
        {text}
      </div>
    </AbsoluteFill>
  );
}
