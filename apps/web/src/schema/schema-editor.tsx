// The schema builder's form (F-602, FI-10 to FI-12): the params the schema lacks, then the groups with their params, and
// the status line. The view is the engine's; every change goes out as the next whole form (AR-31).
import {
  type SchemaForm,
  type SchemaView,
  schemaSummary,
} from "@nf-builder/engine";
import type { JSX } from "react";
import { canvasStore } from "../canvas/canvas-store";
import { GlyphIcon } from "../shell/icons";
import { ColumnsTable } from "./schema-columns-table";
import type { SchemaCtx } from "./schema-ctx";
import { SchemaGroupCard, UngroupedCard } from "./schema-group-card";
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
import { useInlineAdd } from "./use-inline-add";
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

/** Add group: a button that opens an inline title field (Enter adds, Escape closes and returns focus). */
function AddGroup({ ctx }: { readonly ctx: SchemaCtx }): JSX.Element {
  const add = useInlineAdd();
  const { open, text: title, setText: setTitle, button, input, close } = add;
  if (!open)
    return (
      <button
        ref={button}
        type="button"
        className="btn btn-secondary"
        data-add-group
        disabled={!ctx.editable}
        onClick={add.start}
      >
        <GlyphIcon name="plus" />
        Add group
      </button>
    );
  return (
    <form
      className="schema-add-group"
      onSubmit={(e) => {
        e.preventDefault();
        if (title.trim() === "") return;
        ctx.onApply(
          addGroup(ctx.form, title),
          `Added the group ${title.trim()}`,
        );
        close();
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
        aria-label="New group title"
        placeholder="New group title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <button className="btn btn-secondary" type="submit">
        Add
      </button>
      <button className="btn btn-ghost" type="button" onClick={close}>
        Cancel
      </button>
    </form>
  );
}

const counted = (n: number, noun: string): string =>
  `${n} ${noun}${n === 1 ? "" : "s"}`;

/** Above the parameter groups: how many there are, and Add group. */
function Toolbar({
  view,
  ctx,
}: {
  readonly view: SchemaView;
  readonly ctx: SchemaCtx;
}): JSX.Element | null {
  const summary = schemaSummary(view);
  if (summary === null) return null;
  return (
    <div className="schema-toolbar">
      <p className="schema-count">
        {`${counted(summary.entries, "parameter")} in ${counted(summary.groups, "group")}. Drag rows to reorder them.`}
      </p>
      <AddGroup ctx={ctx} />
    </div>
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
    meta: view.meta,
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
      {rowsMode ? null : <Toolbar view={view} ctx={ctx} />}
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
      {rowsMode ? <ColumnsTable ctx={ctx} /> : null}
      {rowsMode
        ? null
        : form.groups.map((g, i) => (
            <SchemaGroupCard key={g.key} group={g} index={i} ctx={ctx} />
          ))}
      {rowsMode || form.ungrouped.length === 0 ? null : (
        <UngroupedCard rows={form.ungrouped} ctx={ctx} />
      )}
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
