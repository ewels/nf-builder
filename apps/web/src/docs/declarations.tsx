// F-726, UX-80, UX-82: the workflows, processes or functions, with their descriptions and tables.
import type { DocsDeclaration, DocsRow } from "@nf-builder/engine";
import { type JSX, useEffect, useId, useRef } from "react";
import { canvasStore } from "../canvas/canvas-store";
import { declarationId, declarationName } from "./docs-nav";
import type { DocsNav } from "./docs-store";
import { LazyField } from "./lazy-field";
import { OffSite, SourceLink, UNSHOWN } from "./source-link";

function Rows({
  title,
  of,
  noun,
  rows,
}: {
  readonly title: string;
  /** The declaration's name. */
  readonly of: string;
  readonly noun: "input" | "output";
  readonly rows: readonly DocsRow[];
}): JSX.Element | null {
  const heading = useId();
  if (rows.length === 0) return null;
  const fields = rows.flatMap((r) => (r.field ? [r.field] : []));
  // one marker for the table when every row would carry the same one
  const none = fields.length > 0 && fields.every((f) => !f.onSite);
  return (
    <>
      <div className="docs-table-head">
        <h5 id={heading}>{title}</h5>
        {none ? <OffSite reason={UNSHOWN} /> : null}
      </div>
      <table className="docs-table" aria-labelledby={heading}>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Type</th>
            <th scope="col">Description</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: names can be empty or doubled, and rows don't move on the page
            <tr key={`${i}:${row.name}`}>
              <th scope="row" className="mono">
                {row.name || "(unnamed)"}
              </th>
              <td className="mono">{row.type}</td>
              <td>
                {row.field ? (
                  <>
                    <LazyField
                      field={row.field}
                      label={`Description of ${of} ${noun}${row.name ? ` ${row.name}` : ""}`}
                      placeholder={`Describe ${row.name || noun}…`}
                    />
                    {none || row.field.onSite ? null : (
                      <OffSite reason={UNSHOWN} />
                    )}
                  </>
                ) : (
                  "–"
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function Declaration({
  declaration: d,
}: {
  readonly declaration: DocsDeclaration;
}): JSX.Element {
  const heading = declarationId(d);
  const of = d.name ?? "the entry workflow";
  const { text, locked, onSite } = d.description;
  return (
    <section className="docs-card" aria-labelledby={heading}>
      <div className="docs-card-head">
        <h4 id={heading} tabIndex={-1}>
          {d.name === null ? (
            declarationName(d)
          ) : (
            <>
              <span className="docs-kind">{d.kind}</span>{" "}
              <span className="mono">{d.name}</span>
            </>
          )}
        </h4>
        {onSite ? null : <OffSite reason={UNSHOWN} />}
      </div>
      <SourceLink {...d.place} />
      {locked ? <p className="docs-note">{locked}</p> : null}
      {d.duplicate ? (
        <p className="docs-note">
          Another file also defines {of}. The site shows only one of them.
        </p>
      ) : null}
      <LazyField
        field={d.description}
        label={`Description of ${of}`}
        placeholder={`Describe ${of}…`}
      />
      {text.includes("\n\n") ? (
        <p className="docs-note">The site runs these paragraphs together.</p>
      ) : null}
      {text.includes("```") ? (
        <p className="docs-note">The site shows this code as ordinary text.</p>
      ) : null}
      {d.meta ? (
        <p className="docs-note">
          The site also shows the description in{" "}
          <button
            type="button"
            className="btn btn-link mono"
            onClick={() =>
              void canvasStore.getState().openPath(d.meta?.path ?? "")
            }
          >
            meta.yml
          </button>
          .
        </p>
      ) : null}
      <Rows title="Inputs" of={of} noun="input" rows={d.inputs} />
      <Rows title="Outputs" of={of} noun="output" rows={d.outputs} />
    </section>
  );
}

export function Declarations({
  title,
  list,
  nav,
}: {
  readonly title: string;
  readonly list: readonly DocsDeclaration[];
  readonly nav: DocsNav;
}): JSX.Element {
  const mounted = useRef(false);
  // the one picked in the list is brought into view, and takes the focus unless the page is only being shown again
  useEffect(() => {
    const picked = "item" in nav ? nav.item : null;
    const focus = mounted.current;
    mounted.current = true;
    if (picked === null) return;
    const heading = document.getElementById(picked);
    heading?.scrollIntoView?.({ block: "start" });
    if (focus) heading?.focus({ preventScroll: true });
  }, [nav]);
  return (
    <>
      <h3 className="docs-h1">{title}</h3>
      {list.map((d) => (
        <Declaration key={declarationId(d)} declaration={d} />
      ))}
    </>
  );
}
