// DeleteFile (F-313, UX-16): a file, or every file under a folder, leaves the project. The inverse recreates them byte
// for byte. Includes that pointed at a deleted file are left alone and report `include-target` (AR-24 has nothing to
// refuse: deleted files aren't parsed).
import type { DeleteFile, TextPatch } from "@nf-builder/lang-core";
import { protectedPathReason } from "../../files/paths";
import type { EditState } from "../apply";
import { EditRefusal } from "../refusal";

export function deleteFile(state: EditState, command: DeleteFile): TextPatch[] {
  const { path } = command;
  const paths = state.model.allPaths();
  const doomed = paths.includes(path)
    ? [path]
    : paths.filter((p) => p.startsWith(`${path}/`));
  if (doomed.length === 0)
    throw new EditRefusal(
      "not-found",
      `There is no file or folder ${path}.`,
      path,
    );
  const reason = protectedPathReason(path, [], "delete");
  if (reason !== null) throw new EditRefusal("invalid", reason, path);
  return doomed.map((p) => ({ kind: "delete", path: p }));
}
