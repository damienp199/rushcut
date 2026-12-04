import { loadFont } from "@remotion/google-fonts/Montserrat";
import { measureText } from "@remotion/layout-utils";
import { useMemo } from "react";
import {
  AbsoluteFill,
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

const { fontFamily } = loadFont("normal", { weights: ["900"], subsets: ["latin", "latin-ext"] });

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
