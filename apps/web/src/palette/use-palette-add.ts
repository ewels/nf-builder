// Adding a palette item to the canvas, and what to tell the user about it (F-301, UX-15, QA-11). The message is shared,
// so a drop on the canvas and a key press on a palette item reach the same toast.
import {
  type IncludeChoice,
  isOperatorKey,
  needsPicker,
  type Point,
  paletteAction,
} from "@nf-builder/engine";
import { canvasStore } from "../canvas/canvas-store";
import { flashPlugin } from "../canvas/plugin-strip";
import { activeViewport } from "../canvas/viewport";
import { filesStore } from "../files/files-store";
import { pluginStore } from "../registry/plugin-store";
import { registryNameOf } from "../registry/registry-insert";
import { REGISTRY_PLUGIN_KEY } from "../registry/registry-lists";
import { registryStore } from "../registry/registry-store";
import { toast } from "../ui/toast-store";
import { includePickerStore } from "./include-picker-store";
import { parseProjectKey } from "./project-section";

interface AddedItem {
  readonly key: string;
  readonly label?: string;
}

// what an add did is a toast; the same key replaces the last one, which is announced again (F-319, UX-15, QA-11)
const say = (
  text: string,
  tone: "success" | "error" = "success",
  action?: { label: string; run(): void },
): void => {
  toast({ text, tone, key: "palette-add", action });
};

/** What an Include pipeline from GitHub did: reveals the folder in the Files view and shows the add's toast (F-414, UX-15, QA-11). */
export function pipelineIncluded(outcome: {
  readonly path: string | null;
  readonly summary: string;
}): void {
  if (outcome.path !== null) filesStore.getState().reveal(outcome.path);
  say(outcome.summary);
}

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

/**
 * Inserts a registry module into the active workflow tab with its node centred at `at` (the viewport centre when
 * absent), and says what happened (F-504, IO-32, UX-15, QA-11).
 */
export async function insertRegistryModule(
  name: string,
  at?: Point | null,
): Promise<void> {
  const state = canvasStore.getState();
  const tab = state.activeTab ?? "";
  const centre =
    at === undefined ? (activeViewport(tab)?.centre() ?? null) : at;
  const outcome = await state.insertFromRegistry({
    module: name,
    tab,
    at: centre,
  });
  if (outcome.ok && outcome.path !== null)
    filesStore.getState().reveal(outcome.path);
  say(
    outcome.ok ? outcome.summary : outcome.message,
    outcome.ok ? "success" : "error",
  );
}

/** Inserts the operator `item` into the edge `edge` of the active tab, the chain it makes centred at `at`, and says what happened (F-308). */
async function insertInto(
  item: AddedItem,
  edge: string,
  at: Point | null,
): Promise<void> {
  const state = canvasStore.getState();
  const outcome = await state.insertOperator({
    item: item.key,
    label: item.label ?? item.key,
    tab: state.activeTab ?? "",
    edge,
    at,
  });
  say(
    outcome.ok ? outcome.summary : outcome.message,
    outcome.ok ? "success" : "error",
  );
}

/** An operator dropped on the canvas: into the edge under the drop, else a hint to drop it on one (F-308, UX-15). */
export async function paletteDropOperator(
  item: AddedItem,
  edge: string | null,
  at: Point,
): Promise<void> {
  if (edge === null) {
    say("Drop an operator on an edge to insert it.", "error");
    return;
  }
  await insertInto(item, edge, at);
}

/** Adds `item` to the active workflow tab with its centre at `at` (a flow point), or lets the layout place it. */
export async function paletteAdd(
  item: AddedItem,
  at: Point | null,
  choice?: IncludeChoice,
): Promise<void> {
  if (item.key.startsWith(REGISTRY_PLUGIN_KEY)) {
    await addRegistryPlugin(item.key.slice(REGISTRY_PLUGIN_KEY.length));
    return;
  }
  // a declaration of the project's own scripts: include it (or call it) with the source already chosen
  const local = parseProjectKey(item.key);
  if (local !== null) {
    await paletteAdd({ key: "include", label: local.name }, at, local);
    return;
  }
  const module = registryNameOf(item.key);
  if (module !== null) {
    await insertRegistryModule(module, at);
    return;
  }
  const action = paletteAction(item);
  const label = item.label ?? item.key;
  if (action === null) {
    say(`${label} can't be added from the palette yet.`, "error");
    return;
  }
  const state = canvasStore.getState();
  const tabId = state.activeTab ?? "";
  // an operator goes into the edge selected on the canvas, by key or click; the layout places the chain (F-308, UX-15)
  if (isOperatorKey(item.key)) {
    if (state.selectedEdge === null)
      say(
        `Select an edge on the canvas, then press Enter to insert ${label}.`,
        "error",
      );
    else await insertInto(item, state.selectedEdge, null);
    return;
  }
  if (needsPicker(action) && choice === undefined) {
    // Include and Include pipeline can't guess their source, so a dialog asks first (an exception to ADR 0060, ADR 0076)
    const kind = action.kind === "include" ? "include" : "pipeline";
    const listed = await state.includeCandidates(tabId, kind);
    if (!listed.ok) {
      say(
        `Couldn't add ${label}: ${listed.message} Nothing was changed.`,
        "error",
      );
      return;
    }
    includePickerStore.getState().show({
      item,
      kind,
      candidates: listed.candidates,
      at,
    });
    return;
  }
  const outcome = await state.addFromPalette({
    item: item.key,
    label,
    tab: tabId,
    at,
    ...(choice ? { choice } : {}),
  });
  if (!outcome.ok) {
    say(outcome.message, "error");
    return;
  }
  if (outcome.path !== null) filesStore.getState().reveal(outcome.path);
  say(outcome.summary);
  // the config file opens after the toast, on the Config page: the scope is the thing the user asked for (ADR 0061, 0132)
  if (outcome.open !== null) await state.openFile(outcome.open);
}
