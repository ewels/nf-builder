// The Move to dialog of the Files view (F-313, UX-16): a list of the project's folders, checked against the engine's
// path rules, with a refusal from the engine shown inline. A native modal <dialog> with native controls only (QA-10, QA-11).
import { folderOf } from "@nf-builder/engine";
import {
  type FormEvent,
  type JSX,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { useModal } from "../project/project-dialogs";

const fileName = (path: string): string =>
  path.slice(path.lastIndexOf("/") + 1);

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
  const select = useRef<HTMLSelectElement>(null);
  useEffect(() => select.current?.focus(), []);
  const current = folderOf(path);
  // a folder can't move into itself or below
  const options = ["", ...folders].filter(
    (f) => f !== path && !f.startsWith(`${path}/`),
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
      className="project-dialog"
      aria-labelledby={titleId}
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <h2 id={titleId}>Move {fileName(path)}</h2>
        <label className="dialog-field">
          <span>Move to</span>
          <select
            value={folder}
            ref={select}
            aria-describedby={problem === null ? undefined : problemId}
            aria-invalid={problem !== null}
            onChange={(event) => {
              setFolder(event.target.value);
              modal.setError(null);
            }}
          >
            {options.map((f) => (
              <option key={f} value={f} disabled={f === current}>
                {f === "" ? "Top of the project" : `${f}/`}
                {f === current ? " (where it is)" : ""}
              </option>
            ))}
          </select>
        </label>
        {problem === null ? null : (
          <p className="dialog-error" id={problemId} role="alert">
            {problem}
          </p>
        )}
        <div className="dialog-buttons">
          <button type="button" onClick={() => modal.ref.current?.close()}>
            Cancel
          </button>
          <button
            type="submit"
            className="primary"
            disabled={modal.busy || typed !== null || folder === current}
          >
            Move
          </button>
        </div>
      </form>
    </dialog>
  );
}
