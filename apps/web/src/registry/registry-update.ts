// Update a registry module (F-507, UX-32): the release is fetched from the snapshot, then one UpdateRegistryModule.
import type { RegistryStatus } from "@nf-builder/engine";
import { canvasStore } from "../canvas/canvas-store";
import { filesStore } from "../files/files-store";
import { isReadOnly, READ_ONLY_REFUSAL } from "../read-only/read-only-store";
import { toast } from "../ui/toast-store";
import { release } from "./registry-status";

export async function updateRegistryFolder(
  status: RegistryStatus,
): Promise<void> {
  if (isReadOnly()) {
    toast({ text: READ_ONLY_REFUSAL, tone: "error", key: "files-change" });
    return;
  }
  if (status.latest === null) return;
  const found = await release(status.module, status.latest);
  if (found === null) {
    toast({
      text: `Couldn't update ${status.module}: the registry snapshot has no bundle for ${status.latest}. Nothing was changed.`,
      tone: "error",
      key: "files-change",
    });
    return;
  }
  await filesStore.getState().updateRegistryModule(status.path, found.files, {
    folder: "",
    session: canvasStore.getState().session,
  });
}
