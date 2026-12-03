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
  /** Joue la vidéo montée entre deux instants de sortie (s), puis s'arrête : « Écouter le raccord ». */
  playRange(from: number, to: number): void;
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
}

/** Aperçu = la composition Remotion elle-même : identique au rendu final. */
export const Preview = forwardRef<PreviewHandle, Props>(function Preview({ project, segs, src, montage, onTime }, ref) {
  const player = useRef<PlayerRef>(null);
  const segsRef = useRef(segs);
  segsRef.current = segs;
  const [frame, setFrame] = useState(0);
  const stopTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useImperativeHandle(ref, () => ({
    seek: (t) => player.current?.seekTo(Math.round(toOutput(segsRef.current, t) * FPS)),
    toggle: () => player.current?.toggle(),
    playRange: (from, to) => {
      const p = player.current;
      if (!p) return;
      clearTimeout(stopTimer.current);
      p.seekTo(Math.max(0, Math.round(from * FPS)));
      p.play();
      stopTimer.current = setTimeout(() => p.pause(), Math.max(0, to - from) * 1000);
    },
  }));

  useEffect(() => {
    const p = player.current;
    if (!p) return;
    const onFrame = (e: { detail: { frame: number } }) => {
      setFrame(e.detail.frame);
      onTime(fromOutput(segsRef.current, e.detail.frame / FPS));
    };
    p.addEventListener("frameupdate", onFrame);
    p.addEventListener("seeked", onFrame);
    return () => {
      p.removeEventListener("frameupdate", onFrame);
      p.removeEventListener("seeked", onFrame);
    };
  }, [onTime]);

  const { width, height } = outputSize(project);
  const inputProps = useMemo(() => ({ project, src, montage }), [project, src, montage]);
  const total = durationInFrames(project);

  return (
    <div className="w-full overflow-hidden rounded-lg border border-line bg-video" style={{ aspectRatio: `${width} / ${height}` }}>
      <Player
        ref={player}
        component={Main}
        inputProps={inputProps}
        durationInFrames={total}
        fps={FPS}
        compositionWidth={width}
        compositionHeight={height}
        style={{ width: "100%", height: "100%" }}
        controls
        clickToPlay
        spaceKeyToPlayOrPause={false}
        initialFrame={Math.min(frame, total - 1)}
        acknowledgeRemotionLicense
      />
    </div>
  );
});
