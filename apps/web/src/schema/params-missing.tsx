// The Parameters page with no nextflow_schema.json (F-720, ADR 0132): what the schema is for, what it starts with, and
// Create schema. Which params are required is the engine's rule, carried by its offers.
import type { SchemaView } from "@nf-builder/engine";
import { type JSX, useState } from "react";
import { getEngine } from "../engine/engine-client";
import { useEnginePreview } from "../engine/use-engine-preview";
import { CheckIcon } from "../shell/icons";
import { PAGE_PATHS } from "../shell/page-files";
import { pageStore } from "../shell/page-store";
import { ErrorState, LoadingState } from "../ui/state";
import { schemaStore, useSchema } from "./schema-store";

const PATH = PAGE_PATHS.params;

export interface ParamsMissingRow {
  readonly name: string;
  readonly type: string;
  readonly required: boolean;
}

export function ParamsMissingView({
  entry,
  rows,
  busy,
  error,
  onCreate,
}: {
  readonly entry: string;
  readonly rows: readonly ParamsMissingRow[];
  readonly busy: boolean;
  readonly error: string | null;
  readonly onCreate: () => void;
}): JSX.Element {
  return (
    <div className="page-missing">
      <h3>Describe this pipeline's parameters</h3>
      <p>
        The schema gives each parameter a description, a default and rules. It
        is used to check inputs, print help and build launch forms.
      </p>
      <div className="params-card">
        {rows.length === 0 ? (
          <p className="params-card-head">
            <code>{entry}</code> declares no parameters yet. The schema starts
            empty.
          </p>
        ) : (
          <>
            <p className="params-card-head">
              Starts with the {rows.length}{" "}
              {rows.length === 1 ? "parameter" : "parameters"} in{" "}
              <code>{entry}</code>
            </p>
            <ul>
              {rows.map((row) => (
                <li key={row.name}>
                  <span className="params-tick">
                    <CheckIcon />
                  </span>
                  <span className="params-name mono">{row.name}</span>
                  <span className="params-type mono">{row.type}</span>
                  <span className="params-required">
                    {row.required ? "required" : ""}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <div className="page-missing-action">
        <button
          type="button"
          className="btn btn-primary btn-lg"
          disabled={busy}
          onClick={onCreate}
        >
          Create schema
        </button>
        <p className="page-hint">
          Adds <code>{PATH}</code>. You can undo this.
        </p>
      </div>
      {error === null ? null : (
        <p className="page-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export default function ParamsMissing(): JSX.Element {
  const tab = useSchema((s) => s.tabs[PATH]);
  if (tab?.status === "failed") return <ErrorState>{tab.message}</ErrorState>;
  const view = tab?.view;
  // until the view says so, the file only just went and its offers aren't known
  if (view?.status !== "missing") return <LoadingState>Loading…</LoadingState>;
  const entry = view.usedBy[0] ?? "main.nf";
  return <Missing key={entry} entry={entry} offers={view.offers} />;
}

function Missing({
  entry,
  offers,
}: {
  readonly entry: string;
  readonly offers: SchemaView["offers"];
}): JSX.Element {
  // the Nextflow types; without a form to ask, the JSON types stand in
  const { plan } = useEnginePreview(async () =>
    getEngine().formAt({ kind: "params", path: entry }),
  );
  const types = new Map(
    plan?.form.kind === "params"
      ? plan.form.params.map((p) => [p.name, p.type])
      : [],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const create = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    // the new file opens in its form (ADR 0132)
    pageStore.getState().setMode(PATH, "graph");
    const created = await schemaStore.getState().create(PATH);
    if (created !== "exists" && (created === null || !created.ok))
      setError(created?.message ?? "Open a project to create the schema.");
    setBusy(false);
  };
  return (
    <ParamsMissingView
      entry={entry}
      rows={offers.map((o) => ({
        name: o.name,
        type: types.get(o.name) || o.entry.type,
        required: o.entry.required,
      }))}
      busy={busy}
      error={error}
      onCreate={() => void create()}
    />
  );
}
