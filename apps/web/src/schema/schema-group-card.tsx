// One group of the schema form (F-602, FI-10): its title and description, its params, and Add parameter. The header drags
// to reorder groups; a drop on the list appends the dragged param. The ungrouped params are a card with no group controls.
import type { SchemaGroupRow, SchemaParamRow } from "@nf-builder/engine";
import { type JSX, useEffect, useRef, useState } from "react";
import { GripIcon, MoreIcon, PencilIcon } from "../shell/icons";
import { AddButton } from "../ui/add-button";
import type { MenuAction } from "../ui/context-menu";
import { IconButton } from "../ui/icon-button";
import { MenuButton } from "../ui/menu-button";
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

/** Add parameter, or Add column in a samplesheet schema's rows mode (F-603): a button that opens an inline name field. */
export function AddParam({
  home,
  ctx,
}: {
  readonly home: RowHome;
  readonly ctx: SchemaCtx;
}): JSX.Element {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const closed = useRef(false);
  const noun = ctx.mode === "rows" ? "column" : "parameter";
  useEffect(() => {
    if (open) input.current?.focus();
    else if (closed.current) {
      closed.current = false;
      button.current?.focus();
    }
  }, [open]);
  const close = (): void => {
    closed.current = true;
    setOpen(false);
    setName("");
    setMessage(null);
  };
  if (!open)
    return (
      <div className="schema-add">
        <AddButton
          ref={button}
          label={`Add ${noun}`}
          disabled={!ctx.editable}
          onClick={() => setOpen(true)}
        />
      </div>
    );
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
        close();
        ctx.onApply(addRow(ctx.form, home, newRow(wanted)), `Added ${wanted}`);
        ctx.onSelect(wanted);
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        close();
      }}
    >
      <input
        ref={input}
        type="text"
        aria-label={`New ${noun} name`}
        placeholder={`New ${noun} name`}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <button className="btn btn-secondary btn-sm" type="submit">
        Add
      </button>
      <button className="btn btn-ghost btn-sm" type="button" onClick={close}>
        Cancel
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
  const title = group.title || group.key;
  const [editing, setEditing] = useState(false);
  const items: MenuAction[] = [
    {
      id: "move-up",
      label: "Move up",
      group: "move",
      disabled: index === 0 ? "Already first" : null,
      run: () =>
        ctx.onApply(
          moveGroup(ctx.form, index, index - 1),
          `Moved the group ${title} up`,
        ),
    },
    {
      id: "move-down",
      label: "Move down",
      group: "move",
      disabled: index === last ? "Already last" : null,
      run: () =>
        ctx.onApply(
          moveGroup(ctx.form, index, index + 1),
          `Moved the group ${title} down`,
        ),
    },
    {
      id: "remove-group",
      label: "Remove group",
      group: "remove",
      icon: "trash",
      danger: true,
      removes: true,
      disabled:
        group.params.length > 0 ? "Move or remove its parameters first." : null,
      run: () =>
        ctx.onApply(
          removeGroup(ctx.form, group.key),
          `Removed the group ${title}`,
        ),
    },
  ];
  // after Remove group, focus goes to the toolbar's Add group
  const afterRemove = (): HTMLElement | null =>
    document.querySelector<HTMLElement>("[data-add-group]");
  return (
    <section
      className="schema-group card"
      aria-label={title}
      data-group={group.key}
    >
      {/* biome-ignore lint/a11y/noStaticElementInteractions: a drop target has no keyboard equivalent; the More menu is the one */}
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
            `Moved the group ${title}`,
          );
        }}
      >
        {ctx.editable ? (
          // biome-ignore lint/a11y/noStaticElementInteractions: a drag source has no keyboard equivalent; the More menu is the one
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
            <GripIcon />
          </span>
        ) : null}
        <div className="schema-group-title">
          <h3>{title}</h3>
          {group.description === "" ? null : (
            <p className="hint">{group.description}</p>
          )}
        </div>
        {ctx.editable ? (
          <>
            <IconButton
              size="sm"
              label={`Edit group ${title}`}
              icon={<PencilIcon />}
              aria-expanded={editing}
              onClick={() => setEditing(!editing)}
            />
            <MenuButton
              label={`More for group ${title}`}
              icon={<MoreIcon />}
              menuLabel={`Actions for group ${title}`}
              items={items}
              fallbackFocus={afterRemove}
            />
          </>
        ) : null}
      </header>
      {editing && ctx.editable ? (
        <div className="schema-group-edit">
          <CommitField
            label="Title"
            ariaLabel="Group title"
            value={group.title}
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
            label="Description"
            ariaLabel="Group description"
            value={group.description}
            onCommit={(draft) =>
              ctx.onApply(
                updateGroup(ctx.form, group.key, { description: draft }),
                `Described the group ${group.title}`,
              )
            }
          />
        </div>
      ) : null}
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
      className="schema-group card"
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
