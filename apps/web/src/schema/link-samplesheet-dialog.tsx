// Link a file to a param (F-721, FI-13): from a listed file's Link…, or any JSON file of the project.
import type { ApplyOutcome, SamplesheetsView } from "@nf-builder/engine";
import { type FormEvent, type JSX, useId, useState } from "react";
import { useModal } from "../project/project-dialogs";
import { PAGE_PATHS } from "../shell/page-files";
import { DialogFooter, DialogHead } from "../ui/dialog-frame";
import { FormRow } from "../ui/form-row";
import { Select } from "../ui/select";
import {
  firstFreeParam,
  isFree,
  NoParam,
  ParamSelect,
} from "./samplesheet-form";

export default function LinkSamplesheetDialog({
  view,
  path,
  onLink,
  onClose,
}: {
  readonly view: SamplesheetsView;
  /** The file to link; null to pick one of the project's. */
  readonly path: string | null;
  readonly onLink: (
    param: string,
    path: string,
  ) => Promise<ApplyOutcome | null>;
  readonly onClose: () => void;
}): JSX.Element {
  const modal = useModal(onClose);
  const titleId = useId();
  // the files the reader takes come first
  const files = [...view.files].sort(
    (a, b) => Number(b.accepted) - Number(a.accepted),
  );
  const unlinked = new Set(view.unlinked.map((u) => u.path));
  const [file, setFile] = useState(
    () =>
      path ?? (files.find((f) => unlinked.has(f.path)) ?? files[0])?.path ?? "",
  );
  const [param, setParam] = useState(() => firstFreeParam(view.params));
  const usable = view.schema !== "unreadable" && view.params.some(isFree);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (modal.busy) return;
    void modal.run(async () => {
      const outcome = await onLink(param, file);
      if (outcome === null) throw new Error("Open a project to link a file.");
      if (!outcome.ok) throw new Error(outcome.message);
    });
  };

  return (
    <dialog
      ref={modal.ref}
      className="dialog dialog-md"
      aria-labelledby={titleId}
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <DialogHead
          titleId={titleId}
          title={
            path === null ? "Use a file in the project" : "Link samplesheet"
          }
        />
        <div className="dialog-body">
          {file === "" ? (
            <p>This project has no other JSON files. Add one in Files first.</p>
          ) : (
            <FormRow label="File" stacked>
              {(c) =>
                path === null ? (
                  <Select
                    id={c.id}
                    mono
                    aria-labelledby={c.labelId}
                    value={file}
                    onChange={setFile}
                    options={files.map((f) => ({
                      value: f.path,
                      label: f.path,
                      ...(f.accepted
                        ? {}
                        : { description: "Not a samplesheet schema yet" }),
                    }))}
                  />
                ) : (
                  <output id={c.id} className="sheet-dialog-file mono">
                    {path}
                  </output>
                )
              }
            </FormRow>
          )}
          <FormRow label="Parameter" stacked>
            {(c) => (
              <ParamSelect
                id={c.id}
                labelId={c.labelId}
                view={view}
                value={param}
                onChange={(next) => {
                  setParam(next);
                  modal.setError(null);
                }}
              />
            )}
          </FormRow>
          <NoParam view={view} />
          {view.schema === "unreadable" ? (
            <p>
              <code>{PAGE_PATHS.params}</code> can't be read. Fix it first.
            </p>
          ) : null}
          {modal.error === null ? null : (
            <p className="dialog-error" role="alert">
              {modal.error}
            </p>
          )}
        </div>
        <DialogFooter>
          <button
            className="btn btn-secondary"
            type="button"
            onClick={() => modal.ref.current?.close()}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={!usable || file === ""}
            aria-disabled={modal.busy || undefined}
          >
            Link
          </button>
        </DialogFooter>
      </form>
    </dialog>
  );
}
