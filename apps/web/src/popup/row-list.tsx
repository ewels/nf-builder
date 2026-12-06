// A list of rows in the edit popup's Configure form (F-303, F-711, UX-41, ADR 0103): a section with an h3 head and its Add
// button, an optional column header row, a row per item with a grip (where order matters), the form's cells, and an × button
// named "Remove <name>"; a description row can sit under a row's cells. A row the form can't model is shown as written.
import { type JSX, type ReactNode, useId } from "react";
import { GlyphIcon, GripIcon } from "../shell/icons";
import { IconButton } from "../ui/icon-button";
import { SectionHead } from "./section-head";

const KEPT_ROW_NOTE = "Kept as written. Edit it in the Code tab.";

interface RowListProps<T> {
  /** The section's title, the text of its h3. */
  readonly legend: string;
  /** The section's name in the buttons: "input" gives "Add input" and, for an unnamed row, "Remove input 1". */
  readonly noun: string;
  readonly rows: readonly T[];
  /** The row's name for the buttons' labels; empty for a row that has none yet. */
  readonly label: (row: T, index: number) => string;
  /** The text of a row the form keeps as code; null for a row it edits. Left out for a list whose rows are all edited. */
  readonly code?: (row: T) => string | null;
  readonly render: (row: T, index: number) => ReactNode;
  /** A second line under the row's cells, in the same columns. */
  readonly description?: (row: T, index: number) => ReactNode;
  /** The column header row, one element per cell. */
  readonly head?: ReactNode;
  /** The widths of the cells: two equal columns, a key in a 132 px column, a name in a 140 px column, a qualifier line, or one. */
  readonly layout?: "pair" | "keyed" | "output" | "qualified" | "single";
  readonly onRemove: (index: number) => void;
  /** Moves a row up (-1) or down (1); left out where the order doesn't matter. */
  readonly onMove?: (index: number, by: -1 | 1) => void;
  /** Appends a new row; left out where rows can't be added in the form (the output block, F-305). */
  readonly onAdd?: () => void;
  readonly addLabel?: string;
  /** The section's `data-field`, so a refusal about the section as a whole (a removed take still read) can mark and focus it (F-316). */
  readonly field?: string;
  /** The message of such a refusal. */
  readonly problem?: ReactNode;
  readonly children?: ReactNode;
}

export function RowList<T>({
  legend,
  noun,
  rows,
  label,
  code,
  render,
  description,
  head,
  layout = "pair",
  onRemove,
  onMove,
  onAdd,
  addLabel,
  field,
  problem,
  children,
}: RowListProps<T>): JSX.Element {
  const headId = useId();
  return (
    <section
      className="popup-section"
      aria-labelledby={headId}
      data-field={field}
      data-invalid={problem ? true : undefined}
      tabIndex={field === undefined ? undefined : -1}
    >
      <SectionHead
        id={headId}
        title={legend}
        addLabel={addLabel ?? `Add ${noun}`}
        onAdd={onAdd}
      />
      {problem}
      {head ? (
        <div className={`decl-row decl-head hint decl-${layout}`}>
          <span />
          <div className="decl-cells">{head}</div>
          <span className="decl-end" />
        </div>
      ) : null}
      <ul className="popup-rows">
        {rows.map((row, i) => {
          const kept = code?.(row) ?? null;
          const own = label(row, i);
          const name = own || `${noun} ${i + 1}`;
          return (
            // an li can't be a fieldset; the group takes the row's name (the artboard's rows are list items)
            // biome-ignore lint/a11y/useSemanticElements: see above
            <li
              // rows have no stable identity of their own; the draft is replaced as a whole on every change
              // biome-ignore lint/suspicious/noArrayIndexKey: see above
              key={i}
              className={`popup-row decl-row decl-${layout}`}
              role="group"
              aria-label={name}
              data-kept={kept !== null}
            >
              {kept === null ? (
                <>
                  <span className="grip" aria-hidden="true">
                    {onMove ? <GripIcon /> : null}
                  </span>
                  <div className="decl-cells">{render(row, i)}</div>
                  <span className="popup-row-actions">
                    {onMove ? (
                      <>
                        <button
                          className="btn btn-ghost btn-sm"
                          type="button"
                          disabled={i === 0}
                          onClick={() => onMove(i, -1)}
                        >
                          {`Move ${noun} ${own || i + 1} up`}
                        </button>
                        <button
                          className="btn btn-ghost btn-sm"
                          type="button"
                          disabled={i === rows.length - 1}
                          onClick={() => onMove(i, 1)}
                        >
                          {`Move ${noun} ${own || i + 1} down`}
                        </button>
                      </>
                    ) : null}
                    <IconButton
                      label={`Remove ${name}`}
                      tooltip={`Remove ${noun} ${name}`}
                      icon={<GlyphIcon name="close" />}
                      onClick={() => onRemove(i)}
                    />
                  </span>
                  {description ? (
                    <div className="decl-description">
                      {description(row, i)}
                    </div>
                  ) : null}
                </>
              ) : (
                <div className="popup-kept decl-kept">
                  <code>{kept}</code>
                  <span className="popup-note">{KEPT_ROW_NOTE}</span>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {children}
    </section>
  );
}
