// The schema builder's form (F-602, FI-10 to FI-12): the params the schema lacks, then the groups with their params, and
// the status line. The view is the engine's; every change goes out as the next whole form (AR-31).
import {
  type SchemaForm,
  type SchemaView,
  schemaSwitch,
} from "@nf-builder/engine";
import { type JSX, useEffect, useId, useRef, useState } from "react";
import { canvasStore } from "../canvas/canvas-store";
import { GlyphIcon } from "../shell/icons";
import { Segmented } from "../ui/segmented";
import type { SchemaCtx } from "./schema-ctx";
import {
  AddParam,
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

/** Add group: a button that opens an inline title field (Enter adds, Escape closes and returns focus). */
function AddGroup({ ctx }: { readonly ctx: SchemaCtx }): JSX.Element {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const button = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const closed = useRef(false);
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
    setTitle("");
  };
  if (!open)
    return (
      <button
        ref={button}
        type="button"
        className="btn btn-secondary"
        data-add-group
        disabled={!ctx.editable}
        onClick={() => setOpen(true)}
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

/** The one card of a samplesheet schema's columns, with Add column (F-603, FI-13). */
function ColumnsCard({ ctx }: { readonly ctx: SchemaCtx }): JSX.Element {
  return (
    <section className="schema-group" aria-label="Columns" data-group="columns">
      <header className="schema-group-head">
        <h3>Columns</h3>
      </header>
      <SchemaRows rows={allRows(ctx.form)} home="columns" ctx={ctx} />
      <AddParam home="columns" ctx={ctx} />
    </section>
  );
}

/** The Schema row (FI-13): Parameters / Samplesheet rows moves between the two schema files; Add group sits at the right. */
function Toolbar({
  view,
  path,
  ctx,
  onOpen,
}: {
  readonly view: SchemaView;
  readonly path: string;
  readonly ctx: SchemaCtx;
  readonly onOpen: (path: string) => void;
}): JSX.Element {
  const target = schemaSwitch(view, path);
  const hintId = useId();
  return (
    <div className="schema-toolbar">
      <Segmented
        aria-label="Schema"
        aria-describedby={hintId}
        value={view.mode}
        options={[
          {
            value: "params",
            label: "Parameters",
            disabled: target.params === null,
          },
          {
            value: "rows",
            label: "Samplesheet rows",
            disabled: target.rows === null,
          },
        ]}
        onChange={(mode) => {
          const to = mode === "params" ? target.params : target.rows;
          if (mode !== view.mode && to !== null) onOpen(to);
        }}
      />
      <span id={hintId} className="visually-hidden">
        Opens the other schema file
      </span>
      <span className="schema-toolbar-gap" />
      {view.mode === "params" ? <AddGroup ctx={ctx} /> : null}
    </div>
  );
}

export function SchemaEditorView({
  view,
  path,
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
  /** The schema file the view is of. */
  readonly path: string;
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
      <Toolbar view={view} path={path} ctx={ctx} onOpen={onOpenSheet} />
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
      path={path}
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
