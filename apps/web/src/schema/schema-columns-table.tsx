// A samplesheet schema's columns as a table (F-603, F-715, FI-13): Column, Type, Format, Meta and Required, with a More
// menu per row and Add column under it. One `tbody` per column holds its row and, when open, its editor. Meta is
// nf-schema's `meta` names, shown read-only (ADR 0096, ADR 0109). The page is not a grid (ADR 0103).
import type { SamplesheetColumn } from "@nf-builder/engine";
import type { JSX } from "react";
import { ChevronIcon, GripIcon, MoreIcon } from "../shell/icons";
import { IconButton } from "../ui/icon-button";
import { MenuButton } from "../ui/menu-button";
import { PARAM_DRAG, type SchemaCtx } from "./schema-ctx";
import { insertionIndex, moveParam, type RowSpot } from "./schema-drag";
import { AddParam } from "./schema-group-card";
import { allRows } from "./schema-ops";
import { SchemaParamEditor } from "./schema-param-editor";
import { badgeLabel, rowMenu } from "./schema-param-row";

const COLUMNS = 7;

/** The Format cell: the allowed values when there are some, else the format. */
export const formatCell = (column: SamplesheetColumn): string =>
  column.enum !== null && column.enum.length > 0
    ? `enum: ${column.enum.join(", ")}`
    : column.format;

export function ColumnsTable({
  ctx,
}: {
  readonly ctx: SchemaCtx;
}): JSX.Element {
  const columns = allRows(ctx.form) as SamplesheetColumn[];
  return (
    <section
      className="schema-group card"
      aria-label="Columns"
      data-group="columns"
    >
      <table className="schema-columns">
        <thead>
          <tr>
            <th />
            <th>Column</th>
            <th>Type</th>
            <th>Format</th>
            <th>Meta</th>
            <th>Required</th>
            <th>
              <span className="visually-hidden">Actions</span>
            </th>
          </tr>
        </thead>
        {columns.map((column, index) => (
          <ColumnBody
            key={column.name}
            column={column}
            index={index}
            count={columns.length}
            ctx={ctx}
          />
        ))}
      </table>
      <AddParam home="columns" ctx={ctx} />
    </section>
  );
}

function ColumnBody({
  column,
  index,
  count,
  ctx,
}: {
  readonly column: SamplesheetColumn;
  readonly index: number;
  readonly count: number;
  readonly ctx: SchemaCtx;
}): JSX.Element {
  const open = ctx.expanded.includes(column.name);
  const badges = ctx.badges(column.name);
  const meta = ctx.meta[column.name] ?? [];
  const spot: RowSpot = { group: "columns", index };
  // after Remove, focus goes to the next column's More button, else Add column
  const afterRemove = (): HTMLElement | null => {
    const body = document.querySelector(
      `[data-param="${CSS.escape(column.name)}"]`,
    );
    return (
      body?.nextElementSibling?.querySelector<HTMLElement>(
        '[aria-haspopup="menu"]',
      ) ??
      body?.closest("[data-group]")?.querySelector<HTMLElement>(".btn-add") ??
      null
    );
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a drop target has no keyboard equivalent; the More menu is the one
    <tbody
      data-param={column.name}
      data-selected={ctx.selected === column.name}
      data-open={open}
      onDragOver={(e) => {
        if (!ctx.editable || !e.dataTransfer.types.includes(PARAM_DRAG)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
      }}
      onDrop={(e) => {
        const raw = e.dataTransfer.getData(PARAM_DRAG);
        if (!ctx.editable || raw === "") return;
        e.preventDefault();
        const from = JSON.parse(raw) as RowSpot;
        const to = {
          group: "columns",
          index: insertionIndex(
            from.group === "columns" ? from.index : null,
            index,
          ),
        };
        ctx.onApply(moveParam(ctx.form, from, to), `Moved ${column.name}`);
      }}
    >
      <tr>
        <td className="schema-col-grip" data-col="grip">
          {ctx.editable ? (
            // the grip drags, not the row, so the fields in an open editor keep their text selection
            // biome-ignore lint/a11y/noStaticElementInteractions: a drag source has no keyboard equivalent; the More menu is the one
            <span
              className="schema-handle"
              draggable
              title="Drag to move"
              data-handle={column.name}
              onDragStart={(e) => {
                e.dataTransfer.setData(PARAM_DRAG, JSON.stringify(spot));
                e.dataTransfer.effectAllowed = "move";
              }}
            >
              <GripIcon />
            </span>
          ) : null}
        </td>
        <td data-col="name">
          <div className="schema-col-name">
            <IconButton
              size="sm"
              className="schema-row-toggle"
              label={`Details of ${column.name}`}
              icon={<ChevronIcon direction={open ? "down" : "right"} />}
              aria-expanded={open}
              onClick={() =>
                open ? ctx.onToggle(column.name) : ctx.onSelect(column.name)
              }
            />
            <span className="mono">{column.name}</span>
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
          </div>
        </td>
        <td data-col="type">
          <span className="badge badge-neutral">{column.type}</span>
        </td>
        <td className="mono subtle" data-col="format">
          {formatCell(column)}
        </td>
        <td className="mono subtle" data-col="meta">
          {meta.map((m) => `meta.${m}`).join(", ")}
        </td>
        <td data-col="required">{column.required ? "Yes" : "No"}</td>
        <td className="schema-col-more" data-col="more">
          {ctx.editable ? (
            <MenuButton
              label={`More for ${column.name}`}
              icon={<MoreIcon />}
              menuLabel={`Actions for ${column.name}`}
              items={rowMenu(column, "columns", index, count, ctx)}
              fallbackFocus={afterRemove}
            />
          ) : null}
        </td>
      </tr>
      {open ? (
        <tr>
          <td colSpan={COLUMNS} className="schema-col-editor">
            <SchemaParamEditor row={column} ctx={ctx} />
          </td>
        </tr>
      ) : null}
    </tbody>
  );
}
