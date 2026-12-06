// The New file, New folder and Rename dialogs of the Files view (F-210, F-313, UX-16): one Name field, checked on each keystroke
// against the project's paths, with a refusal from the engine shown inline. A native modal <dialog> with native controls
// only (QA-10, QA-11).
import {
  type FormEvent,
  type JSX,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { useModal } from "../project/project-dialogs";
import { DialogFooter, DialogHead } from "../ui/dialog-frame";

/** One Name field in a modal dialog: `initial` is what it starts with, and it can't be submitted unchanged. */
export function PathNameDialog({
  title,
  help,
  initial = "",
  submitLabel,
  check,
  onSubmit,
  onClose,
}: {
  readonly title: string;
  /** The line under the field. */
  readonly help: string;
  readonly initial?: string;
  readonly submitLabel: string;
  /** The problem with `name`, or null. */
  readonly check: (name: string) => string | null;
  /** Applies it; the refusal's message, or null when it was done. */
  readonly onSubmit: (name: string) => Promise<string | null>;
  readonly onClose: () => void;
}): JSX.Element {
  const modal = useModal(onClose);
  const titleId = useId();
  const helpId = useId();
  const problemId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(initial);
  // a rename starts with the stem selected, so typing replaces it and keeps the extension
  useEffect(() => {
    if (initial === "") return;
    const dot = initial.lastIndexOf(".");
    input.current?.setSelectionRange(0, dot > 0 ? dot : initial.length);
  }, [initial]);
  const unchanged = initial !== "" && name.trim() === initial;
  const typed = name.trim() === "" || unchanged ? null : check(name.trim());
  const problem = typed ?? modal.error;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const value = name.trim();
    if (value === "") {
      modal.setError("Enter a name.");
      return;
    }
    if (unchanged) return;
    const found = check(value);
    if (found !== null) {
      modal.setError(found);
      return;
    }
    await modal.run(async () => {
      const refused = await onSubmit(value);
      if (refused !== null) throw new Error(refused);
    });
  };

  return (
    <dialog
      ref={modal.ref}
      className="dialog dialog-sm"
      aria-labelledby={titleId}
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <DialogHead
          titleId={titleId}
          title={title}
          onClose={() => modal.ref.current?.close()}
        />
        <div className="dialog-body">
          <label className="dialog-field">
            <span>Name</span>
            <input
              ref={input}
              type="text"
              value={name}
              autoComplete="off"
              spellCheck={false}
              data-autofocus
              aria-describedby={
                problem === null ? helpId : `${helpId} ${problemId}`
              }
              aria-invalid={problem !== null}
              onChange={(event) => {
                setName(event.target.value);
                modal.setError(null);
              }}
            />
          </label>
          <p className="muted" id={helpId}>
            {help}
          </p>
          {problem === null ? null : (
            <p className="dialog-error" id={problemId} role="alert">
              {problem}
            </p>
          )}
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
            disabled={modal.busy || typed !== null || unchanged}
          >
            {submitLabel}
          </button>
        </DialogFooter>
      </form>
    </dialog>
  );
}

export function NewPathDialog({
  kind,
  folder,
  check,
  onSubmit,
  onClose,
}: {
  readonly kind: "file" | "folder";
  /** Where the new path goes: "" is the top of the project. */
  readonly folder: string;
  /** The problem with `name` in this folder, or null. */
  readonly check: (name: string) => string | null;
  /** Creates it; the refusal's message, or null when it was created. */
  readonly onSubmit: (name: string) => Promise<string | null>;
  readonly onClose: () => void;
}): JSX.Element {
  return (
    <PathNameDialog
      title={kind === "file" ? "New file" : "New folder"}
      help={
        folder === ""
          ? "At the top of the project."
          : `In ${folder}/. Use / to make folders on the way.`
      }
      submitLabel="Create"
      check={check}
      onSubmit={onSubmit}
      onClose={onClose}
    />
  );
}
