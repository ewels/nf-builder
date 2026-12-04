// Pure changes of the schema form (F-602, FI-10): each takes a form and returns the next one for one `UpdateSchema`. The
// engine decides what the file looks like; none of this touches text (AR-31).
import type {
  SamplesheetColumn,
  SamplesheetForm,
  SchemaForm,
  SchemaGroupRow,
  SchemaParamRow,
} from "@nf-builder/engine";

/** Where a row sits: a group's key, or null for the top-level `properties`. */
export type RowHome = string | null;

export const allRows = (form: SchemaForm): SchemaParamRow[] => [
  ...form.groups.flatMap((g) => g.params),
  ...form.ungrouped,
];

export const findRow = (
  form: SchemaForm,
  name: string,
): SchemaParamRow | undefined => allRows(form).find((r) => r.name === name);

/** The group key a row is in, null for an ungrouped row, undefined for a name the form lacks. */
export function homeOf(form: SchemaForm, name: string): RowHome | undefined {
  for (const g of form.groups)
    if (g.params.some((p) => p.name === name)) return g.key;
  return form.ungrouped.some((p) => p.name === name) ? null : undefined;
}

const mapRows = (
  form: SchemaForm,
  fn: (rows: readonly SchemaParamRow[]) => readonly SchemaParamRow[],
): SchemaForm => ({
  groups: form.groups.map((g) => ({ ...g, params: fn(g.params) })),
  ungrouped: fn(form.ungrouped),
});

export const updateRow = (
  form: SchemaForm,
  name: string,
  patch: Partial<SamplesheetColumn>,
): SchemaForm =>
  mapRows(form, (rows) =>
    rows.map((r) => (r.name === name ? { ...r, ...patch } : r)),
  );

export const removeRow = (form: SchemaForm, name: string): SchemaForm =>
  mapRows(form, (rows) => rows.filter((r) => r.name !== name));

/** A row with nothing set, for a name the user typed. */
export const newRow = (name: string): SchemaParamRow => ({
  origin: null,
  name,
  type: "string",
  default: null,
  description: "",
  helpText: "",
  enum: null,
  pattern: "",
  format: "",
  required: false,
  hidden: false,
  editable: true,
});

/** Appends `row` to a group, or to the ungrouped rows for a null or unknown key. */
export function addRow(
  form: SchemaForm,
  home: RowHome,
  row: SchemaParamRow,
): SchemaForm {
  if (home === null || !form.groups.some((g) => g.key === home))
    return { ...form, ungrouped: [...form.ungrouped, row] };
  return {
    ...form,
    groups: form.groups.map((g) =>
      g.key === home ? { ...g, params: [...g.params, row] } : g,
    ),
  };
}

/** `base`, or `base_2`, `base_3`, … when the form already has that name. */
export function uniqueName(form: SchemaForm, base: string): string {
  const taken = new Set(allRows(form).map((r) => r.name));
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}_${n}`)) n++;
  return `${base}_${n}`;
}

/** The snake_case key of a group title (open point 14). */
export const keyOfTitle = (title: string): string =>
  title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

export function addGroup(form: SchemaForm, title: string): SchemaForm {
  const base = keyOfTitle(title) || "group";
  const taken = new Set(form.groups.map((g) => g.key));
  let key = base;
  for (let n = 2; taken.has(key); n++) key = `${base}_${n}`;
  const group: SchemaGroupRow = {
    origin: null,
    key,
    title: title.trim(),
    description: "",
    params: [],
  };
  return { ...form, groups: [...form.groups, group] };
}

export const updateGroup = (
  form: SchemaForm,
  key: string,
  patch: Partial<Pick<SchemaGroupRow, "title" | "description">>,
): SchemaForm => ({
  ...form,
  groups: form.groups.map((g) => (g.key === key ? { ...g, ...patch } : g)),
});

/** Removes a group; only an empty one goes, so no param is dropped by accident. */
export const removeGroup = (form: SchemaForm, key: string): SchemaForm => ({
  ...form,
  groups: form.groups.filter((g) => g.key !== key || g.params.length > 0),
});

/** The renames a form makes: the name each changed row was read as, to its new one. */
export const renamesOf = (form: SchemaForm): ReadonlyMap<string, string> =>
  new Map(
    allRows(form).flatMap((r) =>
      r.origin !== null && r.origin !== r.name
        ? [[r.origin, r.name] as const]
        : [],
    ),
  );

/** The form a new schema file starts from: one group with the params block's params. */
export function formFromOffers(entries: readonly SchemaParamRow[]): SchemaForm {
  if (entries.length === 0) return { groups: [], ungrouped: [] };
  return {
    groups: [
      {
        origin: null,
        key: "parameters",
        title: "Parameters",
        description: "",
        params: entries,
      },
    ],
    ungrouped: [],
  };
}

/** The key of the one group that holds a samplesheet schema's columns in the form the rows editor shares with the params editor (F-603). */
export const COLUMNS_KEY = "columns";

/** A samplesheet schema's columns as one group, so the params editor's rows and moves work on them unchanged. */
export const columnsAsForm = (form: SamplesheetForm): SchemaForm => ({
  groups: [
    {
      origin: COLUMNS_KEY,
      key: COLUMNS_KEY,
      title: "Columns",
      description: "",
      params: form.columns,
    },
  ],
  ungrouped: [],
});

/** The columns of a form made by `columnsAsForm`; a row the editor added gets the column keys it lacks. */
export const columnsOfForm = (form: SchemaForm): SamplesheetForm => ({
  columns: allRows(form).map((r) => ({
    exists: false,
    errorMessage: "",
    ...r,
  })),
});
