// Moving params and groups in the schema form (F-602, FI-10): drag and drop, and the Move buttons, both end here. Pure:
// the form in, the next form out; an impossible move returns the same form.
import type {
  SchemaForm,
  SchemaGroupRow,
  SchemaParamRow,
} from "@nf-builder/engine";
import type { RowHome } from "./schema-ops";

export interface RowSpot {
  /** The group's key, or null for the top-level `properties`. */
  readonly group: RowHome;
  readonly index: number;
}

const rowsOf = (
  form: SchemaForm,
  home: RowHome,
): readonly SchemaParamRow[] | undefined =>
  home === null
    ? form.ungrouped
    : form.groups.find((g) => g.key === home)?.params;

const withRows = (
  form: SchemaForm,
  home: RowHome,
  rows: readonly SchemaParamRow[],
): SchemaForm =>
  home === null
    ? { ...form, ungrouped: rows }
    : {
        ...form,
        groups: form.groups.map((g) =>
          g.key === home ? { ...g, params: rows } : g,
        ),
      };

/**
 * Moves the row at `from` to `to`, where `to.index` is the index it has afterwards. Changing group changes where its
 * `required` entry is kept; the engine writes that.
 */
export function moveParam(
  form: SchemaForm,
  from: RowSpot,
  to: RowSpot,
): SchemaForm {
  const source = rowsOf(form, from.group);
  const row = source?.[from.index];
  if (
    source === undefined ||
    row === undefined ||
    rowsOf(form, to.group) === undefined
  )
    return form;
  if (from.group === to.group && from.index === to.index) return form;
  const without = withRows(
    form,
    from.group,
    source.filter((_, i) => i !== from.index),
  );
  const target = [...(rowsOf(without, to.group) ?? [])];
  target.splice(Math.max(0, Math.min(to.index, target.length)), 0, row);
  return withRows(without, to.group, target);
}

/** Moves the group at `from` to index `to`; its `$defs` entry and its `allOf` ref move with it. */
export function moveGroup(
  form: SchemaForm,
  from: number,
  to: number,
): SchemaForm {
  const group: SchemaGroupRow | undefined = form.groups[from];
  if (group === undefined || to < 0 || to >= form.groups.length || from === to)
    return form;
  const groups = form.groups.filter((_, i) => i !== from);
  groups.splice(to, 0, group);
  return { ...form, groups };
}

/**
 * The index a row ends up at when dropped before the row at `over`. `fromIndex` is its index in that same list, or null
 * when it comes from another one.
 */
export const insertionIndex = (
  fromIndex: number | null,
  over: number,
): number => (fromIndex !== null && fromIndex < over ? over - 1 : over);
