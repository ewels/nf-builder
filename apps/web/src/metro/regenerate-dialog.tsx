// The Regenerate metro map dialog (F-607, FI-52): what regenerating does to the map as it is now (edited by hand, drawn
// by nf-builder or not made by it), a diff against the map the builder would generate, Regenerate and Cancel. Nothing
// changes until Regenerate, which is one undo step. The diff is a unified HTML diff (F-712). Presentational: the preview
// and the change come from outside (AR-31).
import type { MetroPreview } from "@nf-builder/engine";
import { type JSX, useEffect, useId, useRef, useState } from "react";
import { UnifiedDiff } from "../code/unified-diff";
import { useModal } from "../project/project-dialogs";
import { DialogFooter, DialogHead } from "../ui/dialog-frame";
import { type MetroFileState, metroFileState } from "./metro-state";
import "./metro.css";

export interface RegenerateDialogProps {
  readonly preview: () => Promise<MetroPreview>;
  readonly onRegenerate: () => Promise<void>;
  readonly onClose: () => void;
}

/** What regenerating does, by what the file is now (FI-52, ADR 0132). */
const LEAD: Record<MetroFileState, string> = {
  edited:
    "assets/metro_map.mmd was edited by hand, so it no longer follows the canvas. Regenerating replaces it with the map drawn from the entry workflow. The style, legend, and line names and colours are kept; your other edits are lost (undo brings them back). Nothing changes until you confirm.",
  drawn:
    "Draws assets/metro_map.mmd again from the entry workflow. Nothing changes until you confirm.",
  unmarked:
    "nf-builder didn't make assets/metro_map.mmd. Regenerating replaces it with the map drawn from the entry workflow, and its content is lost (undo brings it back). Nothing changes until you confirm.",
};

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
      <DialogHead titleId={titleId} title="Regenerate metro map" />
      <div className="dialog-body">
        {plan === null ? null : <p>{LEAD[metroFileState(plan.current)]}</p>}
        <div data-testid="metro-diff">
          {plan === null ? (
            <p className="muted">
              {loadError === null ? "Preparing the diff…" : ""}
            </p>
          ) : plan.generated !== null && plan.current !== null ? (
            <UnifiedDiff
              path="assets/metro_map.mmd"
              before={plan.current}
              after={plan.generated}
              label="assets/metro_map.mmd before and after regenerating"
            />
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
