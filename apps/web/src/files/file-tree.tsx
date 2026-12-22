import { type FileTreeRow, folderOf } from "@nf-builder/engine";
import { formatBytes } from "@nf-builder/sources";
import type { JSX, KeyboardEvent } from "react";
import { GlyphIcon } from "../shell/icons";

/** What a badge says: the error count when there is one, else (a verbatim or partial parse with no problem) a neutral note. */
const parseErrors = (n: number): string =>
  n === 0
    ? "Not fully parsed"
    : n === 1
      ? "1 parse error"
      : `${n} parse errors`;

/**
 * The project's files as a WAI-ARIA tree (UX-16, QA-10): flat rows with their level, set size and position; one row is in
 * the tab order and selection follows focus. Presentational: the keys and the actions are the panel's (AR-31).
 */
export function FileTree({
  rows,
  selected,
  dropTarget = null,
  label = "Project files",
  showFolder = false,
  onSelect,
  onActivate,
  onContextMenu,
  onKeyDown,
}: {
  readonly rows: readonly FileTreeRow[];
  readonly selected: string | null;
  /** The folder a file drag is over, for a highlight. */
  readonly dropTarget?: string | null;
  readonly label?: string;
  /** Show each row's folder after its name, for a flat list such as search results (ADR 0130). */
  readonly showFolder?: boolean;
  readonly onSelect: (path: string) => void;
  readonly onActivate: (row: FileTreeRow) => void;
  /** A right click on a row, at the pointer's position (F-313). */
  readonly onContextMenu?: (
    row: FileTreeRow,
    at: { readonly x: number; readonly y: number },
  ) => void;
  readonly onKeyDown?: (
    event: KeyboardEvent<HTMLUListElement>,
    focused: string | null,
  ) => void;
}): JSX.Element {
  // the selected row is the tab stop; with none visible, the first
  const stop = rows.some((r) => r.path === selected)
    ? selected
    : (rows[0]?.path ?? null);
  return (
    <ul
      // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: the WAI-ARIA tree pattern: a list of treeitems
      role="tree"
      aria-label={label}
      className="file-tree"
      onKeyDown={(event) => {
        const row = (event.target as HTMLElement).closest<HTMLElement>(
          "[data-path]",
        );
        onKeyDown?.(event, row?.dataset.path ?? null);
      }}
    >
      {rows.map((row) => (
        // biome-ignore lint/a11y/useKeyWithClickEvents: keys are handled once on the tree (WAI-ARIA tree pattern)
        <li
          key={row.path}
          role="treeitem"
          className={`file-row${row.kind === "folder" ? " is-folder" : ""}${row.path === dropTarget ? " is-drop-target" : ""}`}
          data-path={row.path}
          title={showFolder ? row.path : undefined}
          aria-level={row.level}
          aria-setsize={row.setSize}
          aria-posinset={row.posInSet}
          aria-selected={row.path === selected}
          aria-expanded={
            row.kind === "folder" ? row.expanded === true : undefined
          }
          tabIndex={row.path === stop ? 0 : -1}
          style={{ paddingInlineStart: `${8 + (row.level - 1) * 16}px` }}
          onFocus={(event) => {
            if (event.target === event.currentTarget) onSelect(row.path);
          }}
          onClick={() => onActivate(row)}
          onContextMenu={(event) => {
            if (onContextMenu === undefined) return;
            event.preventDefault();
            onContextMenu(row, { x: event.clientX, y: event.clientY });
          }}
        >
          <GlyphIcon name={row.kind === "folder" ? "folder" : "file"} />
          <span
            className={row.kind === "folder" ? "file-name" : "file-name mono"}
          >
            {row.name}
          </span>
          {showFolder && folderOf(row.path) !== "" ? (
            <span className="file-folder">{folderOf(row.path)}</span>
          ) : null}
          {row.registry === null ? null : (
            <span
              className="file-tag"
              title={`Registry module ${row.registry}`}
            >
              registry
            </span>
          )}
          {row.binary ? (
            <span
              className="file-tag"
              title="nf-builder keeps this file and exports it unchanged, but can't open it."
            >
              Binary
            </span>
          ) : null}
          {row.binary && row.size !== undefined ? (
            <span className="file-size">{formatBytes(row.size)}</span>
          ) : null}
          {row.failed ? (
            <span
              className="file-badge"
              title={`This file doesn't parse completely: ${parseErrors(row.problems).toLowerCase()}.`}
            >
              <GlyphIcon name="error" />
              <span className="visually-hidden">
                {parseErrors(row.problems)}
              </span>
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
