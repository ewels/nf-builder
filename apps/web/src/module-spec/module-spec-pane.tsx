// The form of a module's meta.yml in the canvas slot of a meta.yml tab (F-604, FI-20, FI-21, UX-27): name, description,
// keywords, authors, maintainers, tools, and the type, description and pattern of each input, output and topic, and the
// Update from process button. Read-only behind a banner while the YAML has errors or the module is a registry module.
import type { ModuleSpecView, SpecJson } from "@nf-builder/engine";
import { type JSX, lazy, Suspense, useState } from "react";
import { CanvasErrorBoundary } from "../canvas/canvas-error-boundary";
import { useReadOnly } from "../read-only/read-only-store";
import { moduleSpecStore, useModuleSpec } from "./module-spec-store";
import "./module-spec.css";
import { CommitInput, ParamRows, type SetField } from "./param-rows";
import { ToolRows } from "./tool-rows";

const UpdateDialog = lazy(() => import("./update-dialog"));

function ListEditor({
  title,
  field,
  items,
  disabled,
  onSet,
}: {
  readonly title: string;
  readonly field: "keywords" | "authors" | "maintainers";
  readonly items: readonly string[];
  readonly disabled: boolean;
  readonly onSet: SetField;
}): JSX.Element {
  const [next, setNext] = useState("");
  const send = (list: readonly string[]): void =>
    onSet([field], list as readonly SpecJson[]);
  return (
    <section
      className="spec-section"
      aria-label={title}
      data-spec-section={field}
    >
      <h3>{title}</h3>
      <ul>
        {items.map((item, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a list of plain strings, edited in place
          <li key={`${i}`}>
            <CommitInput
              label={`${title} ${i + 1}`}
              value={item}
              disabled={disabled}
              onCommit={(v) =>
                send(
                  v.trim() === ""
                    ? items.filter((_, j) => j !== i)
                    : items.map((x, j) => (j === i ? v : x)),
                )
              }
            />
            <button
              className="btn btn-ghost btn-sm"
              type="button"
              disabled={disabled}
              aria-label={`Remove ${title.toLowerCase()} ${item}`}
              onClick={() => send(items.filter((_, j) => j !== i))}
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
      <form
        className="spec-add"
        onSubmit={(e) => {
          e.preventDefault();
          if (next.trim() === "") return;
          send([...items, next.trim()]);
          setNext("");
        }}
      >
        <input
          type="text"
          aria-label={`New ${title.toLowerCase()} entry`}
          value={next}
          disabled={disabled}
          onChange={(e) => setNext(e.target.value)}
        />
        <button
          className="btn btn-secondary btn-sm"
          type="submit"
          disabled={disabled || next.trim() === ""}
        >
          Add
        </button>
      </form>
    </section>
  );
}

/** The form for a view; `onUpdate` opens Update from process. */
export function ModuleSpecForm({
  view,
  notice = null,
  readOnly = false,
  onSet,
  onUpdate,
}: {
  readonly view: ModuleSpecView;
  readonly notice?: string | null;
  readonly readOnly?: boolean;
  readonly onSet: SetField;
  readonly onUpdate: () => void;
}): JSX.Element {
  const locked = view.editable !== true || readOnly;
  const reason = view.editable === true ? null : view.editable.reason;
  const updateReason = view.update.available ? null : view.update.reason;
  return (
    <div className="spec-editor" data-editable={!locked}>
      {reason === null ? null : (
        <p className="spec-banner" role="note">
          {reason}
        </p>
      )}
      <div className="spec-actions">
        <button
          className="btn btn-secondary"
          type="button"
          data-action="update-from-process"
          disabled={readOnly || !view.update.available}
          title={updateReason ?? undefined}
          onClick={onUpdate}
        >
          Update from process
        </button>
        {updateReason === null ? null : (
          <span className="muted" data-spec-update-reason>
            {updateReason}
          </span>
        )}
      </div>
      <div className="spec-field">
        <span>Name</span>
        <CommitInput
          label="Name"
          value={view.name ?? ""}
          disabled={locked}
          onCommit={(v) => onSet(["name"], v === "" ? undefined : v)}
        />
      </div>
      <div className="spec-field">
        <span>Description</span>
        <CommitInput
          label="Description"
          multiline
          value={view.description ?? ""}
          disabled={locked}
          onCommit={(v) => onSet(["description"], v === "" ? undefined : v)}
        />
      </div>
      <ListEditor
        title="Keywords"
        field="keywords"
        items={view.keywords}
        disabled={locked}
        onSet={onSet}
      />
      <ListEditor
        title="Authors"
        field="authors"
        items={view.authors}
        disabled={locked}
        onSet={onSet}
      />
      <ListEditor
        title="Maintainers"
        field="maintainers"
        items={view.maintainers}
        disabled={locked}
        onSet={onSet}
      />
      <ToolRows tools={view.tools} disabled={locked} onSet={onSet} />
      <ParamRows
        title="Inputs"
        section="input"
        params={view.inputs}
        disabled={locked}
        onSet={onSet}
      />
      <ParamRows
        title="Outputs"
        section="output"
        params={view.outputs}
        disabled={locked}
        onSet={onSet}
      />
      <ParamRows
        title="Topics"
        section="topics"
        params={view.topics}
        disabled={locked}
        onSet={onSet}
      />
      <p role="status" className="spec-notice">
        {notice}
      </p>
    </div>
  );
}

export function ModuleSpecPane({
  path,
}: {
  readonly path: string;
}): JSX.Element {
  const tab = useModuleSpec((s) => s.tabs[path]);
  const readOnly = useReadOnly();
  const [updating, setUpdating] = useState(false);
  const status = tab?.status ?? "loading";
  return (
    <section
      className="spec-pane"
      aria-label={`meta.yml of ${path}`}
      data-spec-state={status}
    >
      <CanvasErrorBoundary message="The meta.yml form couldn't load. Reload the page.">
        {tab?.view == null ? (
          <p className="muted">
            {status === "failed"
              ? (tab?.message ?? "Couldn't read this file.")
              : "Loading the form…"}
          </p>
        ) : (
          <ModuleSpecForm
            view={tab.view}
            notice={tab.notice}
            readOnly={readOnly}
            onSet={(field, value) =>
              void moduleSpecStore.getState().set(path, field, value)
            }
            onUpdate={() => setUpdating(true)}
          />
        )}
        {updating ? (
          <Suspense fallback={null}>
            <UpdateDialog path={path} onClose={() => setUpdating(false)} />
          </Suspense>
        ) : null}
      </CanvasErrorBoundary>
    </section>
  );
}
