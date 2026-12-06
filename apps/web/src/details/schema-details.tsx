// The details of a schema tab (F-715, FI-10, FI-13): the file name, what kind of schema it is, how many groups,
// parameters or columns it has, and which files use it.
import type { SchemaSummary } from "@nf-builder/engine";
import { schemaSummary } from "@nf-builder/engine";
import type { JSX } from "react";
import { useSchema } from "../schema/schema-store";

const count = (n: number, required: number): string =>
  `${n}, ${required} required`;

export function SchemaDetailsView({
  path,
  summary,
}: {
  readonly path: string;
  readonly summary: SchemaSummary | null;
}): JSX.Element {
  return (
    <div className="details-pane" data-details-state="schema">
      <h3 className="details-name">{path}</h3>
      {summary === null ? null : (
        <>
          <p className="details-subtitle">{summary.title}</p>
          <dl className="details-dl">
            {summary.kind === "params" ? (
              <>
                <dt>Groups</dt>
                <dd>{summary.groups}</dd>
                <dt>Parameters</dt>
                <dd>{count(summary.entries, summary.required)}</dd>
              </>
            ) : (
              <>
                <dt>Columns</dt>
                <dd>{count(summary.entries, summary.required)}</dd>
              </>
            )}
            <dt>Used by</dt>
            <dd>
              {summary.usedBy.length === 0
                ? "Nothing yet"
                : summary.usedBy.map((u) => <div key={u}>{u}</div>)}
            </dd>
          </dl>
        </>
      )}
    </div>
  );
}

/** The details of the active schema tab, read from the schema store. */
export function SchemaDetails({
  path,
}: {
  readonly path: string;
}): JSX.Element {
  const view = useSchema((s) => s.tabs[path]?.view);
  return (
    <SchemaDetailsView
      path={path}
      summary={view == null ? null : schemaSummary(view)}
    />
  );
}
