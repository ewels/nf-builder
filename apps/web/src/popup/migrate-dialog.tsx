// The Migrate to typed dialog (F-322, UX-45, LA-14): a diff of the legacy and the typed text of one process, a type field
// per input name, Confirm and Cancel. Nothing reaches the project until Confirm, which applies one command as one undo
// step. The diff is a lazy chunk (QA-01). Presentational apart from the preview it asks the engine for (AR-31).
import type { FormAddress, MigrationPreview } from "@nf-builder/engine";
import type { JSX } from "react";
import { lazy, Suspense, useEffect, useId, useRef, useState } from "react";
import { LoadBoundary } from "../code/load-boundary";
import { getEngine } from "../engine/engine-client";
import { showModalOnce } from "../project/project-dialogs";
import { DialogFooter, DialogHead } from "../ui/dialog-frame";
import { popupStore, usePopup } from "./popup-store";

const TextDiff = lazy(() => import("../code/text-diff"));

const PREVIEW_DELAY_MS = 200;

export function MigrateDialog({
  at,
  onClose,
}: {
  readonly at: FormAddress;
  readonly onClose: () => void;
}): JSX.Element | null {
  const migration = usePopup((s) =>
    s.status === "editing" || s.status === "applying" ? s.migration : null,
  );
  const applying = usePopup((s) => s.status === "applying");
  const message = usePopup((s) =>
    s.status === "editing" || s.status === "applying" ? s.message : null,
  );
  const name = at.kind === "declaration" ? at.name : "";
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [types, setTypes] = useState<Record<string, string>>(() =>
    Object.fromEntries((migration?.inputs ?? []).map((i) => [i.name, i.type])),
  );
  const [preview, setPreview] = useState<MigrationPreview | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => showModalOnce(dialog.current), []);
  // the preview follows the types, after a pause; an answer for older types is dropped
  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      getEngine()
        .migrationPreview({
          at,
          types: Object.entries(types).map(([n, type]) => ({ name: n, type })),
        })
        .then((result) => {
          if (!current) return;
          if ("ok" in result) setProblem(result.message);
          else {
            setProblem(null);
            setPreview(result);
          }
        })
        .catch((error: unknown) => {
          if (current)
            setProblem(error instanceof Error ? error.message : String(error));
        });
    }, PREVIEW_DELAY_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [at, types]);
  if (migration === null) return null;
  const missing = migration.inputs.find(
    (i) => (types[i.name] ?? "").trim() === "",
  );
  const readers = preview?.files ?? [];
  return (
    <dialog
      ref={dialog}
      className="dialog migrate-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!applying) onClose();
      }}
    >
      <DialogHead
        titleId={titleId}
        title={`Migrate ${name} to typed`}
        closeDisabled={applying}
        onClose={() => {
          if (!applying) onClose();
        }}
      />
      <div className="dialog-body">
        <p>
          The process is rewritten as typed code and nothing changes until you
          confirm. The file also gains <code>nextflow.enable.types = true</code>
          .
        </p>
        {migration.inputs.length > 0 ? (
          <fieldset className="popup-section" disabled={applying}>
            <legend>Types of the inputs</legend>
            {migration.inputs.map((input) => (
              <label key={input.name} className="migrate-type">
                <span>{input.name}</span>
                <input
                  type="text"
                  data-field={`migrate-type-${input.name}`}
                  aria-label={`Type of ${input.name}`}
                  aria-required="true"
                  placeholder="For example Map"
                  value={types[input.name] ?? ""}
                  onChange={(event) =>
                    setTypes((t) => ({
                      ...t,
                      [input.name]: event.target.value,
                    }))
                  }
                />
              </label>
            ))}
          </fieldset>
        ) : null}
        <div className="migrate-diff" data-testid="migrate-diff">
          {preview === null ? (
            <p className="muted">Preparing the diff…</p>
          ) : (
            <LoadBoundary message="The code diff couldn't load.">
              <Suspense fallback={<p className="muted">Loading the diff…</p>}>
                <TextDiff
                  name={name}
                  language="nextflow"
                  original={preview.legacy}
                  modified={preview.typed}
                  label={`Legacy and typed code of ${name}`}
                />
              </Suspense>
            </LoadBoundary>
          )}
        </div>
        {readers.length > 0 ? (
          <p className="migrate-readers">
            Reads of the outputs change in{" "}
            {readers
              .map(
                (f) =>
                  `${f.path} (${f.reads === 1 ? "1 read" : `${f.reads} reads`})`,
              )
              .join(", ")}
            .
          </p>
        ) : null}
        <p role="status" className="popup-message">
          {message ?? problem}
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
          disabled={applying || missing !== undefined}
          onClick={() =>
            void popupStore.getState().confirmMigrate(
              migration.inputs.map((i) => ({
                name: i.name,
                type: (types[i.name] ?? "").trim(),
              })),
            )
          }
        >
          {applying ? "Applying…" : "Confirm"}
        </button>
      </DialogFooter>
    </dialog>
  );
}
