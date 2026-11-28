// Adding a palette item to the canvas, and what to tell the user about it (F-301, UX-15, QA-11). The message is shared,
// so a drop on the canvas and a key press on a palette item reach the same toast.
import { type Point, paletteAction } from "@nf-builder/engine";
import { canvasStore } from "../canvas/canvas-store";
import { flashPlugin } from "../canvas/plugin-strip";
import { filesStore } from "../files/files-store";
import { pluginStore } from "../registry/plugin-store";
import { REGISTRY_PLUGIN_KEY } from "../registry/registry-lists";
import { registryStore } from "../registry/registry-store";
import { toast } from "../ui/toast-store";

interface AddedItem {
  readonly key: string;
  readonly label?: string;
}

// what an add did is a toast; the same key replaces the last one, which is announced again (F-319, UX-15, QA-11)
const say = (
  text: string,
  tone: "success" | "error" = "success",
  action?: { label: string; run(): void },
): string => toast({ text, tone, key: "palette-add", action });

/** Adds a registry plugin to `nextflow.config` at the snapshot's release, and says so (F-505, IO-33, UX-15, QA-11). */
export async function addRegistryPlugin(id: string): Promise<void> {
  const registry = registryStore.getState().state;
  const listed =
    registry.status === "ready"
      ? registry.index.plugins.find((p) => p.id === id)
      : undefined;
  if (listed === undefined) {
    say(
      `Couldn't add ${id}: the registry isn't loaded. Nothing was changed.`,
      "error",
    );
    return;
  }
  if (pluginStore.getState().declared.some((p) => p.id === id)) {
    say(`${id} is already in nextflow.config.`);
    return;
  }
  const outcome = await canvasStore
    .getState()
    .addPlugin({ id, version: listed.version });
  if (!outcome.ok) {
    say(outcome.message, "error");
    return;
  }
  // no tab switch: the toast offers the config, and the plugin's chip stands out on the canvas (UX-15, ADR 0065)
  flashPlugin(id);
  say(`Added plugin ${id}@${outcome.version} to nextflow.config.`, "success", {
    label: "Open configuration",
    run: () => void canvasStore.getState().openFile("nextflow.config"),
  });
}

/** Adds `item` to the active workflow tab with its centre at `at` (a flow point), or lets the layout place it. */
export async function paletteAdd(
  item: AddedItem,
  at: Point | null,
): Promise<void> {
  if (item.key.startsWith(REGISTRY_PLUGIN_KEY)) {
    await addRegistryPlugin(item.key.slice(REGISTRY_PLUGIN_KEY.length));
    return;
  }
  if (paletteAction(item) === null) {
    say(
      `${item.label ?? item.key} can't be added from the palette yet.`,
      "error",
    );
    return;
  }
  const state = canvasStore.getState();
  const tab = state.tabs.find((t) => t.id === state.activeTab);
  const outcome = await state.addFromPalette({
    item: item.key,
    tab: state.activeTab ?? "",
    at,
  });
  if (!outcome.ok) {
    say(outcome.message, "error");
    return;
  }
  filesStore.getState().reveal(outcome.path);
  const where =
    tab?.workflow == null ? "the entry workflow" : `workflow ${tab.workflow}`;
  say(`Added ${item.key} ${outcome.name} to ${where}.`);
}

export function usePaletteAdd(): { add: typeof paletteAdd } {
  return { add: paletteAdd };
}
