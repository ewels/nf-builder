// One param of the schema form (F-602, F-715, FI-10): a head of fixed columns (grip, chevron, name, type, description,
// default, More) and its editor when open. A row drags by its grip: a drop on a row puts the dragged row before it.
// The More menu is the keyboard path to every move and to Remove (UX-70).
import type { Diagnostic, SchemaParamRow } from "@nf-builder/engine";
import type { JSX } from "react";
import { ChevronIcon, GripIcon } from "../shell/icons";
import type { MenuAction } from "../ui/context-menu";
import { IconButton } from "../ui/icon-button";
import { MenuButton } from "../ui/menu-button";
import { PARAM_DRAG, type SchemaCtx, UNGROUPED_TITLE } from "./schema-ctx";
import { insertionIndex, moveParam, type RowSpot } from "./schema-drag";
import { defaultText } from "./schema-fields";
import { type RowHome, removeRow } from "./schema-ops";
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

/** Move up, Move down, Move to each other group, then Remove: the menu of a param row (or a column, which has no groups). */
export function rowMenu(
  row: SchemaParamRow,
  home: RowHome,
  index: number,
  count: number,
  ctx: SchemaCtx,
): MenuAction[] {
  const spot: RowSpot = { group: home, index };
  const move = (to: RowSpot, label: string): void =>
    ctx.onApply(moveParam(ctx.form, spot, to), label);
  const homes: { key: RowHome; title: string }[] =
    ctx.mode === "rows"
      ? []
      : [
          ...ctx.form.groups.map((g) => ({
            key: g.key as RowHome,
            title: g.title || g.key,
          })),
          { key: null, title: UNGROUPED_TITLE },
        ];
  return [
    {
      id: "move-up",
      label: "Move up",
      group: "move",
      disabled: index === 0 ? "Already first" : null,
      run: () =>
        move({ group: home, index: index - 1 }, `Moved ${row.name} up`),
    },
    {
      id: "move-down",
      label: "Move down",
      group: "move",
      disabled: index === count - 1 ? "Already last" : null,
      run: () =>
        move({ group: home, index: index + 1 }, `Moved ${row.name} down`),
    },
    ...homes
      .filter((h) => h.key !== home)
      .map((h) => ({
        id: `move-to:${h.key ?? ""}`,
        label: `Move to ${h.title}`,
        group: "to",
        run: () => {
          const target =
            h.key === null
              ? ctx.form.ungrouped
              : (ctx.form.groups.find((g) => g.key === h.key)?.params ?? []);
          move(
            { group: h.key, index: target.length },
            `Moved ${row.name} to ${h.title}`,
          );
        },
      })),
    {
      id: "remove",
      label: "Remove",
      group: "remove",
      icon: "trash" as const,
      danger: true,
      removes: true,
      run: () =>
        ctx.onApply(removeRow(ctx.form, row.name), `Removed ${row.name}`),
    },
  ];
}

/** The grip a row drags by (editable forms only): the grip drags, not the row, so an open editor keeps its text selection. */
export function RowGrip({
  name,
  spot,
}: {
  readonly name: string;
  readonly spot: RowSpot;
}): JSX.Element {
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a drag source has no keyboard equivalent; the More menu is the one
    <span
      className="schema-handle"
      draggable
      title="Drag to move"
      data-handle={name}
      onDragStart={(e) => {
        e.dataTransfer.setData(PARAM_DRAG, JSON.stringify(spot));
        e.dataTransfer.effectAllowed = "move";
      }}
    >
      <GripIcon />
    </span>
  );
}

/** The chevron that opens a row's editor: select when closed, toggle when open. */
export function RowToggle({
  name,
  open,
  ctx,
}: {
  readonly name: string;
  readonly open: boolean;
  readonly ctx: SchemaCtx;
}): JSX.Element {
  return (
    <IconButton
      size="sm"
      className="schema-row-toggle"
      label={`Details of ${name}`}
      icon={<ChevronIcon direction={open ? "down" : "right"} />}
      aria-expanded={open}
      onClick={() => (open ? ctx.onToggle(name) : ctx.onSelect(name))}
    />
  );
}

/** The schema file's findings on a row's entry, as small badges with the full message as the tooltip. */
export function RowBadges({
  badges,
}: {
  readonly badges: readonly Diagnostic[];
}): JSX.Element {
  return (
    <>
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
    </>
  );
}

/** The row's More menu. After Remove, focus goes to the next row's More button, else the group's Add button. */
export function RowMore({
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
  const afterRemove = (): HTMLElement | null => {
    const at = document.querySelector(`[data-param="${CSS.escape(row.name)}"]`);
    return (
      at?.nextElementSibling?.querySelector<HTMLElement>(
        '[aria-haspopup="menu"]',
      ) ??
      at?.closest("[data-group]")?.querySelector<HTMLElement>(".btn-add") ??
      null
    );
  };
  return (
    <MenuButton
      label={`More for ${row.name}`}
      menuLabel={`Actions for ${row.name}`}
      items={rowMenu(row, home, index, count, ctx)}
      fallbackFocus={afterRemove}
    />
  );
}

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
  return (
    <li
      className="schema-row"
      data-param={row.name}
      data-selected={ctx.selected === row.name}
      data-open={open}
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
        {ctx.editable ? <RowGrip name={row.name} spot={spot} /> : <span />}
        <RowToggle name={row.name} open={open} ctx={ctx} />
        <span className="schema-row-name mono">
          <span className="schema-row-label">
            {row.name}
            {row.required ? (
              <>
                <span className="req" aria-hidden="true">
                  *
                </span>
                <span className="visually-hidden"> (required)</span>
              </>
            ) : null}
          </span>
          <RowBadges badges={badges} />
        </span>
        <span className="schema-row-kind">
          <span className="badge badge-neutral schema-row-type">
            {row.type}
          </span>
          {row.hidden ? (
            <span className="badge badge-neutral">hidden</span>
          ) : null}
        </span>
        <span className="schema-row-desc muted">{row.description}</span>
        <span className="schema-row-default mono hint">{defaultText(row)}</span>
        {ctx.editable ? (
          <RowMore
            row={row}
            home={home}
            index={index}
            count={count}
            ctx={ctx}
          />
        ) : (
          <span />
        )}
      </div>
      {open ? <SchemaParamEditor row={row} ctx={ctx} /> : null}
    </li>
  );
}
