// The Update from process dialog (F-604, FI-21): a YAML diff of the meta.yml and what Update would write, Confirm and
// Cancel. Nothing reaches the project until Confirm, which applies one command as one undo step. The diff is a lazy
// chunk (QA-01). Presentational apart from the preview it asks the engine for (AR-31).
import type { ModuleSpecUpdatePreview } from "@nf-builder/engine";
import {
  type JSX,
  lazy,
  Suspense,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { useWorkspace } from "../canvas/canvas-store";
import { LoadBoundary } from "../code/load-boundary";
import { getEngine } from "../engine/engine-client";
import { showModalOnce } from "../project/project-dialogs";
import { DialogFooter, DialogHead } from "../ui/dialog-frame";
import { moduleSpecStore } from "./module-spec-store";

const TextDiff = lazy(() => import("../code/text-diff"));

export const UP_TO_DATE = "meta.yml already matches main.nf.";

export default function UpdateDialog({
  path,
  onClose,
}: {
  readonly path: string;
  readonly onClose: () => void;
}): JSX.Element {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const revision = useWorkspace((s) => s.summary?.revision ?? null);
  const [preview, setPreview] = useState<ModuleSpecUpdatePreview | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  useEffect(() => showModalOnce(dialog.current), []);
  // the preview follows the revision; an answer for an older revision is dropped
  useEffect(() => {
    let current = true;
    getEngine()
      .moduleSpecUpdatePreview(path)
      .then((result) => {
        if (!current) return;
        if ("ok" in result) {
          setPreview(null);
          setProblem(result.message);
        } else if (revision === null || result.revision === revision) {
          setProblem(null);
          setPreview(result);
        }
      })
      .catch((error: unknown) => {
        if (current)
          setProblem(error instanceof Error ? error.message : String(error));
      });
    return () => {
      current = false;
    };
  }, [path, revision]);
  const confirm = async (): Promise<void> => {
    setApplying(true);
    const outcome = await moduleSpecStore.getState().update(path);
    setApplying(false);
    if (outcome === null || outcome.ok) onClose();
    else setProblem(outcome.message);
  };
  return (
    <dialog
      ref={dialog}
      className="dialog migrate-dialog spec-update-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!applying) onClose();
      }}
    >
      <DialogHead
        titleId={titleId}
        title="Update meta.yml from process"
        closeDisabled={applying}
        onClose={() => {
          if (!applying) onClose();
        }}
      />
      <div className="dialog-body">
        <p>
          The inputs, outputs and topics are regenerated from the process and
          nothing else in the file changes. Nothing changes until you confirm.
        </p>
        <div className="migrate-diff" data-testid="spec-diff">
          {preview === null ? (
            <p className="muted">
              {problem === null ? "Preparing the diff…" : ""}
            </p>
          ) : preview.changed ? (
            <LoadBoundary message="The diff couldn't load.">
              <Suspense fallback={<p className="muted">Loading the diff…</p>}>
                <TextDiff
                  name={path}
                  language="yaml"
                  original={preview.before}
                  modified={preview.after}
                  label={`meta.yml before and after the update of ${preview.definition}`}
                />
              </Suspense>
            </LoadBoundary>
          ) : null}
        </div>
        <p role="status" className="popup-message">
          {problem ?? (preview !== null && !preview.changed ? UP_TO_DATE : "")}
        </p>
      </div>
      <DialogFooter>
        <button
          className="btn btn-secondary"
          type="button"
          onClick={onClose}
          disabled={applying}
        >
          Cancel
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={applying || preview === null || !preview.changed}
          onClick={() => void confirm()}
        >
          {applying ? "Applying…" : "Confirm"}
        </button>
      </DialogFooter>
    </dialog>
  );
}
