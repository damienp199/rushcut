import { useEffect, useState } from "react";
import type { ProjectStatus } from "../engine/pipeline";

const api = window.rushcut;

/**
 * Revue d'un export : le _final.mp4 lui-même, en grand, et la décision. Valider le range dans Terminées ;
 * Retoucher rouvre le montage. Une vidéo déjà terminée se remet en cours d'ici.
 */
export function Review({ status, onValidate, onRetouch }: { status: ProjectStatus; onValidate(done: boolean): void; onRetouch(): void }) {
  const [url, setUrl] = useState<string | null>(null);
  const file = status.final?.file;
  useEffect(() => {
    setUrl(null);
    if (file) api.mediaUrl(file).then(setUrl);
  }, [file, status.final?.date]);

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 items-center justify-center bg-video p-6">
        {url && (
          // La date en clé : un nouvel export recharge la vidéo.
          <video key={status.final?.date} src={url} controls autoPlay className="max-h-full max-w-full rounded-lg" />
        )}
      </div>
      <aside className="flex w-[260px] shrink-0 flex-col gap-2 border-l border-line bg-sunken p-4">
        {status.done ? (
          <button className="btn btn-primary justify-center py-2" onClick={() => onValidate(false)}>
            Remettre en cours
          </button>
        ) : (
          <button className="btn btn-success justify-center py-2" onClick={() => onValidate(true)}>
            Valider
          </button>
        )}
        {!status.done && (
          <button className="btn justify-center py-2" onClick={onRetouch}>
            Retoucher
          </button>
        )}
        {file && (
          <button className="mt-1 text-xs text-faint hover:text-ink" onClick={() => api.reveal(file)}>
            Afficher dans le Finder
          </button>
        )}
      </aside>
    </div>
  );
}
