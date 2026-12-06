// A unified line diff as HTML (F-712, FI-21, FI-52, ADR 0107): the whole file with the added and removed lines marked,
// for the dialogs that confirm a regenerated file. No Monaco, so it needs no lazy chunk (QA-01). Each changed row also
// carries a hidden "added" or "removed", so colour isn't the only signal (QA-10). Presentational (AR-31).
import { lineDiff } from "@nf-builder/engine";
import { type JSX, useMemo } from "react";
import "./unified-diff.css";

export function UnifiedDiff({
  path,
  before,
  after,
  label,
}: {
  /** Shown in mono above the diff. */
  readonly path: string;
  readonly before: string;
  readonly after: string;
  /** The region's accessible name. */
  readonly label: string;
}): JSX.Element {
  const rows = useMemo(() => lineDiff(before, after), [before, after]);
  return (
    <>
      <div className="unified-diff-path mono">{path}</div>
      <section className="unified-diff code" aria-label={label}>
        {rows.map((row, index) => (
          <div
            // the rows are static between renders and a line can repeat
            // biome-ignore lint/suspicious/noArrayIndexKey: the list is static between renders
            key={index}
            className={
              row.kind === "add"
                ? "unified-diff-row diff-add"
                : row.kind === "del"
                  ? "unified-diff-row diff-del"
                  : "unified-diff-row"
            }
          >
            <span className="ln">{row.newLine ?? row.oldLine}</span>
            <span className="sign" aria-hidden="true">
              {row.kind === "add" ? "+" : row.kind === "del" ? "−" : ""}
            </span>
            {row.kind === "same" ? null : (
              <span className="visually-hidden">
                {row.kind === "add" ? "added" : "removed"}{" "}
              </span>
            )}
            <span className="text">{row.text}</span>
          </div>
        ))}
      </section>
    </>
  );
}
