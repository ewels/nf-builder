// The Add metro map dialog (F-607, FI-50, FI-53): what it will add and change, before it does. Presentational: the
// preview and the change come from outside (AR-31).
import type { MetroPreview } from "@nf-builder/engine";
import { type JSX, useEffect, useId, useRef, useState } from "react";
import { useModal } from "../project/project-dialogs";
import { DialogFooter, DialogHead } from "../ui/dialog-frame";

export interface AddMetroDialogProps {
  readonly preview: () => Promise<MetroPreview>;
  readonly onAdd: () => Promise<void>;
  readonly onClose: () => void;
}

const failed = (failure: unknown) =>
  failure instanceof Error ? failure.message : String(failure);

export function AddMetroDialog({
  preview,
  onAdd,
  onClose,
}: AddMetroDialogProps): JSX.Element {
  const modal = useModal(onClose);
  const titleId = useId();
  const [plan, setPlan] = useState<MetroPreview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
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
        <p>
          This adds assets/metro_map.mmd, drawn from the entry workflow with
          nf-metro, sets manifest.diagram to docs/images/metro_map.svg
          (replacing any value it has now) and adds a Metro map section to
          README.md. The map is rendered to docs/images/metro_map.svg in your
          browser and kept up to date as you edit, unless you edit the .mmd by
          hand.{" "}
          <a
            href="https://github.com/seqeralabs/nf-metro"
            target="_blank"
            rel="noreferrer"
          >
            About nf-metro
          </a>
          .
        </p>
        {plan !== null && !noEntry && !exists ? (
          <p>{`The map has ${plan.stations} ${plan.stations === 1 ? "station" : "stations"}.`}</p>
        ) : null}
        {exists ? <p>assets/metro_map.mmd already exists.</p> : null}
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
          onClick={() => void modal.run(onAdd)}
        >
          {modal.busy ? "Adding…" : "Add"}
        </button>
      </DialogFooter>
    </dialog>
  );
}
