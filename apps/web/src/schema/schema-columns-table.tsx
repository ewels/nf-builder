// A samplesheet schema's columns as a table (F-603, F-715, FI-13): Column, Type, Format, Meta and Required, with a More
// menu per row and Add column under it. One `tbody` per column holds its row and, when open, its editor. Meta is
// nf-schema's `meta` names, shown read-only (ADR 0096, ADR 0109). The page is not a grid (ADR 0103).
import type { SamplesheetColumn } from "@nf-builder/engine";
import type { JSX } from "react";
import { PARAM_DRAG, type SchemaCtx } from "./schema-ctx";
import { insertionIndex, moveParam, type RowSpot } from "./schema-drag";
import { AddParam } from "./schema-group-card";
import { allRows } from "./schema-ops";
import { SchemaParamEditor } from "./schema-param-editor";
import { RowBadges, RowGrip, RowMore, RowToggle } from "./schema-param-row";

const COLUMNS = 7;

/** The Format cell: the allowed values when there are some, else the format. */
const formatCell = (column: SamplesheetColumn): string =>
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
  return (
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
          {ctx.editable ? <RowGrip name={column.name} spot={spot} /> : null}
        </td>
        <td data-col="name">
          <div className="schema-col-name">
            <RowToggle name={column.name} open={open} ctx={ctx} />
            <span className="mono">{column.name}</span>
            <RowBadges badges={badges} />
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
            <RowMore
              row={column}
              home="columns"
              index={index}
              count={count}
              ctx={ctx}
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
