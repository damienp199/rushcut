import { useEffect, useRef, useState } from "react";
import type { ProjectStatus } from "../engine/pipeline";
import { PlayButton, RateButton } from "./CommandBar";

const api = window.rushcut;
const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

/**
 * Revue d'un export : le _final.mp4 lui-même, avec les commandes du montage (▶ / Espace, ×2 / L, ← → : 5 s),
 * puis la décision. Valider le range dans Terminées ; Retoucher rouvre le montage. Une vidéo déjà terminée se
 * remet en cours d'ici.
 */
export function Review({ status, onValidate, onRetouch }: { status: ProjectStatus; onValidate(done: boolean): void; onRetouch(): void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [rate, setRate] = useState(1);
  const video = useRef<HTMLVideoElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const file = status.final?.file;

  useEffect(() => {
    setUrl(null);
    if (file) api.mediaUrl(file).then(setUrl);
  }, [file, status.final?.date]);
  useEffect(() => {
    if (video.current) video.current.playbackRate = rate;
  }, [rate, url]);

  const toggle = () => {
    const v = video.current;
    if (v) v.paused ? v.play() : v.pause();
  };
  const seek = (t: number) => {
    const v = video.current;
    if (v) v.currentTime = Math.max(0, Math.min(v.duration || 0, t));
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || e.metaKey) return;
      if (e.key === " ") (e.preventDefault(), toggle());
      if (e.key.toLowerCase() === "l") setRate((r) => (r === 1 ? 2 : 1));
      if (e.key === "ArrowLeft") (e.preventDefault(), seek((video.current?.currentTime ?? 0) - 5));
      if (e.key === "ArrowRight") (e.preventDefault(), seek((video.current?.currentTime ?? 0) + 5));
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  const scrub = (clientX: number) => {
    const r = track.current?.getBoundingClientRect();
    if (r && r.width) seek(((clientX - r.left) / r.width) * duration);
  };
  const progress = duration ? Math.min(1, time / duration) : 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 items-center justify-center bg-video p-6">
        {url && (
          // La date en clé : un nouvel export recharge la vidéo. Rien sur l'image : un clic lit ou met en pause.
          <video
            key={status.final?.date}
            ref={video}
            src={url}
            autoPlay
            className="max-h-full max-w-full cursor-pointer rounded-[10px]"
            onClick={toggle}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
            onLoadedMetadata={(e) => ((e.currentTarget.playbackRate = rate), setDuration(e.currentTarget.duration))}
          />
        )}
      </div>
      {/* Barre de position, pleine largeur, comme la forme d'onde du montage. */}
      <div className="border-t border-line bg-sunken px-4 py-3">
        <div
          ref={track}
          className="group relative h-1.5 cursor-pointer rounded-full bg-line"
          role="slider"
          aria-label="Position de lecture"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(time)}
          onPointerDown={(e) => (e.currentTarget.setPointerCapture(e.pointerId), scrub(e.clientX))}
          onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && scrub(e.clientX)}
        >
          <span className="absolute -inset-y-2 inset-x-0" />
          <span className="absolute inset-y-0 left-0 rounded-full bg-ink" style={{ width: `${progress * 100}%` }} />
          <span
            className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white opacity-0 shadow transition-opacity group-hover:opacity-100"
            style={{ left: `${progress * 100}%` }}
          />
        </div>
      </div>
      <footer className="flex h-[52px] shrink-0 items-center gap-1 border-t border-line bg-bar px-3 tabular-nums">
        <PlayButton playing={playing} onClick={toggle} />
        <span>{fmt(time)}</span>
        <span className="text-faint">/ {fmt(duration)}</span>
        <RateButton rate={rate} onRate={setRate} />
        <span className="ml-auto flex items-center gap-2">
          {file && (
            <button className="btn btn-icon" aria-label="Afficher dans le Finder" title="Afficher dans le Finder" onClick={() => api.reveal(file)}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
              </svg>
            </button>
          )}
          {status.done ? (
            <button className="btn btn-primary" onClick={() => onValidate(false)}>
              Remettre en cours
            </button>
          ) : (
            <>
              <button className="btn" onClick={onRetouch}>
                Retoucher
              </button>
              <button className="btn btn-success" onClick={() => onValidate(true)}>
                Valider
              </button>
            </>
          )}
        </span>
      </footer>
    </div>
  );
}
