import { useEffect, useState, type ReactNode } from "react";
import { LOOKS, type Look } from "../core/project";
import type { Config } from "../engine/workspace";

const api = window.rushcut;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="m-0 px-1 text-xs font-semibold tracking-wide text-muted uppercase">{title}</h2>
      <div className="flex flex-col divide-y divide-line rounded-lg border border-line bg-raised">{children}</div>
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-12 items-center gap-4 px-4 py-2.5">
      <span className="w-28 shrink-0 font-medium">{label}</span>
      <div className="flex min-w-0 flex-1 items-center justify-end gap-2">{children}</div>
    </div>
  );
}

/** Réglages de l'app, en pleine page (roue) : dossiers, et ce qui s'applique à l'export de toutes les vidéos. */
export function SettingsView() {
  const [c, setC] = useState<Config | null>(null);
  useEffect(() => void api.config().then(setC), []);
  const folder = (kind: "dossier" | "inbox") => (
    <>
      <button className="min-w-0 truncate text-right text-muted hover:text-ink" title="Afficher dans le Finder" onClick={() => c && api.reveal(c[kind])}>
        {c?.[kind]}
      </button>
      <button className="btn shrink-0" onClick={async () => setC(await api.chooseFolder(kind))}>
        Choisir…
      </button>
    </>
  );
  return (
    <div className="flex h-full flex-col">
      <header className="drag flex h-11 shrink-0 items-center border-b border-line bg-bar px-4">
        <span className="font-semibold">Réglages</span>
      </header>
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-2xl flex-col gap-8 px-6 py-8">
          <Section title="Dossiers">
            <Row label="Projets">{folder("dossier")}</Row>
            <Row label="Inbox">{folder("inbox")}</Row>
          </Section>
          <Section title="Export">
            <Row label="Look">
              <select className="field w-40" aria-label="Look" value={c?.look ?? "cinema"} onChange={async (e) => setC(await api.setLook(e.target.value as Look))}>
                {LOOKS.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
            </Row>
          </Section>
        </div>
      </div>
    </div>
  );
}
