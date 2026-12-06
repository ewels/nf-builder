// The form of a module's meta.yml in the canvas slot of a meta.yml tab (F-604, FI-20, FI-21, UX-27): name, description,
// keywords, authors, maintainers, tools, and the type, description and pattern of each input, output and topic, the
// update banner and the Update from process button (F-716). Read-only behind a banner while the YAML has errors or the module is a registry module.
import type { ModuleSpecView, SpecJson } from "@nf-builder/engine";
import { type JSX, lazy, Suspense, useState } from "react";
import { CanvasErrorBoundary } from "../canvas/canvas-error-boundary";
import { useReadOnly } from "../read-only/read-only-store";
import { ChipInput } from "../ui/chip-input";
import { FormRow } from "../ui/form-row";
import { Notice } from "../ui/notice";
import { moduleSpecStore, useModuleSpec } from "./module-spec-store";
import "./module-spec.css";
import { CommitInput, ParamRows, type SetField } from "./param-rows";
import { ToolRows } from "./tool-rows";

const UpdateDialog = lazy(() => import("./update-dialog"));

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
  const sendList =
    (field: "keywords" | "authors" | "maintainers") =>
    (list: readonly string[]): void =>
      onSet([field], list as readonly SpecJson[]);
  return (
    <div className="spec-editor" data-editable={!locked}>
      {reason === null ? null : (
        <p className="spec-banner" role="note">
          {reason}
        </p>
      )}
      {view.update.available && view.update.differs && !readOnly ? (
        <Notice
          tone="info"
          action={
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              onClick={onUpdate}
            >
              Review update
            </button>
          }
        >
          Inputs and outputs differ from the process. Update them from main.nf?
        </Notice>
      ) : null}
      <section className="card spec-module" aria-label="Module">
        <div className="caps spec-module-caps">Module</div>
        <FormRow label="Name">
          {(c) => (
            <CommitInput
              id={c.id}
              className="input-mono"
              label="Name"
              placeholder="Not set"
              value={view.name ?? ""}
              disabled={locked}
              onCommit={(v) => onSet(["name"], v === "" ? undefined : v)}
            />
          )}
        </FormRow>
        <FormRow label="Description">
          {(c) => (
            <CommitInput
              id={c.id}
              className="spec-description"
              label="Description"
              placeholder="Not set"
              multiline
              value={view.description ?? ""}
              disabled={locked}
              onCommit={(v) => onSet(["description"], v === "" ? undefined : v)}
            />
          )}
        </FormRow>
        <FormRow label="Keywords">
          {(c) => (
            <ChipInput
              id={c.id}
              label="Keywords"
              placeholder="Add keyword"
              values={view.keywords}
              disabled={locked}
              onChange={sendList("keywords")}
            />
          )}
        </FormRow>
        <FormRow label="Authors">
          {(c) => (
            <ChipInput
              id={c.id}
              label="Authors"
              placeholder="Add author"
              values={view.authors}
              disabled={locked}
              onChange={sendList("authors")}
            />
          )}
        </FormRow>
        <FormRow label="Maintainers">
          {(c) => (
            <ChipInput
              id={c.id}
              label="Maintainers"
              placeholder="Add maintainer"
              values={view.maintainers}
              disabled={locked}
              onChange={sendList("maintainers")}
            />
          )}
        </FormRow>
      </section>
      <ToolRows tools={view.tools} disabled={locked} onSet={onSet} />
      <ParamRows
        title="Inputs"
        section="input"
        params={view.inputs}
        disabled={locked}
        onSet={onSet}
        action={
          <>
            {updateReason === null ? null : (
              <span className="hint" data-spec-update-reason>
                {updateReason}
              </span>
            )}
            <button
              className="btn btn-ghost btn-sm"
              type="button"
              data-action="update-from-process"
              disabled={readOnly || !view.update.available}
              title={updateReason ?? undefined}
              onClick={onUpdate}
            >
              Update from process
            </button>
          </>
        }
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
