// The project dialogs (F-202, UX-01): native <dialog> opened modally. An error shows inline and the dialog stays open.
import {
  type FormEvent,
  type JSX,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { DialogFooter, DialogHead, focusInitial } from "../ui/dialog-frame";
import { FormRow } from "../ui/form-row";
import {
  normaliseProjectName,
  PROJECT_NAME_MAX,
} from "../workspace/project-name";
import type { ProjectMeta } from "../workspace/types";

/** Opens a dialog modally unless it already is: StrictMode mounts twice, and a cleanup `close()` would queue a `close` event after the second mount. */
export function showModalOnce(dialog: HTMLDialogElement | null): void {
  if (dialog && !dialog.open) {
    dialog.showModal();
    focusInitial(dialog);
  }
}

/** Opens the dialog modally on mount. `run` closes it when the action succeeds, and otherwise shows the failure inline. */
export function useModal(onClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => showModalOnce(ref.current), []);
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      onClose();
    } catch (failure) {
      // cancelled (the dialog was closed meanwhile): nothing to close, nothing to report
      if ((failure as { name?: unknown } | null)?.name === "AbortError") {
        setBusy(false);
        return;
      }
      setError(failure instanceof Error ? failure.message : String(failure));
      setBusy(false);
    }
  };
  return { ref, error, setError, busy, run };
}

export function ProjectNameDialog({
  initialName,
  onSubmit,
  onClose,
}: {
  readonly initialName: string;
  readonly onSubmit: (name: string) => Promise<void>;
  readonly onClose: () => void;
}): JSX.Element {
  const modal = useModal(onClose);
  const titleId = useId();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.select(), []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const name = normaliseProjectName(input.current?.value ?? "");
    if (name === null) {
      modal.setError(`Enter a name of 1 to ${PROJECT_NAME_MAX} characters.`);
      return;
    }
    await modal.run(() => onSubmit(name));
  };

  return (
    <dialog
      ref={modal.ref}
      className="dialog dialog-sm"
      aria-labelledby={titleId}
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <DialogHead titleId={titleId} title="Rename project" />
        <div className="dialog-body">
          <label className="dialog-field">
            <span>Name</span>
            <input
              ref={input}
              type="text"
              defaultValue={initialName}
              maxLength={PROJECT_NAME_MAX * 2}
              required
            />
          </label>
          {modal.error ? (
            <p className="dialog-error" role="alert">
              {modal.error}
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
            type="submit"
            className="btn btn-primary"
            disabled={modal.busy}
          >
            Rename
          </button>
        </DialogFooter>
      </form>
    </dialog>
  );
}

export function DeleteProjectDialog({
  project,
  onConfirm,
  onClose,
}: {
  readonly project: ProjectMeta;
  readonly onConfirm: () => Promise<void>;
  readonly onClose: () => void;
}): JSX.Element {
  const modal = useModal(onClose);
  const titleId = useId();
  const [typed, setTyped] = useState("");
  // the typed name, trimmed, must be the project's name exactly, case included (F-712, UX-01)
  const matches = typed.trim() === project.name;

  return (
    <dialog
      ref={modal.ref}
      className="dialog dialog-sm"
      aria-labelledby={titleId}
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (matches) void modal.run(onConfirm);
        }}
      >
        <DialogHead titleId={titleId} title={`Delete ${project.name}?`} />
        <div className="dialog-body">
          <p>
            This removes the project and its files from this browser. Export it
            first if you want to keep a copy.
          </p>
          <FormRow stacked label="Type the project name to confirm">
            {(c) => (
              <input
                id={c.id}
                type="text"
                value={typed}
                autoComplete="off"
                spellCheck={false}
                data-autofocus
                onChange={(event) => setTyped(event.target.value)}
              />
            )}
          </FormRow>
          {modal.error ? (
            <p className="dialog-error" role="alert">
              {modal.error}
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
            type="submit"
            className="btn btn-danger"
            disabled={modal.busy || !matches}
          >
            Delete project
          </button>
        </DialogFooter>
      </form>
    </dialog>
  );
}
