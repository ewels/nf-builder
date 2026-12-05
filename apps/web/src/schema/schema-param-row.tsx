// One param of the schema form (F-602, FI-10): its summary line with the badges, the Move buttons, and its editor when
// open. A row drags by its handle-less body: a drop on a row puts the dragged row before it.
import type { Diagnostic, SchemaParamRow } from "@nf-builder/engine";
import type { JSX } from "react";
import { ChevronIcon } from "../shell/icons";
import { IconButton } from "../ui/icon-button";
import { Select } from "../ui/select";
import { PARAM_DRAG, type SchemaCtx, UNGROUPED_TITLE } from "./schema-ctx";
import { insertionIndex, moveParam, type RowSpot } from "./schema-drag";
import { homeOf, type RowHome } from "./schema-ops";
import { SchemaParamEditor } from "./schema-param-editor";

const BADGE: Record<string, string> = {
  "schema-extra-param": "Not in the params block",
  "schema-default": "Default doesn't fit",
  "schema-duplicate": "Duplicate",
  "schema-invalid": "Invalid",
  "samplesheet-extra-column": "Not in the record",
  "samplesheet-not-array": "Not an array",
};

/** A short label for a diagnostic on an entry; the full message is its tooltip. */
export const badgeLabel = (d: Diagnostic): string => BADGE[d.code] ?? "Problem";

export function SchemaParamRowView({
  row,
  home,
  index,
  count,
  ctx,
}: {
  readonly row: SchemaParamRow;
  readonly home: RowHome;
  readonly index: number;
  readonly count: number;
  readonly ctx: SchemaCtx;
}): JSX.Element {
  const open = ctx.expanded.includes(row.name);
  const badges = ctx.badges(row.name);
  const spot: RowSpot = { group: home, index };
  const move = (to: RowSpot, label: string): void =>
    ctx.onApply(moveParam(ctx.form, spot, to), label);
  return (
    <li
      className="schema-row"
      data-param={row.name}
      data-selected={ctx.selected === row.name}
      onDragOver={(e) => {
        if (!ctx.editable || !e.dataTransfer.types.includes(PARAM_DRAG)) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = "move";
      }}
      onDrop={(e) => {
        const raw = e.dataTransfer.getData(PARAM_DRAG);
        if (!ctx.editable || raw === "") return;
        e.preventDefault();
        e.stopPropagation();
        const from = JSON.parse(raw) as RowSpot;
        const to = {
          group: home,
          index: insertionIndex(from.group === home ? from.index : null, index),
        };
        ctx.onApply(moveParam(ctx.form, from, to), `Moved ${row.name}`);
      }}
    >
      <div className="schema-row-head">
        {ctx.editable ? (
          // the handle drags, not the row, so the fields in an open editor keep their text selection
          // biome-ignore lint/a11y/noStaticElementInteractions: a drag source has no keyboard equivalent; the Move buttons are the one
          <span
            className="schema-handle"
            draggable
            title="Drag to move"
            data-handle={row.name}
            onDragStart={(e) => {
              e.dataTransfer.setData(PARAM_DRAG, JSON.stringify(spot));
              e.dataTransfer.effectAllowed = "move";
            }}
          >
            <span aria-hidden="true">⠿</span>
          </span>
        ) : null}
        <button
          type="button"
          className="schema-row-toggle"
          aria-expanded={open}
          onClick={() =>
            open ? ctx.onToggle(row.name) : ctx.onSelect(row.name)
          }
        >
          {row.name}
        </button>
        <span className="schema-row-type">{row.type}</span>
        {row.required ? <span className="schema-tag">required</span> : null}
        {row.hidden ? <span className="schema-tag">hidden</span> : null}
        {ctx.samplesheets[row.name] === undefined ? null : (
          <span
            className="schema-sheet"
            data-sheet={ctx.samplesheets[row.name]}
          >
            Samplesheet schema: {ctx.samplesheets[row.name]}{" "}
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              aria-label={`Open ${ctx.samplesheets[row.name]}`}
              onClick={() =>
                ctx.onOpenSheet(ctx.samplesheets[row.name] as string)
              }
            >
              Open
            </button>
          </span>
        )}
        {badges.map((d) => (
          <span
            key={`${d.code}:${d.range.start}`}
            className="schema-badge"
            data-severity={d.severity}
            role="note"
            title={d.message}
          >
            {badgeLabel(d)}
          </span>
        ))}
        {ctx.editable ? (
          <span className="schema-moves">
            <IconButton
              size="sm"
              label={`Move ${row.name} up`}
              icon={<ChevronIcon direction="up" />}
              disabled={index === 0}
              onClick={() =>
                move({ group: home, index: index - 1 }, `Moved ${row.name} up`)
              }
            />
            <IconButton
              size="sm"
              label={`Move ${row.name} down`}
              icon={<ChevronIcon direction="down" />}
              disabled={index === count - 1}
              onClick={() =>
                move(
                  { group: home, index: index + 1 },
                  `Moved ${row.name} down`,
                )
              }
            />
            {ctx.mode === "rows" ? null : (
              <Select
                className="schema-group-select"
                aria-label={`Move ${row.name} to group`}
                value={homeOf(ctx.form, row.name) ?? ""}
                options={[
                  ...ctx.form.groups.map((g) => ({
                    value: g.key,
                    label: g.title || g.key,
                  })),
                  { value: "", label: UNGROUPED_TITLE },
                ]}
                onChange={(next) => {
                  const to = next === "" ? null : next;
                  if (to === home) return;
                  const target =
                    to === null
                      ? ctx.form.ungrouped
                      : (ctx.form.groups.find((g) => g.key === to)?.params ??
                        []);
                  move(
                    { group: to, index: target.length },
                    `Moved ${row.name} to ${
                      to === null
                        ? UNGROUPED_TITLE.toLowerCase()
                        : (ctx.form.groups.find((g) => g.key === to)?.title ??
                          to)
                    }`,
                  );
                }}
              />
            )}
          </span>
        ) : null}
      </div>
      {open ? <SchemaParamEditor row={row} ctx={ctx} /> : null}
    </li>
  );
}
