// The Export all projects dialog (F-406, IO-04): the backup's name and size, warnings when it couldn't be imported back
// in one go (IO-12), and the note that files skipped at import aren't in it.
import { formatBytes, formatCount, IMPORT_LIMITS } from "@nf-builder/sources";
import { backupFileName } from "@nf-builder/sources/export";
import { type JSX, useEffect, useId, useRef, useState } from "react";
import { plural } from "../import/import-summary";
import { DialogFooter, DialogHead } from "../ui/dialog-frame";
import type { BackupStats } from "../workspace/types";
import { useModal } from "./project-dialogs";

export interface ExportAllDialogProps {
  readonly stats: () => Promise<BackupStats>;
  /** Whether any project came from a zip or GitHub, so some files may have been skipped (IO-13). */
  readonly imported: boolean;
  readonly onExport: () => Promise<void>;
  readonly onClose: () => void;
}

const failed = (failure: unknown) =>
  `Couldn't export the projects: ${failure instanceof Error ? failure.message : String(failure)}`;

export function ExportAllDialog({
  stats,
  imported,
  onExport,
  onClose,
}: ExportAllDialogProps): JSX.Element {
  const modal = useModal(onClose);
  const titleId = useId();
  const [found, setFound] = useState<BackupStats | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // the counts are read once, when the dialog opens
  const statsRef = useRef(stats);
  useEffect(() => {
    let live = true;
    statsRef.current().then(
      (s) => live && setFound(s),
      (failure: unknown) => live && setLoadError(failed(failure)),
    );
    return () => {
      live = false;
    };
  }, []);
  const run = () =>
    modal.run(async () => {
      try {
        await onExport();
      } catch (failure) {
        throw new Error(failed(failure));
      }
    });

  return (
    <dialog
      ref={modal.ref}
      className="dialog dialog-md"
      aria-labelledby={titleId}
      onClose={onClose}
    >
      <DialogHead
        titleId={titleId}
        title="Export all projects"
        onClose={() => modal.ref.current?.close()}
      />
      <div className="dialog-body">
        <p>
          {backupFileName(new Date())}
          {found === null
            ? null
            : `, ${plural(found.projects, "project", "projects")}, ${plural(found.files - 1, "file", "files")}`}
        </p>
        {found?.overFiles ? (
          <p className="dialog-warning">
            {`This backup has more than ${formatCount(IMPORT_LIMITS.maxEntries)} files, so it can't be imported back in one go.`}
          </p>
        ) : null}
        {found?.overBytes ? (
          <p className="dialog-warning">
            {`This backup is more than ${formatBytes(IMPORT_LIMITS.maxTotalBytes)}, so it can't be imported back in one go.`}
          </p>
        ) : null}
        {imported ? (
          <p>
            Files skipped when projects were imported (larger than the limits,
            for example) aren't in the backup.
          </p>
        ) : null}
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
          disabled={modal.busy || found === null}
          onClick={run}
        >
          {modal.busy ? "Preparing the zip…" : "Export"}
        </button>
      </DialogFooter>
    </dialog>
  );
}
