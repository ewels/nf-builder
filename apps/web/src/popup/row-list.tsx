// A list of rows in the edit popup's Configure form (F-303, F-711, UX-41, ADR 0103): a section with an h3 head and its Add
// button, an optional column header row, a row per item with a grip (where order matters), the form's cells, and an × button
// named "Remove <name>"; a description row can sit under a row's cells. A row the form can't model is shown as written.
import {
  type DragEvent,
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
import { focusField } from "./form-fields";
import { SectionHead } from "./section-head";

const KEPT_ROW_NOTE = "Kept as written. Edit it in the Code tab.";

/** A row the form can't model, shown as the code it is with the note that says where to edit it. */
export function KeptRow({ text }: { readonly text: string }): JSX.Element {
  return (
    <div className="popup-kept decl-kept">
      <code>{text}</code>
      <span className="popup-note">{KEPT_ROW_NOTE}</span>
    </div>
  );
}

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
  /** The column headers, one per cell; not shown while every row is kept as code. */
  readonly head?: readonly string[];
  /** The widths of the cells: two equal columns, a key in a 132 px column, a name in a 140 px column, a qualifier line, or one. */
  readonly layout?:
    | "pair"
    | "keyed"
    | "output"
    | "qualified"
    | "single"
    | "triple";
  readonly onRemove: (index: number) => void;
  /** Delivers the rows in their new order, once per move; left out where the order doesn't matter. */
  readonly onMove?: (rows: T[]) => void;
  /** Appends a new row; left out where rows can't be added in the form (the output block, F-305). */
  readonly onAdd?: () => void;
  /** A second Add button (Add record). */
  readonly extraAdd?: { readonly label: string; readonly onAdd: () => void };
  /** The section's `data-field`, so a refusal about the section as a whole (a removed take still read) can mark and focus it (F-316). */
  readonly field?: string;
  /** The message of such a refusal. */
  readonly problem?: ReactNode;
}

/** `rows` with the row at `from` taken out and put at index `to`. */
function movedTo<T>(rows: readonly T[], from: number, to: number): T[] {
  const next = [...rows];
  const [row] = next.splice(from, 1);
  if (row !== undefined) next.splice(to, 0, row);
  return next;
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
  extraAdd,
  field,
  problem,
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
    if (name !== null) focusField(host.current, name);
  }, [rows]);
  const dragType = `application/x-nfb-row-${section}`;
  /** What the buttons and the announcement call a row: its name, or its position. */
  const shortName = (row: T, i: number) => label(row, i) || String(i + 1);
  const move = (from: number, to: number, focused: string | null) => {
    const moving = rows[from];
    if (
      onMove === undefined ||
      moving === undefined ||
      from === to ||
      to < 0 ||
      to >= rows.length
    )
      return;
    const prefix = `${section}.${from}`;
    refocus.current = focused?.startsWith(`${prefix}.`)
      ? `${section}.${to}${focused.slice(prefix.length)}`
      : null;
    onMove(movedTo(rows, from, to));
    setAnnouncement(
      `Moved ${noun} ${shortName(moving, from)} to position ${to + 1} of ${rows.length}`,
    );
  };
  /** The handlers of a row that can be moved: Alt+Up and Alt+Down on the row, and a drop on it. */
  const dropTarget = (i: number) => ({
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (
        !event.altKey ||
        (event.key !== "ArrowUp" && event.key !== "ArrowDown")
      )
        return;
      const target = event.target as HTMLElement;
      // a text area and a combobox keep Alt+Arrow for themselves
      if (target.matches('textarea, [role="combobox"]')) return;
      event.preventDefault();
      move(
        i,
        i + (event.key === "ArrowUp" ? -1 : 1),
        target.getAttribute("data-field"),
      );
    },
    onDragOver: (event: DragEvent<HTMLElement>) => {
      if (!event.dataTransfer.types.includes(dragType)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
    },
    onDrop: (event: DragEvent<HTMLElement>) => {
      const raw = event.dataTransfer.getData(dragType);
      if (raw === "") return;
      event.preventDefault();
      move(Number(raw), i, null);
    },
  });
  const grid = `decl-row decl-${layout}${onMove ? "" : " decl-nogrip"}`;
  const allKept = code !== undefined && rows.every((r) => code(r) !== null);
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
        addLabel={`Add ${noun}`}
        onAdd={onAdd}
        extra={extraAdd}
      />
      {problem}
      {head && !allKept ? (
        <div className={`${grid} decl-head`}>
          {onMove ? <span /> : null}
          <div className="decl-cells">
            {head.map((h) => (
              <span key={h}>{h}</span>
            ))}
          </div>
          <span className="decl-end" />
        </div>
      ) : null}
      <ul className="popup-rows">
        {rows.map((row, i) => {
          const kept = code?.(row) ?? null;
          const own = label(row, i);
          return (
            // rows have no stable identity of their own; the draft is replaced as a whole on every change
            // biome-ignore lint/suspicious/noArrayIndexKey: see above
            <li key={i}>
              {kept === null ? (
                // the list item can't carry the group: the row's name goes on the grid inside it
                // biome-ignore lint/a11y/useSemanticElements: see above
                <div
                  className={grid}
                  role="group"
                  aria-label={`${noun} ${own || i + 1}`}
                  {...(onMove ? dropTarget(i) : {})}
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
                  ) : null}
                  <div className="decl-cells">{render(row, i)}</div>
                  <span className="popup-row-actions">
                    <IconButton
                      label={`Remove ${own || `${noun} ${i + 1}`}`}
                      tooltip={`Remove ${noun} ${own || i + 1}`}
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
                <KeptRow text={kept} />
              )}
            </li>
          );
        })}
      </ul>
      <div className="visually-hidden" aria-live="polite">
        {announcement}
      </div>
    </section>
  );
}
