// The Samplesheets page's list (F-721, FI-13): the schemas params name, then the ones none does.
import type { SamplesheetRow, SamplesheetsView } from "@nf-builder/engine";
import { type JSX, useEffect, useId, useRef } from "react";
import type { SheetSelection } from "./samplesheets-store";

const columns = (n: number): string => `${n} ${n === 1 ? "column" : "columns"}`;

/** What stands in place of the column count; null for a readable schema. */
const problem = (row: SamplesheetRow): string | null =>
  row.status === "missing"
    ? "File missing"
    : row.status === "outside"
      ? "Outside the project"
      : row.status === "invalid"
        ? "Not a samplesheet schema"
        : null;

export default function SamplesheetsList({
  view,
  selection,
  focusParam,
  onFocused,
  onRow,
  onFile,
  onLink,
}: {
  readonly view: SamplesheetsView;
  /** Null while a samplesheet is being added: no row is current. */
  readonly selection: SheetSelection | null;
  /** The param whose row takes the focus once it is the current one (after Link). */
  readonly focusParam: string | null;
  readonly onFocused: () => void;
  readonly onRow: (row: SamplesheetRow) => void;
  readonly onFile: (path: string) => void;
  readonly onLink: (path: string) => void;
}): JSX.Element {
  const nav = useRef<HTMLElement>(null);
  const linkedId = useId();
  const unlinkedId = useId();
  const currentParam =
    selection?.kind === "linked" ? selection.row.param : null;
  const currentFile = selection?.kind === "unlinked" ? selection.path : null;
  useEffect(() => {
    if (focusParam === null || focusParam !== currentParam) return;
    nav.current?.querySelector<HTMLElement>('[aria-current="true"]')?.focus();
    onFocused();
  }, [focusParam, currentParam, onFocused]);
  return (
    <nav ref={nav} className="sheet-list" aria-label="Samplesheet schemas">
      {view.linked.length === 0 ? null : (
        <section aria-labelledby={linkedId}>
          <h3 id={linkedId}>Linked to a parameter</h3>
          <ul>
            {view.linked.map((row) => {
              const wrong = problem(row);
              return (
                <li key={row.param}>
                  <button
                    type="button"
                    className="sheet-row"
                    data-sheet-param={row.param}
                    aria-current={
                      row.param === currentParam ? "true" : undefined
                    }
                    onClick={() => onRow(row)}
                  >
                    <span className="sheet-row-head">
                      <span className="sheet-param mono">--{row.param}</span>
                      <span
                        className={
                          wrong === null ? "sheet-count" : "sheet-wrong"
                        }
                      >
                        {wrong ?? columns(row.columns ?? 0)}
                      </span>
                    </span>
                    <span className="sheet-path mono">
                      {row.path ?? row.value}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {view.unlinked.length === 0 ? null : (
        <section aria-labelledby={unlinkedId}>
          <h3 id={unlinkedId}>Not linked</h3>
          <ul>
            {view.unlinked.map(({ path }) => (
              <li
                key={path}
                className="sheet-unlinked"
                data-current={path === currentFile ? "true" : undefined}
              >
                <button
                  type="button"
                  className="sheet-file mono"
                  data-sheet-path={path}
                  aria-current={path === currentFile ? "true" : undefined}
                  onClick={() => onFile(path)}
                >
                  {path}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  aria-label={`Link… ${path}`}
                  onClick={() => onLink(path)}
                >
                  Link…
                </button>
              </li>
            ))}
          </ul>
          <p className="sheet-note">
            {view.schema === "unreadable"
              ? "The parameter schema can't be read, so which parameter uses these files isn't known."
              : view.unlinked.length === 1
                ? "No parameter uses this file, so a run won't check anything against it."
                : "No parameter uses these files, so a run won't check anything against them."}
          </p>
        </section>
      )}
    </nav>
  );
}
