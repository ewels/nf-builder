// The Metro map page with no assets/metro_map.mmd (F-720, ADR 0132, FI-50, FI-53): what a map is, its title, whether the
// README shows it, and Build from workflow.
import { type JSX, useState } from "react";
import { getEngine } from "../engine/engine-client";
import { useEnginePreview } from "../engine/use-engine-preview";
import { useProjects } from "../project/project-store";
import { PAGE_PATHS } from "../shell/page-files";
import { MissingActions } from "../shell/page-frame";
import { pageStore } from "../shell/page-store";
import { FormRow } from "../ui/form-row";

const PATH = PAGE_PATHS.metro;

export default function MetroMissing(): JSX.Element {
  const projectName = useProjects((s) => s.status.current?.name ?? "");
  const addMetroMap = useProjects((s) => s.addMetroMap);
  const { plan, error: previewError } = useEnginePreview(() =>
    getEngine().metroPreview(),
  );
  const [typed, setTyped] = useState<string | null>(null);
  const [readme, setReadme] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // the Title starts from manifest.name, else the project's name, until it is typed in
  const title = typed ?? plan?.title ?? projectName;
  const add = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    // the new map opens as Map (ADR 0132)
    pageStore.getState().setMode(PATH, "graph");
    try {
      await addMetroMap({ title, readme });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    }
    setBusy(false);
  };
  const noEntry = plan !== null && plan.generated === null;
  const shown = error ?? previewError;
  return (
    <div className="page-missing">
      <h3>Draw this pipeline as a metro map</h3>
      <p>
        Stations are the calls in the entry workflow. The map doesn't change by
        itself: you edit it, and it lists what differs from the workflow.{" "}
        <a
          href="https://github.com/seqeralabs/nf-metro"
          target="_blank"
          rel="noopener noreferrer"
        >
          About nf-metro
        </a>
      </p>
      <div className="card page-card">
        <FormRow label="Title">
          {(c) => (
            <input
              id={c.id}
              type="text"
              value={title}
              placeholder="Name of the pipeline"
              onChange={(event) => setTyped(event.target.value)}
            />
          )}
        </FormRow>
        <FormRow label="Options">
          {() => (
            <label className="page-option">
              <input
                type="checkbox"
                checked={readme}
                onChange={(event) => setReadme(event.target.checked)}
              />
              Show it in the README
            </label>
          )}
        </FormRow>
      </div>
      {noEntry ? <p>The project has no entry workflow to draw.</p> : null}
      <MissingActions
        hint={
          <>
            Adds <code>{PATH}</code> and an SVG drawing.
          </>
        }
        error={shown}
      >
        <button
          type="button"
          className="btn btn-primary btn-lg"
          disabled={busy || plan === null || noEntry}
          onClick={() => void add()}
        >
          {busy ? "Building…" : "Build from workflow"}
        </button>
      </MissingActions>
    </div>
  );
}
