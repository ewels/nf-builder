// The Metro map page with no assets/metro_map.mmd (F-720, ADR 0132, FI-50, FI-53): what a map is, its title, whether the
// README shows it, and Add metro map.
import { type JSX, useState } from "react";
import { getEngine } from "../engine/engine-client";
import { useEnginePreview } from "../engine/use-engine-preview";
import { useProjects } from "../project/project-store";
import { PAGE_PATHS } from "../shell/page-files";
import { pageStore } from "../shell/page-store";
import { FormRow } from "../ui/form-row";

const PATH = PAGE_PATHS.metro;

export interface MetroMissingViewProps {
  readonly title: string;
  readonly readme: boolean;
  /** The project has no entry workflow, so there is nothing to draw. */
  readonly noEntry: boolean;
  /** The engine has said what the map would be. */
  readonly ready: boolean;
  readonly busy: boolean;
  readonly error: string | null;
  readonly onTitle: (title: string) => void;
  readonly onReadme: (readme: boolean) => void;
  readonly onAdd: () => void;
}

export function MetroMissingView(p: MetroMissingViewProps): JSX.Element {
  return (
    <div className="page-missing">
      <h3>Draw this pipeline as a metro map</h3>
      <p>
        Stations are the calls in the entry workflow. The map is redrawn when
        the workflow changes.{" "}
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
              value={p.title}
              placeholder="Name of the pipeline"
              onChange={(event) => p.onTitle(event.target.value)}
            />
          )}
        </FormRow>
        <FormRow label="Options">
          {() => (
            <label className="page-option">
              <input
                type="checkbox"
                checked={p.readme}
                onChange={(event) => p.onReadme(event.target.checked)}
              />
              Show it in the README
            </label>
          )}
        </FormRow>
      </div>
      {p.noEntry ? <p>The project has no entry workflow to draw.</p> : null}
      <div className="page-missing-action">
        <button
          type="button"
          className="btn btn-primary btn-lg"
          disabled={p.busy || !p.ready || p.noEntry}
          onClick={p.onAdd}
        >
          {p.busy ? "Adding…" : "Add metro map"}
        </button>
        <p className="page-hint">
          Adds <code>{PATH}</code> and an SVG drawing.
        </p>
      </div>
      {p.error === null ? null : (
        <p className="page-error" role="alert">
          {p.error}
        </p>
      )}
    </div>
  );
}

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
  return (
    <MetroMissingView
      title={title}
      readme={readme}
      noEntry={plan !== null && plan.generated === null}
      ready={plan !== null}
      busy={busy}
      error={error ?? previewError}
      onTitle={setTyped}
      onReadme={setReadme}
      onAdd={() => void add()}
    />
  );
}
