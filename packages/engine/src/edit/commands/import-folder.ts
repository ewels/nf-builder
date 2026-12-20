import type { ImportFolder, TextPatch } from "@nf-builder/lang-core";
import {
  ancestorsOf,
  joinFolder,
  newFolderProblem,
  newPathProblem,
} from "../../files/paths";
import type { EditState } from "../apply";
import { EditRefusal } from "../refusal";

/** Every file of an imported folder, created at once (F-414, ADR 0128); the inverse deletes them. */
export function importFolder(
  state: EditState,
  command: ImportFolder,
): TextPatch[] {
  const folder = command.folder.endsWith("/")
    ? command.folder.slice(0, -1)
    : command.folder;
  const folderProblem = newFolderProblem(folder, state.model.tree);
  if (folderProblem !== null)
    throw new EditRefusal("invalid", folderProblem, folder);
  if (command.files.length === 0)
    throw new EditRefusal(
      "invalid",
      `There are no files to import into ${folder}. Nothing was changed.`,
      folder,
    );
  const paths = new Set<string>();
  for (const file of command.files) {
    const path = joinFolder(folder, file.path);
    const problem = newPathProblem(path, state.model.tree);
    if (problem !== null) throw new EditRefusal("invalid", problem, path);
    if (paths.has(path))
      throw new EditRefusal("invalid", `${path} is listed twice.`, path);
    paths.add(path);
  }
  for (const path of paths)
    for (const ancestor of ancestorsOf(path))
      if (paths.has(ancestor))
        throw new EditRefusal(
          "invalid",
          `${ancestor} is a file, so it can't hold ${path.slice(ancestor.length + 1)}.`,
          path,
        );
  return command.files.map((file): TextPatch => {
    const path = joinFolder(folder, file.path);
    return file.bytes !== undefined
      ? { kind: "create", path, bytes: file.bytes }
      : { kind: "create", path, text: file.text };
  });
}
