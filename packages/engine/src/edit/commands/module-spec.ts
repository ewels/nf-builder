// The meta.yml commands (F-604, FI-20, FI-21). Stubs until the derivation (from-script, merge) and the printer are in.
import type {
  SetModuleSpecField,
  TextPatch,
  UpdateModuleSpec,
} from "@nf-builder/lang-core";
import type { EditState } from "../apply";
import { EditRefusal } from "../refusal";

export function updateModuleSpec(
  _state: EditState,
  command: UpdateModuleSpec,
): TextPatch[] {
  throw new EditRefusal(
    "invalid",
    "Update from process isn't available yet.",
    command.path,
  );
}

export function setModuleSpecField(
  _state: EditState,
  command: SetModuleSpecField,
): TextPatch[] {
  throw new EditRefusal(
    "invalid",
    "Editing meta.yml fields isn't available yet.",
    command.path,
  );
}
