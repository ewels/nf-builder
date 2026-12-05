// One group of the schema form (F-602, FI-10): its title and description, its params, and Add parameter. The header drags
// to reorder groups; a drop on the list appends the dragged param. The ungrouped params are a card with no group controls.
import type { SchemaGroupRow, SchemaParamRow } from "@nf-builder/engine";
import { type JSX, useState } from "react";
import { ChevronIcon } from "../shell/icons";
import { IconButton } from "../ui/icon-button";
import { CommitField } from "./commit-field";
import {
  GROUP_DRAG,
  PARAM_DRAG,
  type SchemaCtx,
  UNGROUPED_TITLE,
} from "./schema-ctx";
import {
  insertionIndex,
  moveGroup,
  moveParam,
  type RowSpot,
} from "./schema-drag";
import {
  addRow,
  allRows,
  newRow,
  type RowHome,
  removeGroup,
  updateGroup,
} from "./schema-ops";
import { SchemaParamRowView } from "./schema-param-row";

/** Add parameter, or Add column in a samplesheet schema's rows mode (F-603). */
export function AddParam({
  home,
  ctx,
}: {
  readonly home: RowHome;
  readonly ctx: SchemaCtx;
}): JSX.Element {
  const [name, setName] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const noun = ctx.mode === "rows" ? "column" : "parameter";
  return (
    <form
      className="schema-add"
      onSubmit={(e) => {
        e.preventDefault();
        const wanted = name.trim();
        if (wanted === "") return setMessage(`Type a name for the ${noun}.`);
        if (allRows(ctx.form).some((r) => r.name === wanted))
          return setMessage(
            ctx.mode === "rows"
              ? `${wanted} is already a column.`
              : `${wanted} is already in the schema.`,
          );
        setMessage(null);
        setName("");
        ctx.onApply(addRow(ctx.form, home, newRow(wanted)), `Added ${wanted}`);
        ctx.onSelect(wanted);
      }}
    >
      <input
        type="text"
        aria-label={`New ${noun} name`}
        placeholder={`New ${noun} name`}
        value={name}
        disabled={!ctx.editable}
        onChange={(e) => setName(e.target.value)}
      />
      <button
        className="btn btn-secondary"
        type="submit"
        disabled={!ctx.editable}
      >
        Add {noun}
      </button>
      {message === null ? null : (
        <span className="schema-field-error" role="alert">
          {message}
        </span>
      )}
    </form>
  );
}

export function Rows({
  rows,
  home,
  ctx,
}: {
  readonly rows: readonly SchemaParamRow[];
  readonly home: RowHome;
  readonly ctx: SchemaCtx;
}): JSX.Element {
  return (
    <ul
      className="schema-rows"
      onDragOver={(e) => {
        if (ctx.editable && e.dataTransfer.types.includes(PARAM_DRAG)) {
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
        }
      }}
      onDrop={(e) => {
        const raw = e.dataTransfer.getData(PARAM_DRAG);
        if (!ctx.editable || raw === "") return;
        e.preventDefault();
        const from = JSON.parse(raw) as RowSpot;
        const to = {
          group: home,
          index: from.group === home ? rows.length - 1 : rows.length,
        };
        ctx.onApply(moveParam(ctx.form, from, to), "Moved a parameter");
      }}
    >
      {rows.map((row, i) => (
        <SchemaParamRowView
          key={row.name}
          row={row}
          home={home}
          index={i}
          count={rows.length}
          ctx={ctx}
        />
      ))}
    </ul>
  );
}

export function SchemaGroupCard({
  group,
  index,
  ctx,
}: {
  readonly group: SchemaGroupRow;
  readonly index: number;
  readonly ctx: SchemaCtx;
}): JSX.Element {
  const last = ctx.form.groups.length - 1;
  return (
    <section
      className="schema-group"
      aria-label={group.title || group.key}
      data-group={group.key}
    >
      {/* biome-ignore lint/a11y/noStaticElementInteractions: a drop target has no keyboard equivalent; the Move buttons are the one */}
      <header
        className="schema-group-head"
        onDragOver={(e) => {
          if (ctx.editable && e.dataTransfer.types.includes(GROUP_DRAG))
            e.preventDefault();
        }}
        onDrop={(e) => {
          const raw = e.dataTransfer.getData(GROUP_DRAG);
          if (!ctx.editable || raw === "") return;
          e.preventDefault();
          const from = Number(raw);
          ctx.onApply(
            moveGroup(ctx.form, from, insertionIndex(from, index)),
            `Moved the group ${group.title || group.key}`,
          );
        }}
      >
        {ctx.editable ? (
          // biome-ignore lint/a11y/noStaticElementInteractions: a drag source has no keyboard equivalent; the Move buttons are the one
          <span
            className="schema-handle"
            draggable
            title="Drag to move the group"
            data-group-handle={group.key}
            onDragStart={(e) => {
              e.dataTransfer.setData(GROUP_DRAG, String(index));
              e.dataTransfer.effectAllowed = "move";
            }}
          >
            <span aria-hidden="true">⠿</span>
          </span>
        ) : null}
        <CommitField
          label="Group title"
          value={group.title}
          disabled={!ctx.editable}
          check={(draft) =>
            draft.trim() === "" ? "A group needs a title." : null
          }
          onCommit={(draft) =>
            ctx.onApply(
              updateGroup(ctx.form, group.key, { title: draft.trim() }),
              `Renamed the group ${group.title}`,
            )
          }
        />
        <CommitField
          label="Group description"
          value={group.description}
          disabled={!ctx.editable}
          onCommit={(draft) =>
            ctx.onApply(
              updateGroup(ctx.form, group.key, { description: draft }),
              `Described the group ${group.title}`,
            )
          }
        />
        {ctx.editable ? (
          <span className="schema-moves">
            <IconButton
              size="sm"
              label={`Move group ${group.title || group.key} up`}
              icon={<ChevronIcon direction="up" />}
              disabled={index === 0}
              onClick={() =>
                ctx.onApply(
                  moveGroup(ctx.form, index, index - 1),
                  `Moved the group ${group.title} up`,
                )
              }
            />
            <IconButton
              size="sm"
              label={`Move group ${group.title || group.key} down`}
              icon={<ChevronIcon direction="down" />}
              disabled={index === last}
              onClick={() =>
                ctx.onApply(
                  moveGroup(ctx.form, index, index + 1),
                  `Moved the group ${group.title} down`,
                )
              }
            />
            <button
              className="btn btn-ghost btn-sm"
              type="button"
              disabled={group.params.length > 0}
              title={
                group.params.length > 0
                  ? "Move or remove its parameters first."
                  : undefined
              }
              onClick={() =>
                ctx.onApply(
                  removeGroup(ctx.form, group.key),
                  `Removed the group ${group.title}`,
                )
              }
            >
              Remove group
            </button>
          </span>
        ) : null}
      </header>
      <Rows rows={group.params} home={group.key} ctx={ctx} />
      <AddParam home={group.key} ctx={ctx} />
    </section>
  );
}

/** The top-level `properties`: a card with the rows only. */
export function UngroupedCard({
  rows,
  ctx,
}: {
  readonly rows: readonly SchemaParamRow[];
  readonly ctx: SchemaCtx;
}): JSX.Element {
  return (
    <section
      className="schema-group"
      aria-label={UNGROUPED_TITLE}
      data-group=""
    >
      <header className="schema-group-head">
        <h3>{UNGROUPED_TITLE}</h3>
      </header>
      <Rows rows={rows} home={null} ctx={ctx} />
    </section>
  );
}
