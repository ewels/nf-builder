// The Add docs publishing dialog (F-606, FI-43): the files it will add, the README change and the files it keeps.
// Presentational: the preview and the change come from outside (AR-31).
import type { DocsPublishingPreview } from "@nf-builder/engine";
import { type JSX, useEffect, useId, useRef, useState } from "react";
import { DialogFooter, DialogHead } from "../ui/dialog-frame";
import { useModal } from "./project-dialogs";

export interface AddDocsDialogProps {
  readonly preview: () => Promise<DocsPublishingPreview>;
  readonly onAdd: () => Promise<void>;
  readonly onClose: () => void;
}

const failed = (failure: unknown) =>
  failure instanceof Error ? failure.message : String(failure);

export function AddDocsDialog({
  preview,
  onAdd,
  onClose,
}: AddDocsDialogProps): JSX.Element {
  const modal = useModal(onClose);
  const titleId = useId();
  const [plan, setPlan] = useState<DocsPublishingPreview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // the preview is read once, when the dialog opens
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

  const created = plan?.creates.filter((p) => p !== "README.md") ?? [];
  const readmeCreated = plan?.creates.includes("README.md") ?? false;
  const nothing = plan !== null && plan.creates.length === 0 && !plan.readme;
  return (
    <dialog
      ref={modal.ref}
      className="dialog dialog-md"
      aria-labelledby={titleId}
      onClose={onClose}
    >
      <DialogHead
        titleId={titleId}
        title="Add docs publishing"
        onClose={() => modal.ref.current?.close()}
      />
      <div className="dialog-body">
        <p>
          This adds a GitHub Actions workflow that builds a documentation site
          from the pipeline and publishes it to GitHub Pages. Existing files are
          never overwritten.
        </p>
        {plan === null ? null : (
          <>
            {created.length > 0 ? (
              <>
                <p>Files to add:</p>
                <ul>
                  {created.map((path) => (
                    <li key={path}>{path}</li>
                  ))}
                </ul>
              </>
            ) : null}
            {plan.readme || readmeCreated ? (
              <p>
                {readmeCreated
                  ? "README.md will be created with the Pages setup note."
                  : "README.md gets a Documentation section with the Pages setup note."}
              </p>
            ) : null}
            {plan.kept.length > 0 ? (
              <>
                <p>Already in the project and kept as they are:</p>
                <ul>
                  {plan.kept.map((path) => (
                    <li key={path}>{path}</li>
                  ))}
                </ul>
              </>
            ) : null}
            {nothing ? <p>Docs publishing is already set up.</p> : null}
          </>
        )}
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
          disabled={modal.busy || plan === null || nothing}
          onClick={() => void modal.run(onAdd)}
        >
          {modal.busy ? "Adding…" : "Add"}
        </button>
      </DialogFooter>
    </dialog>
  );
}
