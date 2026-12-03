// UpdateInclude (F-323, UX-41, AR-21): the Configure form of an include statement becomes its text.
import type { TextPatch, UpdateInclude } from "@nf-builder/lang-core";
import type { EditState } from "../apply";
import { EditRefusal } from "../refusal";

export function updateInclude(
  _state: EditState,
  command: UpdateInclude,
): TextPatch[] {
  throw new EditRefusal(
    "invalid",
    "Editing an include isn't supported yet.",
    command.path,
  );
}
