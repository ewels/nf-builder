// A unified line diff as HTML (F-712, FI-21, FI-52, ADR 0107): the whole file with the added and removed lines marked,
// for the dialogs that confirm a regenerated file. No Monaco, so it needs no lazy chunk (QA-01). Each changed row also
// carries a hidden "added" or "removed", so colour isn't the only signal (QA-10). Presentational (AR-31).
import { lineDiff } from "@nf-builder/engine";
import { type JSX, useLayoutEffect, useMemo, useRef } from "react";
import "./unified-diff.css";

/** Three rows (20 px each) stay above the first change. */
const CONTEXT_PX = 60;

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
  const region = useRef<HTMLElement>(null);
  // open scrolled to the first change, three rows of context above it; the region scrolls, never the page or dialog
  // biome-ignore lint/correctness/useExhaustiveDependencies: `rows` is what the region shows, so it is when to scroll
  useLayoutEffect(() => {
    const box = region.current;
    const first = box?.querySelector<HTMLElement>(".diff-add, .diff-del");
    if (box === null || first == null) return;
    box.scrollTop = Math.max(0, first.offsetTop - CONTEXT_PX);
  }, [rows]);
  const added = rows.filter((row) => row.kind === "add").length;
  const removed = rows.filter((row) => row.kind === "del").length;
  return (
    <>
      <div className="unified-diff-head">
        <span className="badge badge-success">+{added}</span>
        <span className="badge badge-danger">−{removed}</span>
        <span className="unified-diff-path mono">{path}</span>
      </div>
      <section
        ref={region}
        className="unified-diff code"
        aria-label={label}
        // a scrolling region must be reachable by keyboard (axe scrollable-region-focusable, QA-10)
        // biome-ignore lint/a11y/noNoninteractiveTabindex: see above
        tabIndex={0}
      >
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
