// The Parameters page with no nextflow_schema.json (F-720, ADR 0132): what the schema is for, what it starts with, and
// Create schema. Which params are required is the engine's rule, carried by its offers.
import type { DeclarationForm } from "@nf-builder/engine";
import { type JSX, useEffect, useState } from "react";
import { getEngine } from "../engine/engine-client";
import { CheckIcon } from "../shell/icons";
import { PAGE_PATHS } from "../shell/page-files";
import { pageStore } from "../shell/page-store";
import { LoadingState } from "../ui/state";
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

/** The Nextflow types of `entry`'s params by name; empty when the engine can't give the form. */
function useParamTypes(entry: string | undefined): ReadonlyMap<string, string> {
  const revision = useSchema((s) => s.tabs[PATH]?.revision);
  const [types, setTypes] = useState<ReadonlyMap<string, string>>(new Map());
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new revision asks again
  useEffect(() => {
    if (entry === undefined) return;
    let live = true;
    const form = async (): Promise<DeclarationForm | null> => {
      try {
        const answer = await getEngine().formAt({
          kind: "params",
          path: entry,
        });
        return "form" in answer ? answer.form : null;
      } catch {
        return null;
      }
    };
    void form().then((answer) => {
      if (live)
        setTypes(
          new Map(
            answer?.kind === "params"
              ? answer.params.map((p) => [p.name, p.type])
              : [],
          ),
        );
    });
    return () => {
      live = false;
    };
  }, [entry, revision]);
  return types;
}

export default function ParamsMissing(): JSX.Element {
  const view = useSchema((s) => s.tabs[PATH]?.view);
  // until the view says so, the file only just went and its offers aren't known
  const missing = view?.status === "missing" ? view : null;
  const entry = missing?.usedBy[0];
  const types = useParamTypes(entry);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (missing === null) return <LoadingState>Loading…</LoadingState>;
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
      entry={entry ?? "main.nf"}
      rows={missing.offers.map((o) => ({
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
