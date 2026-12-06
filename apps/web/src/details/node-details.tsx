import {
  type DetailRow,
  type Diagnostic,
  detailsStatus,
  installedPackVersions,
  type NodeView,
} from "@nf-builder/engine";
import { Fragment, type JSX } from "react";
import type { DetailsContent } from "../canvas/canvas-store";
import { APPEARANCE_GLYPHS, KindBadge } from "../glyphs";
import { CheckIcon } from "../shell/icons";
import { DetailsActions } from "./details-actions";
import { DiagnosticList } from "./diagnostic-list";
import { PortList } from "./port-list";
import { RegistryDetailsView } from "./registry-details";

function Rows({
  title,
  rows,
}: {
  readonly title: string;
  readonly rows: readonly DetailRow[];
}): JSX.Element | null {
  if (rows.length === 0) return null;
  return (
    <section className="details-section">
      <h4>{title}</h4>
      <ul className="details-list">
        {rows.map((r, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a directive can repeat, and rows never reorder
          <li key={i}>
            <span className="details-port-name">{r.name}</span>{" "}
            <span className="details-value">{r.value}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The closing note: valid for the Nextflow version, or how many problems there are (UX-30, ADR 0103). */
const packVersion = installedPackVersions()[0] ?? "";

function DetailsStatus({
  diagnostics,
}: {
  readonly diagnostics: readonly Diagnostic[];
}): JSX.Element {
  const status = detailsStatus(diagnostics, packVersion);
  return (
    <p className="details-status" data-valid={status.valid ? "true" : "false"}>
      {status.valid ? <CheckIcon /> : null}
      {status.text}
    </p>
  );
}

/** What a selected node shows (UX-30): the projection's parts at once, the worker's once they arrive. */
export function NodeDetailsView({
  view,
  details,
  onShowProblems,
  onCopy,
  onDelete,
  registry,
}: {
  readonly view: NodeView;
  /** The call's registry module, when its callee is one: status and Make local copy (F-506, UX-32). */
  readonly registry?: Parameters<typeof RegistryDetailsView>[0];
  /** Copy and Delete for the node, each left out where it isn't offered (F-310, ADR 0056). */
  readonly onCopy?: () => void;
  readonly onDelete?: () => void;
  readonly details: DetailsContent;
  /** Opens the problems panel on a problem of this node (F-309). */
  readonly onShowProblems?: (first: Diagnostic) => void;
}): JSX.Element {
  const ready = details.status === "ready" ? details.details : null;
  const declaration = ready?.declaration ?? null;
  const line = view.line ?? declaration?.line ?? null;
  const glyph = APPEARANCE_GLYPHS[view.appearance];
  const diagnostics = ready?.diagnostics ?? [];
  return (
    <div className="details-node">
      <div className="details-head">
        <KindBadge letter={glyph.letter} kind={glyph.kind} size="lg" />
        <div className="details-head-text">
          <h3 className="details-name">{view.name}</h3>
          <p className="details-subtitle">
            {view.origin === null
              ? view.kindLabel
              : `${view.kindLabel} · ${view.origin}`}
          </p>
        </div>
      </div>
      <DetailsActions onCopy={onCopy} onDelete={onDelete} />
      {registry === undefined ? null : <RegistryDetailsView {...registry} />}
      {declaration?.description == null ? null : (
        <p className="details-description">{declaration.description}</p>
      )}
      <dl className="details-dl">
        <dt>File</dt>
        <dd className="details-file">
          {view.path === null
            ? "Not found"
            : `${view.path}${line === null ? "" : `:${line}`}`}
        </dd>
        {(declaration?.directives ?? []).map((d, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a directive can repeat, and rows never reorder
          <Fragment key={i}>
            <dt>{d.name}</dt>
            <dd>{d.value}</dd>
          </Fragment>
        ))}
      </dl>
      <PortList
        title="Inputs"
        ports={view.inputs}
        descriptions={declaration?.ports.inputs}
      />
      <PortList
        title="Outputs"
        ports={view.outputs}
        descriptions={declaration?.ports.outputs}
      />
      {declaration === null ? (
        <p className="details-note" role="status">
          {details.status === "unavailable"
            ? details.message
            : "Loading details…"}
        </p>
      ) : (
        <>
          <Rows title="Topics" rows={declaration.topics} />
          {declaration.operators.length === 0 ? null : (
            <section className="details-section">
              <h4>Operators</h4>
              <ul className="details-list">
                {declaration.operators.map((o, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: a chain can repeat an operator
                  <li key={i}>
                    <span className="details-port-name">{o.name}</span>
                    {o.legacy ? " (legacy)" : ""}
                    {o.description === null ? null : (
                      <p className="details-note">{o.description}</p>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {declaration.preview === null ? null : (
            <section className="details-section">
              <h4>{declaration.preview.title}</h4>
              <pre className="details-preview">{declaration.preview.text}</pre>
              {declaration.preview.truncated ? (
                <p className="details-note">Showing the first lines only</p>
              ) : null}
            </section>
          )}
          {diagnostics.length === 0 ? null : (
            <section className="details-section">
              <h4>Problems</h4>
              <DiagnosticList
                diagnostics={diagnostics}
                onShowProblems={onShowProblems}
              />
            </section>
          )}
          <DetailsStatus diagnostics={diagnostics} />
        </>
      )}
    </div>
  );
}
