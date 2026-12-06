// The Add metro map dialog (F-607, FI-50, FI-53): what it will add and change, before it does. Presentational: the
// preview and the change come from outside (AR-31).
import type { MetroPreview } from "@nf-builder/engine";
import { type JSX, useEffect, useId, useRef, useState } from "react";
import { useModal } from "../project/project-dialogs";
import { DialogFooter, DialogHead } from "../ui/dialog-frame";
import { FormRow } from "../ui/form-row";

export interface AddMetroDialogProps {
  /** The entry in the project's name field, the Title when the config names none. */
  readonly projectName: string;
  readonly preview: () => Promise<MetroPreview>;
  readonly onAdd: (options: {
    readonly title: string;
    readonly readme: boolean;
  }) => Promise<void>;
  readonly onClose: () => void;
}

const failed = (failure: unknown) =>
  failure instanceof Error ? failure.message : String(failure);

export function AddMetroDialog({
  projectName,
  preview,
  onAdd,
  onClose,
}: AddMetroDialogProps): JSX.Element {
  const modal = useModal(onClose);
  const titleId = useId();
  const noteId = useId();
  const [plan, setPlan] = useState<MetroPreview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const [readme, setReadme] = useState(true);
  const previewRef = useRef(preview);
  useEffect(() => {
    let live = true;
    previewRef.current().then(
      (result) => live && setPlan(result),
      (failure: unknown) => live && setLoadError(failed(failure)),
    );
    return () => {
      live = false;
    };
  }, []);
  // the Title starts from manifest.name, else the project's name, until it is typed in
  const title = typed ?? plan?.title ?? projectName;
  const exists = plan?.current != null;
  const noEntry = plan !== null && plan.generated === null;
  return (
    <dialog
      ref={modal.ref}
      className="dialog dialog-md"
      aria-labelledby={titleId}
      onClose={onClose}
    >
      <DialogHead
        titleId={titleId}
        title="Add metro map"
        onClose={() => modal.ref.current?.close()}
      />
      <div className="dialog-body">
        <p className="muted">
          Draws the entry workflow as a metro map with nf-metro and saves it as
          assets/metro_map.mmd. The map is rendered to docs/images/metro_map.svg
          in your browser, linked from manifest.diagram and kept up to date as
          you edit, unless you edit the .mmd by hand.{" "}
          <a
            href="https://github.com/seqeralabs/nf-metro"
            target="_blank"
            rel="noreferrer"
          >
            About nf-metro
          </a>
          .
        </p>
        <FormRow label="Title">
          {(c) => (
            <input
              id={c.id}
              aria-describedby={c.describedBy}
              type="text"
              value={title}
              onChange={(event) => setTyped(event.target.value)}
              data-autofocus
            />
          )}
        </FormRow>
        <FormRow label="Options">
          {() => (
            <label className="dialog-option-label">
              <input
                type="checkbox"
                checked={readme}
                onChange={(event) => setReadme(event.target.checked)}
              />
              Show it in the README
            </label>
          )}
        </FormRow>
        {plan !== null && !noEntry && !exists ? (
          <p>{`The map has ${plan.stations} ${plan.stations === 1 ? "station" : "stations"}.`}</p>
        ) : null}
        {exists ? (
          <p className="dialog-note is-danger" id={noteId}>
            assets/metro_map.mmd already exists. Use Regenerate instead.
          </p>
        ) : null}
        {noEntry ? <p>The project has no entry workflow to draw.</p> : null}
        {(modal.error ?? loadError) ? (
          <p className="dialog-error" role="alert">
            {modal.error ?? loadError}
          </p>
        ) : null}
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
          type="button"
          className="btn btn-primary"
          disabled={modal.busy || plan === null || exists || noEntry}
          aria-describedby={exists ? noteId : undefined}
          onClick={() => void modal.run(() => onAdd({ title, readme }))}
        >
          {modal.busy ? "Adding…" : "Add metro map"}
        </button>
      </DialogFooter>
    </dialog>
  );
}
