// MakeLocalCopy (F-506, FI-22, ADR 0091): a registry module folder, which is read-only, becomes a local module. The
// files move as `moveFile` moves them, so every include that named the folder is rewritten in the same command.
import type { MakeLocalCopy, TextPatch } from "@nf-builder/lang-core";
import { registryFoldersOf } from "../../files/registry";
import { localCopyFolder } from "../../registry/status";
import type { EditState } from "../apply";
import { EditRefusal } from "../refusal";
import { movePatches } from "./move-file";

/** Where the copy of `command.folder` goes, or throws the refusal the command would give. */
function target(
  state: EditState,
  command: MakeLocalCopy,
): { from: string; to: string } {
  const { model } = state;
  const registry = registryFoldersOf(model);
  const folder = registry.find((f) => f.path === command.folder);
  if (!folder)
    throw new EditRefusal(
      "invalid",
      `${command.folder} isn't a registry module folder, so there is nothing to copy.`,
      command.folder,
    );
  const outer = registry.find(
    (f) => f !== folder && folder.path.startsWith(`${f.path}/`),
  );
  if (outer)
    throw new EditRefusal(
      "invalid",
      `${folder.module} is part of ${outer.module}. Make a local copy of ${outer.module} first.`,
      folder.path,
    );
  return { from: folder.path, to: localCopyFolder(folder, model.tree) };
}

/** The folder move a `makeLocalCopy` makes, for the layout carry and the tabs (F-506); null when it would be refused. */
export function localCopyMove(
  state: EditState,
  command: MakeLocalCopy,
): { from: string; to: string } | null {
  try {
    return target(state, command);
  } catch {
    return null;
  }
}

export function makeLocalCopy(
  state: EditState,
  command: MakeLocalCopy,
): TextPatch[] {
  const { from, to } = target(state, command);
  return movePatches(state, from, to, true);
}
