// The Regenerate metro map dialog (F-607, FI-52): a diff of the hand-edited map against the one the builder would
// generate now, Regenerate and Cancel. Nothing changes until Regenerate, which is one undo step. The diff is a lazy chunk
// (QA-01). Presentational: the preview and the change come from outside (AR-31).
import type { MetroPreview } from "@nf-builder/engine";
import {
  type JSX,
  lazy,
  Suspense,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { LoadBoundary } from "../code/load-boundary";
import { useModal } from "../project/project-dialogs";
import { DialogFooter, DialogHead } from "../ui/dialog-frame";
import "./metro.css";

const TextDiff = lazy(() => import("../code/text-diff"));

export interface RegenerateDialogProps {
  readonly preview: () => Promise<MetroPreview>;
  readonly onRegenerate: () => Promise<void>;
  readonly onClose: () => void;
}

const failed = (failure: unknown) =>
  failure instanceof Error ? failure.message : String(failure);

export function RegenerateDialog({
  preview,
  onRegenerate,
  onClose,
}: RegenerateDialogProps): JSX.Element {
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
  const same =
    plan !== null &&
    (plan.generated === null || plan.generated === plan.current);
  return (
    <dialog
      ref={modal.ref}
      className="dialog dialog-lg metro-dialog"
      aria-labelledby={titleId}
      onClose={onClose}
    >
      <DialogHead
        titleId={titleId}
        title="Regenerate metro map"
        onClose={() => modal.ref.current?.close()}
      />
      <div className="dialog-body">
        <p>
          assets/metro_map.mmd was edited by hand, so it no longer follows the
          canvas. Regenerating replaces it with the map drawn from the entry
          workflow, and your edits are lost (undo brings them back). Nothing
          changes until you confirm.
        </p>
        <div className="metro-diff" data-testid="metro-diff">
          {plan === null ? (
            <p className="muted">
              {loadError === null ? "Preparing the diff…" : ""}
            </p>
          ) : plan.generated !== null && plan.current !== null ? (
            <LoadBoundary message="The diff couldn't load.">
              <Suspense fallback={<p className="muted">Loading the diff…</p>}>
                <TextDiff
                  name="metro_map.mmd"
                  language="plaintext"
                  original={plan.current}
                  modified={plan.generated}
                  label="assets/metro_map.mmd before and after regenerating"
                />
              </Suspense>
            </LoadBoundary>
          ) : null}
        </div>
        {(modal.error ?? loadError) ? (
          <p className="dialog-error" role="alert">
            {modal.error ?? loadError}
          </p>
        ) : same ? (
          <p role="status">The metro map is already up to date.</p>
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
          disabled={modal.busy || plan === null || same}
          onClick={() => void modal.run(onRegenerate)}
        >
          {modal.busy ? "Regenerating…" : "Regenerate"}
        </button>
      </DialogFooter>
    </dialog>
  );
}
