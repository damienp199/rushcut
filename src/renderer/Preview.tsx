import { Player, type PlayerRef } from "@remotion/player";
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import type { Project } from "../core/project";
import { FPS, outputSize } from "../core/style";
import { fromOutput, toOutput, type Segment } from "../core/timeline";
import { durationInFrames, Main } from "../video/Main";

export interface PreviewHandle {
  /** Aller à un instant de la vidéo source. */
  seek(t: number): void;
  toggle(): void;
  /** Joue la vidéo montée entre deux instants de sortie (s), puis s'arrête : « Écouter ». */
  playRange(from: number, to: number): void;
  /** Rejoue en continu un intervalle de sortie (s) ; null arrête la boucle. */
  loop(range: { from: number; to: number } | null): void;
  playing(): boolean;
}

interface Props {
  project: Project;
  segs: Segment[];
  /** URL http de la vidéo brute. */
  src: string;
  /** URL du montage continu à jour, sinon undefined (repli : un lecteur par plan). */
  montage?: string;
  /** Temps source courant. */
  onTime(t: number): void;
  /** Vitesse de lecture (1 ou 2). */
  rate: number;
  /** La vidéo brute entière au lieu du montage ; `segs` doit alors être `originalSegments`. */
  original: boolean;
  /** Lecture lancée ou arrêtée. */
  onPlaying(playing: boolean): void;
}

/**
 * Aperçu = la composition Remotion elle-même : identique au rendu final (hors mode « original »).
 * Rien sur l'image (plein écran au survol) : la lecture se commande sous le texte, au-dessus de la forme d'onde.
 */
export const Preview = forwardRef<PreviewHandle, Props>(function Preview({ project, segs, src, montage, onTime, rate, original, onPlaying }, ref) {
  const player = useRef<PlayerRef>(null);
  const segsRef = useRef(segs);
  segsRef.current = segs;
  const [frame, setFrame] = useState(0);
  const stopTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const loopRange = useRef<{ from: number; to: number } | null>(null);
  const sourceTime = useRef(0);

  useImperativeHandle(ref, () => ({
    seek: (t) => player.current?.seekTo(Math.round(toOutput(segsRef.current, t) * FPS)),
    toggle: () => player.current?.toggle(),
    playRange: (from, to) => {
      const p = player.current;
      if (!p) return;
      loopRange.current = null;
      clearTimeout(stopTimer.current);
      p.seekTo(Math.max(0, Math.round(from * FPS)));
      p.play();
      stopTimer.current = setTimeout(() => p.pause(), (Math.max(0, to - from) * 1000) / (rate || 1));
    },
    loop: (range) => {
      const p = player.current;
      if (!p) return;
      clearTimeout(stopTimer.current);
      const was = loopRange.current;
      loopRange.current = range;
      // Couper la boucle ne coupe pas la lecture.
      if (!range) return;
      // Un réglage pendant la boucle ne la relance pas : il s'entend au tour suivant.
      if (was && p.isPlaying()) return;
      // Activer la boucle ne lance pas la lecture : hors de l'intervalle, on se place à son début.
      const f = p.getCurrentFrame();
      if (f < Math.round(range.from * FPS) || f >= Math.round(range.to * FPS)) p.seekTo(Math.max(0, Math.round(range.from * FPS)));
    },
    playing: () => player.current?.isPlaying() ?? false,
  }));

  useEffect(() => {
    const p = player.current;
    if (!p) return;
    const onFrame = (e: { detail: { frame: number } }) => {
      setFrame(e.detail.frame);
      // Boucle : arrivé au bout de l'intervalle, on revient au début.
      const l = loopRange.current;
      if (l && e.detail.frame >= Math.round(l.to * FPS)) p.seekTo(Math.max(0, Math.round(l.from * FPS)));
      sourceTime.current = fromOutput(segsRef.current, e.detail.frame / FPS);
      onTime(sourceTime.current);
    };
    p.addEventListener("frameupdate", onFrame);
    p.addEventListener("seeked", onFrame);
    const onPlay = () => onPlaying(true);
    const onPause = () => onPlaying(false);
    p.addEventListener("play", onPlay);
    p.addEventListener("pause", onPause);
    p.addEventListener("ended", onPause);
    return () => {
      p.removeEventListener("frameupdate", onFrame);
      p.removeEventListener("seeked", onFrame);
      p.removeEventListener("play", onPlay);
      p.removeEventListener("pause", onPause);
      p.removeEventListener("ended", onPause);
    };
  }, [onTime, onPlaying]);

  // Bascule montage ↔ original : on reste au même instant de la source.
  const shownOriginal = useRef(original);
  useEffect(() => {
    if (shownOriginal.current === original) return;
    shownOriginal.current = original;
    player.current?.seekTo(Math.round(toOutput(segsRef.current, sourceTime.current) * FPS));
  }, [original]);

  const { width, height } = outputSize(project);
  const inputProps = useMemo(() => ({ project, src, montage, original }), [project, src, montage, original]);
  const total = durationInFrames(project, original);

  return (
    <div className="group relative w-full overflow-hidden rounded-[10px] bg-video" style={{ aspectRatio: `${width} / ${height}` }}>
      <Player
        ref={player}
        component={Main}
        inputProps={inputProps}
        durationInFrames={total}
        fps={FPS}
        compositionWidth={width}
        compositionHeight={height}
        style={{ width: "100%", height: "100%" }}
        clickToPlay
        spaceKeyToPlayOrPause={false}
        playbackRate={rate}
        initialFrame={Math.min(frame, total - 1)}
        acknowledgeRemotionLicense
      />
      <button
        className="absolute right-2 bottom-2 flex h-7 w-7 items-center justify-center rounded-md bg-black/45 text-white opacity-0 transition-opacity group-hover:opacity-100"
        aria-label="Plein écran"
        title="Plein écran"
        onClick={() => player.current?.requestFullscreen()}
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
        </svg>
      </button>
    </div>
  );
});
