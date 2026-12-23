// The metro map's UI state (F-607, FI-54, AR-30): whether the SVG is being drawn and why it failed. It holds no project
// data. When the SVG is missing or was rendered from another `.mmd` (the marker hash differs), it renders the map in
// the metro worker after a pause and has the engine write the SVG beside the project's files.
import {
  METRO_MMD_PATH,
  METRO_SVG_PATH,
  metroHash,
  readMetroHeader,
  svgSourceHash,
} from "@nf-builder/engine";
import { useStore } from "zustand";
import { createStore, type StoreApi } from "zustand/vanilla";
import { canvasStore } from "../canvas/canvas-store";
import { getEngine, onEngineChange } from "../engine/engine-client";
import { isReadOnly } from "../read-only/read-only-store";
import type { MetroRenderer } from "./metro-client";

export type MetroStatus = "idle" | "loading" | "rendering" | "error";

export interface MetroFiles {
  readonly mmd: string | null;
  readonly svg: string | null;
}

interface MetroState {
  /** The two files as last read, for the Metro map page; null before the first look. */
  readonly files: MetroFiles | null;
  /** The SVG at the metro path isn't the builder's own, so it is never replaced. */
  readonly foreignSvg: boolean;
  /** Stations the entry workflow gives the map (the engine's count). */
  readonly stations: number;
  readonly status: MetroStatus;
  /** Progress text while loading, the reason when `error`. */
  readonly message: string | null;
  /** The Map settings strip is shown; for this session only (F-723). */
  readonly settingsOpen: boolean;
}

interface MetroActions {
  setSettingsOpen(open: boolean): void;
  /** Looks at the `.mmd` and the SVG as of `revision` and starts drawing when the SVG is stale. */
  check(): Promise<void>;
}

export interface MetroStoreDeps {
  readonly read: (path: string) => Promise<string | null>;
  /** The stations the entry workflow gives the map; nf-metro refuses a map without one. */
  readonly stations: () => Promise<number>;
  /** Resolves to the refusal's code and message, or null when written. */
  readonly write: (write: {
    mmd: string;
    svg: string;
  }) => Promise<{ code: string; message: string } | null>;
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

    const readFiles = async (): Promise<MetroFiles> => {
      const [mmd, svg] = await Promise.all([
        deps.read(METRO_MMD_PATH),
        deps.read(METRO_SVG_PATH),
      ]);
      return { mmd, svg };
    };
    /** Only a map the builder generated is drawn: an unmarked file is the user's own. */
    const drawable = async (mmd: string | null): Promise<boolean> =>
      mmd !== null &&
      readMetroHeader(mmd) !== null &&
      (await deps.stations()) > 0;
    const foreign = (f: MetroFiles): boolean =>
      f.svg !== null && svgSourceHash(f.svg) === null;
    const current = (f: MetroFiles): boolean =>
      f.mmd !== null &&
      f.svg !== null &&
      svgSourceHash(f.svg) === metroHash(f.mmd);

    const draw = async (mine: number): Promise<void> => {
      const files = await readFiles();
      if (mine !== seq) return;
      set({ files, foreignSvg: foreign(files) });
      const mmd = files.mmd;
      if (
        mmd === null ||
        foreign(files) ||
        !(await drawable(mmd)) ||
        current(files)
      ) {
        if (mine === seq) set({ status: "idle", message: null });
        return;
      }
      let made: MetroRenderer;
      try {
        const warm = renderer !== undefined;
        set({
          status: warm ? "rendering" : "loading",
          message: null,
        });
        // the drawing state says what is happening; the step names aren't shown
        renderer ??= deps.renderer(() => undefined);
        made = await renderer;
      } catch (error) {
        // the renderer could not be made: the next render makes it again
        void renderer?.then(
          (r) => r.dispose(),
          () => undefined,
        );
        renderer = undefined;
        fail(mine, error);
        return;
      }
      try {
        const svg = await made.render(mmd);
        if (mine !== seq) return;
        const refusal = await deps.write({ mmd, svg });
        if (mine !== seq) return;
        set({ files: await readFiles(), status: "idle", message: null });
        // the map changed while it was being drawn: look again (any other refusal would only repeat)
        if (refusal?.code === "stale") void check();
      } catch (error) {
        // a failed render leaves the booted renderer as it is
        fail(mine, error);
      }
    };

    const fail = (mine: number, error: unknown): void => {
      if (mine === seq)
        set({
          status: "error",
          message: error instanceof Error ? error.message : String(error),
        });
    };

    const check = async (): Promise<void> => {
      const mine = ++seq;
      if (handle !== undefined) clearTimer(handle);
      handle = undefined;
      const files = await readFiles();
      if (mine !== seq) return;
      const stations = files.mmd === null ? 0 : await deps.stations();
      if (mine !== seq) return;
      set({ files, stations, foreignSvg: foreign(files) });
      if (
        readOnly() ||
        foreign(files) ||
        hidden() ||
        files.mmd === null ||
        readMetroHeader(files.mmd) === null ||
        stations === 0 ||
        current(files)
      ) {
        set({ status: "idle", message: null });
        return;
      }
      handle = setTimer(() => {
        handle = undefined;
        void draw(mine);
      }, delay);
    };

    return {
      files: null,
      foreignSvg: false,
      stations: 0,
      status: "idle",
      message: null,
      check,
      settingsOpen: true,
      setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
    };
  });
}

let store: StoreApi<MetroState & MetroActions> | undefined;

function metroStore(): StoreApi<MetroState & MetroActions> {
  store ??= createMetroStore({
    read: (path) => getEngine().readFile(path),
    stations: async () => {
      const preview = await getEngine().metroPreview();
      return "stations" in preview ? preview.stations : 0;
    },
    write: async (write) => {
      const result = await getEngine().setMetroSvg(write);
      return "ok" in result && result.ok === false
        ? { code: result.code, message: result.message }
        : null;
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
    if (summary !== null) void metroStore().getState().check();
  };
  onEngineChange((change) => {
    if (change.files.some((f) => f.path === METRO_MMD_PATH))
      void metroStore().getState().check();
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
