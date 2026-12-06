// The Add docs publishing dialog (F-606, FI-43): the files it will add, the README change and the files it keeps.
// Presentational: the preview and the change come from outside (AR-31).
import type { DocsPublishingPreview } from "@nf-builder/engine";
import { type JSX, useEffect, useId, useRef, useState } from "react";
import { CheckIcon, GlyphIcon } from "../shell/icons";
import { DialogFooter, DialogHead } from "../ui/dialog-frame";
import { useModal } from "./project-dialogs";

export interface AddDocsDialogProps {
  readonly preview: () => Promise<DocsPublishingPreview>;
  readonly onAdd: () => Promise<void>;
  readonly onClose: () => void;
}

/** The files in the design's order: the two pages, then the workflow. */
const rank = (path: string): number => {
  const at = ["docs/usage.md", "docs/output.md"].indexOf(path);
  return at === -1 ? 2 : at;
};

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

  const created = (plan?.creates.filter((p) => p !== "README.md") ?? []).sort(
    (a, b) => rank(a) - rank(b),
  );
  const readmeCreated = plan?.creates.includes("README.md") ?? false;
  const nothing = plan !== null && plan.creates.length === 0 && !plan.readme;
  return (
    <dialog
      ref={modal.ref}
      className="dialog dialog-md"
      aria-labelledby={titleId}
      onClose={onClose}
    >
      <DialogHead titleId={titleId} title="Add docs publishing" />
      <div className="dialog-body">
        <p className="muted">
          Adds a GitHub Actions workflow that builds a documentation site from
          the pipeline with nf-docs and publishes it to GitHub Pages. Existing
          files are never overwritten.{" "}
          <a
            href="https://github.com/ewels/nf-docs"
            target="_blank"
            rel="noreferrer"
          >
            About nf-docs
          </a>
          .
        </p>
        {plan === null ? null : (
          <>
            <h3 className="caps dialog-files-label">Files</h3>
            <ul className="dialog-file-list">
              {created.map((path) => (
                <li key={path}>
                  <span className="is-new">
                    <GlyphIcon name="plus" />
                  </span>
                  <span>{path}</span>
                  <span className="status is-new">New</span>
                </li>
              ))}
              {plan.readme || readmeCreated ? (
                <li>
                  <span className="is-new">
                    <GlyphIcon name="plus" />
                  </span>
                  <span>README.md</span>
                  <span className="status is-new">
                    {readmeCreated ? "New" : "Section added"}
                  </span>
                </li>
              ) : null}
              {plan.kept.map((path) => (
                <li key={path}>
                  <CheckIcon />
                  <span>{path}</span>
                  <span className="status">Kept as it is</span>
                </li>
              ))}
            </ul>
            {nothing ? <p>Docs publishing is already set up.</p> : null}
            <p className="dialog-note is-info">
              After pushing, turn on GitHub Pages with the source set to GitHub
              Actions.
            </p>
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
          {modal.busy
            ? "Adding…"
            : plan !== null && plan.creates.length > 0
              ? `Add ${plan.creates.length} ${plan.creates.length === 1 ? "file" : "files"}`
              : "Add docs publishing"}
        </button>
      </DialogFooter>
    </dialog>
  );
}
