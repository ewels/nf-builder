// What the details pane says about `assets/metro_map.mmd` (F-716, FI-55, ADR 0097): where the map comes from, by state,
// then Regenerate… (not while read-only) and a link to nf-metro.
import { readMetroHeader } from "@nf-builder/engine";
import type { JSX } from "react";
import { useProjects } from "../project/project-store";
import { useReadOnly } from "../read-only/read-only-store";
import { useMetro } from "./metro-store";

export type MetroFileState = "drawn" | "edited" | "unmarked";

const COPY: Record<MetroFileState, string> = {
  drawn:
    "Drawn from the entry workflow by nf-metro. Each line runs to a final step.",
  edited: "Edited by hand, so it no longer follows the canvas.",
  unmarked: "Not made by nf-builder, so it isn't redrawn.",
};

export function MetroFileDetailsView({
  state,
  readOnly,
  onRegenerate,
}: {
  readonly state: MetroFileState;
  readonly readOnly: boolean;
  readonly onRegenerate: () => void;
}): JSX.Element {
  return (
    <div className="metro-details">
      <p className="details-note">{COPY[state]}</p>
      {readOnly ? null : (
        <button
          type="button"
          className="btn btn-secondary metro-details-regenerate"
          onClick={onRegenerate}
        >
          Regenerate…
        </button>
      )}
      <a
        href="https://github.com/seqeralabs/nf-metro"
        target="_blank"
        rel="noopener noreferrer"
      >
        About nf-metro
      </a>
    </div>
  );
}

/** The state of the map text: no marker line, a marker whose hash no longer matches what follows it, or the builder's own. */
export function metroFileState(mmd: string | null): MetroFileState {
  const header = mmd === null ? null : readMetroHeader(mmd);
  if (header === null) return "unmarked";
  return header.hash === header.bodyHash ? "drawn" : "edited";
}

export function MetroFileDetails(): JSX.Element {
  const mmd = useMetro((s) => s.files?.mmd ?? null);
  const readOnly = useReadOnly();
  const showDialog = useProjects((s) => s.showDialog);
  return (
    <MetroFileDetailsView
      state={metroFileState(mmd)}
      readOnly={readOnly}
      onRegenerate={() => showDialog({ kind: "regenerate-metro" })}
    />
  );
}
