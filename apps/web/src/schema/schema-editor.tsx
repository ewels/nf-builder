// The schema builder's form (F-602, FI-10 to FI-12): the params the schema lacks, then the groups with their params, and
// the status line. The view is the engine's; every change goes out as the next whole form (AR-31).
import type { SchemaForm, SchemaView } from "@nf-builder/engine";
import { type JSX, useState } from "react";
import { canvasStore } from "../canvas/canvas-store";
import type { SchemaCtx } from "./schema-ctx";
import {
  SchemaGroupCard,
  Rows as SchemaRows,
  UngroupedCard,
} from "./schema-group-card";
import { SchemaOffers } from "./schema-offers";
import {
  addGroup,
  addRow,
  allRows,
  columnsAsForm,
  newRow,
  type RowHome,
} from "./schema-ops";
import { useSchema } from "./schema-store";
import "./schema.css";

export const INVALID_JSON_BANNER =
  "This file isn't valid JSON. Fix it in Code; the form is read-only until then.";
export const NOT_OBJECT_BANNER =
  "This file isn't a JSON object. Fix it in Code; the form is read-only until then.";

export const NOT_ARRAY_BANNER =
  "This file isn't a samplesheet schema: nf-schema reads one as an array of rows (`type: array` with `items`). Fix it in Code; the form is read-only until then.";

/** What the form can change; without it every field is read-only. */
export interface SchemaEdit {
  readonly apply: (form: SchemaForm, label: string) => unknown;
  readonly addOffer: (name: string, home: RowHome) => unknown;
}

function AddGroup({ ctx }: { readonly ctx: SchemaCtx }): JSX.Element {
  const [title, setTitle] = useState("");
  return (
    <form
      className="schema-toolbar"
      onSubmit={(e) => {
        e.preventDefault();
        if (title.trim() === "") return;
        ctx.onApply(
          addGroup(ctx.form, title),
          `Added the group ${title.trim()}`,
        );
        setTitle("");
      }}
    >
      <input
        type="text"
        aria-label="New group title"
        placeholder="New group title"
        value={title}
        disabled={!ctx.editable}
        onChange={(e) => setTitle(e.target.value)}
      />
      <button type="submit" disabled={!ctx.editable}>
        Add group
      </button>
    </form>
  );
}

/** The one card of a samplesheet schema's columns, with Add column (F-603, FI-13). */
function ColumnsCard({ ctx }: { readonly ctx: SchemaCtx }): JSX.Element {
  const [name, setName] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const rows = allRows(ctx.form);
  return (
    <section className="schema-group" aria-label="Columns" data-group="columns">
      <header className="schema-group-head">
        <h3>Columns</h3>
      </header>
      <SchemaRows rows={rows} home="columns" ctx={ctx} />
      <form
        className="schema-add"
        onSubmit={(e) => {
          e.preventDefault();
          const wanted = name.trim();
          if (wanted === "") return setMessage("Type a name for the column.");
          if (rows.some((r) => r.name === wanted))
            return setMessage(`${wanted} is already a column.`);
          setMessage(null);
          setName("");
          ctx.onApply(
            addRow(ctx.form, "columns", newRow(wanted)),
            `Added column ${wanted}`,
          );
          ctx.onSelect(wanted);
        }}
      >
        <input
          type="text"
          aria-label="New column name"
          placeholder="New column name"
          value={name}
          disabled={!ctx.editable}
          onChange={(e) => setName(e.target.value)}
        />
        <button type="submit" disabled={!ctx.editable}>
          Add column
        </button>
        {message === null ? null : (
          <span className="schema-field-error" role="alert">
            {message}
          </span>
        )}
      </form>
    </section>
  );
}

export function SchemaEditorView({
  view,
  selected,
  expanded,
  focus = null,
  notice = null,
  edit,
  onSelect,
  onToggle,
  onFocused = () => {},
  onOpenSheet = () => {},
}: {
  readonly view: SchemaView;
  readonly selected: string | null;
  readonly expanded: readonly string[];
  readonly focus?: SchemaCtx["focus"];
  readonly notice?: string | null;
  readonly edit?: SchemaEdit;
  readonly onSelect: (name: string | null) => void;
  readonly onToggle: (name: string) => void;
  readonly onFocused?: () => void;
  readonly onOpenSheet?: (path: string) => void;
}): JSX.Element {
  const rowsMode = view.mode === "rows";
  const form = rowsMode
    ? view.rows === null
      ? null
      : columnsAsForm(view.rows)
    : view.form;
  const banner =
    view.status === "invalid-json"
      ? INVALID_JSON_BANNER
      : view.status === "not-object"
        ? NOT_OBJECT_BANNER
        : view.status === "not-array"
          ? NOT_ARRAY_BANNER
          : null;
  if (form === null)
    return (
      <div className="schema-editor" data-editable="false">
        {banner === null ? null : (
          <p className="schema-banner" role="note">
            {banner}
          </p>
        )}
      </div>
    );
  const editable =
    edit !== undefined &&
    view.status !== "invalid-json" &&
    view.status !== "not-object" &&
    view.status !== "not-array";
  const ctx: SchemaCtx = {
    mode: view.mode,
    samplesheets: view.samplesheets,
    onOpenSheet,
    form,
    editable,
    selected,
    expanded,
    focus,
    badges: (name) => {
      const at = view.ranges[name];
      return at === undefined
        ? []
        : view.diagnostics.filter(
            (d) => d.range.start >= at.start && d.range.end <= at.end,
          );
    },
    onSelect,
    onToggle,
    onApply: (next, label) => void edit?.apply(next, label),
    onFocused,
  };
  return (
    <div className="schema-editor" data-editable={editable}>
      <p className="schema-notice" role="status">
        {notice}
      </p>
      {rowsMode ? (
        <p className="schema-link" data-link={view.link?.param ?? ""}>
          {view.link?.record
            ? `Matches record ${view.link.record} (${view.link.recordPath}) through params.${view.link.param}`
            : "No record type matches this samplesheet schema."}
        </p>
      ) : null}
      <SchemaOffers
        offers={view.offers}
        form={form}
        disabled={!editable}
        rows={rowsMode}
        onAdd={(name, home) => void edit?.addOffer(name, home)}
      />
      {rowsMode ? <ColumnsCard ctx={ctx} /> : null}
      {rowsMode
        ? null
        : form.groups.map((g, i) => (
            <SchemaGroupCard key={g.key} group={g} index={i} ctx={ctx} />
          ))}
      {rowsMode || form.ungrouped.length === 0 ? null : (
        <UngroupedCard rows={form.ungrouped} ctx={ctx} />
      )}
      {rowsMode ? null : <AddGroup ctx={ctx} />}
    </div>
  );
}

export default function SchemaEditor({
  path,
}: {
  readonly path: string;
}): JSX.Element {
  const tab = useSchema((s) => s.tabs[path]);
  const store = useSchema((s) => s);
  if (tab?.view == null)
    return (
      <p className="muted" role="status">
        {tab?.status === "failed"
          ? (tab.message ?? "The schema couldn't be read.")
          : "Loading the schema…"}
      </p>
    );
  return (
    <SchemaEditorView
      view={tab.view}
      selected={tab.selected}
      expanded={tab.expanded}
      focus={tab.focus}
      notice={tab.notice}
      edit={{
        apply: (form, label) => store.apply(path, form, label),
        addOffer: (name, home) =>
          tab.view?.mode === "rows"
            ? store.addColumnOffer(path, name)
            : store.addOffer(path, name, home),
      }}
      onSelect={(name) => store.select(path, name)}
      onToggle={(name) => store.toggle(path, name)}
      onFocused={() => store.clearFocus(path)}
      onOpenSheet={(sheet) => void canvasStore.getState().openPath(sheet)}
    />
  );
}
