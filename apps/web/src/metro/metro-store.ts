// The metro map's UI state (F-607, FI-54, AR-30): whether the SVG is being drawn and why it failed. It holds no project
// data. When the SVG is missing or was rendered from another `.mmd` (the marker hash differs), it renders the map in
// the metro worker after a pause and has the engine write the SVG beside the project's files.
import {
  METRO_MMD_PATH,
  METRO_SVG_PATH,
  metroHash,
  svgSourceHash,
} from "@nf-builder/engine";
import { useStore } from "zustand";
import { createStore, type StoreApi } from "zustand/vanilla";
import { canvasStore } from "../canvas/canvas-store";
import { getEngine, onEngineChange } from "../engine/engine-client";
import { isReadOnly } from "../read-only/read-only-store";
import type { MetroRenderer } from "./metro-client";
import { LOADING_TEXT } from "./runtime";

export type MetroStatus = "idle" | "loading" | "rendering" | "error";

interface MetroState {
  readonly status: MetroStatus;
  /** Progress text while loading, the reason when `error`. */
  readonly message: string | null;
}

interface MetroActions {
  /** Looks at the `.mmd` and the SVG as of `revision` and starts drawing when the SVG is stale. */
  check(revision: number): Promise<void>;
}

export interface MetroStoreDeps {
  readonly read: (path: string) => Promise<string | null>;
  /** Resolves to a refusal's message, or null when written. */
  readonly write: (write: {
    mmd: string;
    svg: string;
  }) => Promise<string | null>;
  /** The renderer, made on first use; default: the lazy chunk. */
  readonly renderer: (
    onProgress: (detail: string) => void,
  ) => Promise<MetroRenderer>;
  readonly readOnly?: () => boolean;
  readonly hidden?: () => boolean;
  /** Default 1500 ms. */
  readonly debounceMs?: number;
  readonly setTimer?: (fn: () => void, ms: number) => unknown;
  readonly clearTimer?: (handle: unknown) => void;
}

/** A station is a line `id[Label]` of the map; nf-metro refuses a map without one. */
export const hasStations = (mmd: string): boolean =>
  /^\s*[A-Za-z_][A-Za-z0-9_]*\s*\[[^\]\n]*\]\s*$/m.test(mmd);

export function createMetroStore(
  deps: MetroStoreDeps,
): StoreApi<MetroState & MetroActions> {
  const readOnly = deps.readOnly ?? isReadOnly;
  const hidden =
    deps.hidden ?? (() => typeof document !== "undefined" && document.hidden);
  const delay = deps.debounceMs ?? 1500;
  const setTimer = deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = deps.clearTimer ?? ((h) => clearTimeout(h as number));
  return createStore<MetroState & MetroActions>()((set) => {
    let handle: unknown;
    let seq = 0;
    let renderer: Promise<MetroRenderer> | undefined;

    const draw = async (mine: number): Promise<void> => {
      const mmd = await deps.read(METRO_MMD_PATH);
      if (mine !== seq || mmd === null || !hasStations(mmd)) {
        if (mine === seq) set({ status: "idle", message: null });
        return;
      }
      const svg = await deps.read(METRO_SVG_PATH);
      if (svg !== null && svgSourceHash(svg) === metroHash(mmd)) {
        set({ status: "idle", message: null });
        return;
      }
      try {
        const warm = renderer !== undefined;
        set({
          status: warm ? "rendering" : "loading",
          message: warm ? null : LOADING_TEXT,
        });
        renderer ??= deps.renderer((detail) => {
          if (mine === seq) set({ status: "loading", message: detail });
        });
        const made = await (await renderer).render(mmd);
        if (mine !== seq) return;
        const refusal = await deps.write({ mmd, svg: made });
        if (mine !== seq) return;
        set({ status: "idle", message: null });
        // the map changed while it was being drawn: look again
        if (refusal !== null) void check(0);
      } catch (error) {
        renderer = undefined;
        if (mine === seq)
          set({
            status: "error",
            message: error instanceof Error ? error.message : String(error),
          });
      }
    };

    const check = async (_revision: number): Promise<void> => {
      const mine = ++seq;
      if (handle !== undefined) clearTimer(handle);
      handle = undefined;
      if (readOnly() || hidden()) {
        set({ status: "idle", message: null });
        return;
      }
      const mmd = await deps.read(METRO_MMD_PATH);
      if (mine !== seq) return;
      if (mmd === null || !hasStations(mmd)) {
        set({ status: "idle", message: null });
        return;
      }
      const svg = await deps.read(METRO_SVG_PATH);
      if (mine !== seq) return;
      if (svg !== null && svgSourceHash(svg) === metroHash(mmd)) {
        set({ status: "idle", message: null });
        return;
      }
      handle = setTimer(() => {
        handle = undefined;
        void draw(mine);
      }, delay);
    };

    return { status: "idle", message: null, check };
  });
}

let store: StoreApi<MetroState & MetroActions> | undefined;

function metroStore(): StoreApi<MetroState & MetroActions> {
  store ??= createMetroStore({
    read: (path) => getEngine().readFile(path),
    write: async (write) => {
      const result = await getEngine().setMetroSvg(write);
      return "ok" in result && result.ok === false ? result.message : null;
    },
    renderer: async (onProgress) =>
      (await import("./metro-client")).createMetroRenderer({ onProgress }),
  });
  return store;
}

export function useMetro<T>(
  selector: (state: MetroState & MetroActions) => T,
): T {
  return useStore(metroStore(), selector);
}

/** Starts watching from `main.tsx`: a project opening, a change that touches the `.mmd`, and the page becoming visible again. */
export function startMetro(): void {
  const check = () => {
    const summary = canvasStore.getState().summary;
    if (summary !== null) void metroStore().getState().check(summary.revision);
  };
  onEngineChange((change) => {
    if (change.files.some((f) => f.path === METRO_MMD_PATH))
      void metroStore().getState().check(change.revision);
  });
  let session = canvasStore.getState().session;
  canvasStore.subscribe((state) => {
    if (state.session !== session && state.summary !== null) check();
    session = state.session;
  });
  if (typeof document !== "undefined")
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) check();
    });
}
