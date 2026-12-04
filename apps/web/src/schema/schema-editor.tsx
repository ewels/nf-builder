// The schema builder's form (F-602, FI-10 to FI-12): the params the schema lacks, then the groups with their params, and
// the status line. The view is the engine's; every change goes out as the next whole form (AR-31).
import type { SchemaForm, SchemaView } from "@nf-builder/engine";
import { type JSX, useState } from "react";
import type { SchemaCtx } from "./schema-ctx";
import { SchemaGroupCard, UngroupedCard } from "./schema-group-card";
import { SchemaOffers } from "./schema-offers";
import { addGroup, type RowHome } from "./schema-ops";
import { useSchema } from "./schema-store";
import "./schema.css";

export const INVALID_JSON_BANNER =
  "This file isn't valid JSON. Fix it in Code; the form is read-only until then.";
export const NOT_OBJECT_BANNER =
  "This file isn't a JSON object. Fix it in Code; the form is read-only until then.";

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
}): JSX.Element {
  const { form } = view;
  const banner =
    view.status === "invalid-json"
      ? INVALID_JSON_BANNER
      : view.status === "not-object"
        ? NOT_OBJECT_BANNER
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
    view.status !== "not-object";
  const ctx: SchemaCtx = {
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
      <SchemaOffers
        offers={view.offers}
        form={form}
        disabled={!editable}
        onAdd={(name, home) => void edit?.addOffer(name, home)}
      />
      {form.groups.map((g, i) => (
        <SchemaGroupCard key={g.key} group={g} index={i} ctx={ctx} />
      ))}
      {form.ungrouped.length === 0 ? null : (
        <UngroupedCard rows={form.ungrouped} ctx={ctx} />
      )}
      <AddGroup ctx={ctx} />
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
        addOffer: (name, home) => store.addOffer(path, name, home),
      }}
      onSelect={(name) => store.select(path, name)}
      onToggle={(name) => store.toggle(path, name)}
      onFocused={() => store.clearFocus(path)}
    />
  );
}
