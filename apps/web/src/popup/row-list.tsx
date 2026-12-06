// A list of rows in the edit popup's Configure form (F-303, F-711, UX-41, ADR 0103): a section with an h3 head and its Add
// button, an optional column header row, a row per item with a grip (where order matters), the form's cells, and an × button
// named "Remove <name>"; a description row can sit under a row's cells. A row the form can't model is shown as written.
import {
  type JSX,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { GlyphIcon, GripIcon } from "../shell/icons";
import { IconButton } from "../ui/icon-button";
import { SectionHead } from "./section-head";

const KEPT_ROW_NOTE = "Kept as written. Edit it in the Code tab.";

interface RowListProps<T> {
  /** The section's title, the text of its h3. */
  readonly legend: string;
  /** The prefix of the `data-field` of the row's fields: `inputs` for `inputs.0.name`. */
  readonly section: string;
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
  /** Puts the row at `from` at index `to`, once per move; left out where the order doesn't matter. */
  readonly onMove?: (from: number, to: number) => void;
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
  section,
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
  const host = useRef<HTMLElement>(null);
  const [announcement, setAnnouncement] = useState("");
  // the field that had the focus before a move, as a name for the new index; focused once the rows have changed
  const refocus = useRef<string | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the rows have been replaced after a move
  useEffect(() => {
    const name = refocus.current;
    refocus.current = null;
    if (name !== null)
      host.current
        ?.querySelector<HTMLElement>(`[data-field="${CSS.escape(name)}"]`)
        ?.focus();
  }, [rows]);
  const dragType = `application/x-nfb-row-${section}`;
  const move = (
    from: number,
    to: number,
    name: string,
    focused: string | null,
  ) => {
    if (onMove === undefined || from === to || to < 0 || to >= rows.length)
      return;
    const prefix = `${section}.${from}`;
    refocus.current =
      focused?.startsWith(`${prefix}.`) === true
        ? `${section}.${to}${focused.slice(prefix.length)}`
        : null;
    onMove(from, to);
    setAnnouncement(
      `Moved ${noun} ${name} to position ${to + 1} of ${rows.length}`,
    );
  };
  const onRowKey = (
    event: KeyboardEvent<HTMLElement>,
    i: number,
    name: string,
  ) => {
    if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown"))
      return;
    const target = event.target as HTMLElement;
    // a text area and a combobox keep Alt+Arrow for themselves
    if (target.matches('textarea, [role="combobox"]')) return;
    event.preventDefault();
    move(
      i,
      i + (event.key === "ArrowUp" ? -1 : 1),
      name,
      target.getAttribute("data-field"),
    );
  };
  return (
    <section
      ref={host}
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
            <li
              // rows have no stable identity of their own; the draft is replaced as a whole on every change
              // biome-ignore lint/suspicious/noArrayIndexKey: see above
              key={i}
              className="popup-row"
              data-kept={kept !== null}
            >
              {kept === null ? (
                // the list item can't carry the group: the row's name goes on the grid inside it
                // biome-ignore lint/a11y/useSemanticElements: see above
                <div
                  className={`decl-row decl-${layout}`}
                  role="group"
                  aria-label={name}
                  onKeyDown={
                    kept === null && onMove
                      ? (event) => onRowKey(event, i, own || String(i + 1))
                      : undefined
                  }
                  onDragOver={
                    kept === null && onMove
                      ? (event) => {
                          if (!event.dataTransfer.types.includes(dragType))
                            return;
                          event.preventDefault();
                          event.dataTransfer.dropEffect = "move";
                        }
                      : undefined
                  }
                  onDrop={
                    kept === null && onMove
                      ? (event) => {
                          const raw = event.dataTransfer.getData(dragType);
                          if (raw === "") return;
                          event.preventDefault();
                          move(
                            Number(raw),
                            i,
                            label(rows[Number(raw)] as T, Number(raw)) ||
                              String(Number(raw) + 1),
                            null,
                          );
                        }
                      : undefined
                  }
                >
                  {onMove ? (
                    // the grip drags; the keyboard way is Alt+Up and Alt+Down on the row
                    // biome-ignore lint/a11y/noStaticElementInteractions: a drag source has no keyboard equivalent of its own
                    <span
                      className="grip"
                      aria-hidden="true"
                      draggable
                      onDragStart={(event) => {
                        event.dataTransfer.setData(dragType, String(i));
                        event.dataTransfer.effectAllowed = "move";
                        const li = event.currentTarget.closest("li");
                        if (li) event.dataTransfer.setDragImage?.(li, 0, 0);
                      }}
                    >
                      <GripIcon />
                    </span>
                  ) : (
                    <span className="grip" aria-hidden="true" />
                  )}
                  <div className="decl-cells">{render(row, i)}</div>
                  <span className="popup-row-actions">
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
                </div>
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
      <div className="visually-hidden" aria-live="polite">
        {announcement}
      </div>
    </section>
  );
}
