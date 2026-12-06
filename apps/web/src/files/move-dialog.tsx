// The Move to dialog of the Files view (F-313, UX-16): a list of the project's folders, checked against the engine's
// path rules, with a refusal from the engine shown inline. A native modal <dialog> with native controls only (QA-10, QA-11).
import { baseName, folderOf, isManagedPath } from "@nf-builder/engine";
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
import { Select } from "../ui/select";

export function MoveDialog({
  path,
  folders,
  check,
  onSubmit,
  onClose,
}: {
  /** The file or folder being moved. */
  readonly path: string;
  /** Every folder of the project; "" (the top) is added. */
  readonly folders: readonly string[];
  /** The problem with moving it into `folder` ("" is the top), or null. */
  readonly check: (folder: string) => string | null;
  /** Moves it; the refusal's message, or null when it was moved. */
  readonly onSubmit: (folder: string) => Promise<string | null>;
  readonly onClose: () => void;
}): JSX.Element {
  const modal = useModal(onClose);
  const titleId = useId();
  const problemId = useId();
  const labelId = useId();
  const select = useRef<HTMLButtonElement>(null);
  useEffect(() => select.current?.focus(), []);
  const current = folderOf(path);
  // a folder can't move into itself or below
  const options = ["", ...folders].filter(
    (f) => f !== path && !f.startsWith(`${path}/`) && !isManagedPath(f),
  );
  const [folder, setFolder] = useState(
    options.find((f) => f !== current) ?? "",
  );
  const typed = folder === current ? null : check(folder);
  const problem = typed ?? modal.error;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (folder === current || typed !== null) return;
    await modal.run(async () => {
      const refused = await onSubmit(folder);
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
          title={<>Move {baseName(path)}</>}
          onClose={() => modal.ref.current?.close()}
        />
        <div className="dialog-body">
          <div className="dialog-field">
            <span id={labelId}>Move to</span>
            <Select
              ref={select}
              aria-labelledby={labelId}
              value={folder}
              aria-describedby={problem === null ? undefined : problemId}
              aria-invalid={problem !== null}
              options={options.map((f) => ({
                value: f,
                label: `${f === "" ? "Top of the project" : `${f}/`}${f === current ? " (where it is)" : ""}`,
                disabled: f === current,
              }))}
              onChange={(next) => {
                setFolder(next);
                modal.setError(null);
              }}
            />
          </div>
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
            disabled={modal.busy || typed !== null || folder === current}
          >
            Move
          </button>
        </DialogFooter>
      </form>
    </dialog>
  );
}
