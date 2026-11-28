// The plugins the project declares, as chips above the default workflow's canvas (F-319, IO-33, UX-31). It sits outside
// React Flow, so no node or projection changes; a chip opens `nextflow.config`.
import type { DeclaredPlugin } from "@nf-builder/engine";
import type { JSX } from "react";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { usePlugins } from "../registry/plugin-store";
import { useWorkspace } from "./canvas-store";

const FLASH_MS = 3000;

/** The plugin added last, for three seconds, so its chip can stand out. */
export const pluginFlash = createStore<{ id: string | null }>()(() => ({
  id: null,
}));
let timer: ReturnType<typeof setTimeout> | null = null;

export function flashPlugin(id: string): void {
  if (timer !== null) clearTimeout(timer);
  pluginFlash.setState({ id });
  timer = setTimeout(() => {
    timer = null;
    pluginFlash.setState({ id: null });
  }, FLASH_MS);
}

const chipLabel = (p: DeclaredPlugin): string =>
  p.version === null ? p.id : `${p.id}@${p.version}`;

export function PluginStrip({
  declared,
  fresh,
  onOpen,
}: {
  readonly declared: readonly DeclaredPlugin[];
  /** The id of the plugin just added. */
  readonly fresh: string | null;
  readonly onOpen: () => void;
}): JSX.Element | null {
  if (declared.length === 0) return null;
  return (
    <section className="plugin-strip" aria-label="Plugins">
      <span className="plugin-strip-title">Plugins</span>
      {declared.map((p) => (
        <button
          key={p.id}
          type="button"
          className="plugin-chip"
          data-new={p.id === fresh ? "" : undefined}
          title="Open nextflow.config"
          aria-label={`${chipLabel(p)}, opens the configuration`}
          onClick={onOpen}
        >
          {chipLabel(p)}
        </button>
      ))}
    </section>
  );
}

/** The strip of the open project: the declared plugins, and a chip click opens the root config. */
export function PluginStripHost(): JSX.Element | null {
  const declared = usePlugins((s) => s.declared);
  const fresh = useStore(pluginFlash, (s) => s.id);
  const openFile = useWorkspace((s) => s.openFile);
  return (
    <PluginStrip
      declared={declared}
      fresh={fresh}
      onOpen={() => void openFile("nextflow.config")}
    />
  );
}
