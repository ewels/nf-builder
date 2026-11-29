// What can be done to a row of the Files view, in one list (F-313, UX-26, UX-70): the context menu shows it, and the keys
// call the same handlers. Pure: what the view knows is passed in.
import {
  type FileTreeRow,
  protectedPathReason,
  type RegistryFolder,
} from "@nf-builder/engine";
import type { MenuAction } from "../ui/context-menu";

export interface FileActionHandlers {
  rename(path: string): void;
  move(path: string): void;
  remove(path: string): void;
}

/** Rename, Move to and Delete for a row, each disabled with its reason when the engine would refuse it (ADR 0075). */
export function fileActionsFor(
  row: FileTreeRow,
  state: {
    readonly readOnly: boolean;
    readonly registry: readonly RegistryFolder[];
    readonly run: FileActionHandlers;
  },
): readonly MenuAction[] {
  if (state.readOnly) return [];
  const { path } = row;
  const { registry, run } = state;
  return [
    {
      id: "rename",
      label: "Rename…",
      shortcut: "F2",
      disabled: protectedPathReason(path, registry, "rename"),
      run: () => run.rename(path),
    },
    {
      id: "move",
      label: "Move to…",
      disabled: protectedPathReason(path, registry, "move"),
      run: () => run.move(path),
    },
    {
      id: "delete",
      label: "Delete",
      shortcut: "Delete",
      disabled: protectedPathReason(path, registry, "delete"),
      removes: true,
      run: () => run.remove(path),
    },
  ];
}
