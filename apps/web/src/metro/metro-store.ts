// The metro map's UI state (F-607, F-727, FI-54, AR-30): the project's maps, the editor's newest drawing, and the
// background redraw. It holds no project data. While the editor isn't open for the main map and its SVG is missing or
// was rendered from another `.mmd` (the marker hash differs), it renders the map in the metro worker after a pause and
// has the engine write the SVG beside the project's files. A map nf-builder didn't make, or whose SVG is the user's
// own, is never written.
import {
  isBuiltMap,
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
import type { Drawing } from "./editor-controller";
import type { MetroRenderer } from "./metro-client";
import { candidateMmds, hasMetroLine } from "./metro-files";

export type MetroStatus = "idle" | "loading" | "rendering" | "error";

/** A larger `.mmd` isn't looked into for metro directives (the main map is listed by name). */
const LARGEST_SCANNED = 1_000_000;

/** What the editor last drew, of which file. */
export type EditorDrawing = Drawing & { readonly path: string };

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
  /** The project's metro maps, the main one first; null until read. */
  readonly maps: readonly string[] | null;
  /** The editor's newest drawing, while it is of the text its file has; else null. */
  readonly drawing: EditorDrawing | null;
  /** The map the editor is open for, which draws it instead of this store. */
  readonly editing: string | null;
}

interface MetroActions {
  /** Reads which `.mmd` files are metro maps; only reads text. */
  scan(): Promise<void>;
  /** The editor is open for this file; the returned function says it no longer is. */
  edit(path: string): () => void;
  /** The editor drew `path`. */
  setDrawing(path: string, drawing: Drawing): void;
  /** Files changed: a drawing of an earlier text no longer counts. */
  changed(
    files: readonly { readonly path: string; readonly text: string | null }[],
  ): void;
  /** Another project: forgets the maps and the drawing. */
  reset(): void;
  /** Looks at the `.mmd` and the SVG as of `revision` and starts drawing when the SVG is stale. */
  check(): Promise<void>;
}

export interface MetroStoreDeps {
  readonly read: (path: string) => Promise<string | null>;
  /** The project's files, for the maps among them. */
  readonly list: () => Promise<
    readonly { readonly path: string; readonly binary?: boolean }[]
  >;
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
  return createStore<MetroState & MetroActions>()((set, get) => {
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
      mmd !== null && isBuiltMap(mmd) && (await deps.stations()) > 0;
    const foreign = (f: MetroFiles): boolean =>
      f.svg !== null && svgSourceHash(f.svg) === null;
    const current = (f: MetroFiles): boolean =>
      f.mmd !== null &&
      f.svg !== null &&
      svgSourceHash(f.svg) === metroHash(f.mmd);

    /** What a render that starts now is: the first one loads the renderer. */
    const busy = (): MetroStatus =>
      renderer === undefined ? "loading" : "rendering";
    const boot = async (): Promise<MetroRenderer> => {
      try {
        // the drawing state says what is happening; the step names aren't shown
        renderer ??= deps.renderer(() => undefined);
        return await renderer;
      } catch (error) {
        // the renderer could not be made: the next render makes it again
        void renderer?.then(
          (r) => r.dispose(),
          () => undefined,
        );
        renderer = undefined;
        throw error;
      }
    };
    const reasonOf = (error: unknown): string =>
      error instanceof Error ? error.message : String(error);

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
        set({ status: busy(), message: null });
        made = await boot();
      } catch (error) {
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
      if (mine === seq) set({ status: "error", message: reasonOf(error) });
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
        get().editing === METRO_MMD_PATH ||
        readOnly() ||
        foreign(files) ||
        hidden() ||
        files.mmd === null ||
        !isBuiltMap(files.mmd) ||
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

    let scans = 0;
    let editors = 0;
    let drawn: EditorDrawing | null = null;
    /** The text of each file the editor was open for, as it is now. */
    const texts = new Map<string, string | null>();
    const ofNow = (): EditorDrawing | null =>
      drawn !== null && texts.get(drawn.path) === drawn.source ? drawn : null;

    return {
      maps: null,
      drawing: null,
      scan: async () => {
        const mine = ++scans;
        const files = await deps.list();
        const binary = new Set(
          files.filter((f) => f.binary).map((f) => f.path),
        );
        const maps: string[] = [];
        for (const path of candidateMmds(files)) {
          if (binary.has(path)) continue;
          if (path !== METRO_MMD_PATH) {
            const text = await deps.read(path);
            if (
              text === null ||
              text.length > LARGEST_SCANNED ||
              !hasMetroLine(text)
            )
              continue;
          }
          maps.push(path);
        }
        if (mine === scans) set({ maps });
      },
      edit: (path) => {
        const mine = ++editors;
        set({ editing: path });
        const known = texts.get(path);
        void deps.read(path).then((text) => {
          // a change announced while it was read is newer
          if (texts.get(path) !== known) return;
          texts.set(path, text);
          set({ drawing: ofNow() });
        });
        // what is scheduled or being drawn here is dropped
        if (path === METRO_MMD_PATH) void check();
        return () => {
          if (mine !== editors || get().editing === null) return;
          set({ editing: null });
          void check();
        };
      },
      setDrawing: (path, drawing) => {
        drawn = { ...drawing, path };
        set({ drawing: ofNow() });
      },
      changed: (files) => {
        for (const file of files)
          if (texts.has(file.path)) texts.set(file.path, file.text);
        set({ drawing: ofNow() });
      },
      reset: () => {
        scans++;
        drawn = null;
        texts.clear();
        set({ maps: null, drawing: null });
      },
      editing: null,
      files: null,
      foreignSvg: false,
      stations: 0,
      status: "idle",
      message: null,
      check,
    };
  });
}

let store: StoreApi<MetroState & MetroActions> | undefined;

function metroStore(): StoreApi<MetroState & MetroActions> {
  store ??= createMetroStore({
    read: (path) => getEngine().readFile(path),
    list: async () => {
      const listed = await getEngine().listFiles();
      return "files" in listed ? listed.files : [];
    },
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

export const editMetro = (path: string): (() => void) =>
  metroStore().getState().edit(path);
export const setMetroDrawing = (path: string, drawing: Drawing): void =>
  metroStore().getState().setDrawing(path, drawing);

export function useMetro<T>(
  selector: (state: MetroState & MetroActions) => T,
): T {
  return useStore(metroStore(), selector);
}

/** Starts watching from `main.tsx`: a project opening, a change that touches a map, and the page becoming visible again. */
export function startMetro(): void {
  const check = () => {
    const summary = canvasStore.getState().summary;
    if (summary === null) return;
    void metroStore().getState().check();
    void metroStore().getState().scan();
  };
  onEngineChange((change) => {
    const paths = change.files.map((f) => f.path);
    const state = metroStore().getState();
    // the SVG too, when it goes or becomes the user's: a drawing the builder wrote itself needs no second look
    const picture = change.files.some(
      (f) =>
        f.path === METRO_SVG_PATH &&
        (f.text === null || svgSourceHash(f.text) === null),
    );
    if (picture || paths.includes(METRO_MMD_PATH)) void state.check();
    // a nextflow.config makes its folder a pipeline of its own
    if (paths.some((p) => p.endsWith(".mmd") || p.endsWith("nextflow.config")))
      void state.scan();
    state.changed(change.files);
  });
  let session = canvasStore.getState().session;
  canvasStore.subscribe((state) => {
    if (state.session !== session) {
      metroStore().getState().reset();
      if (state.summary !== null) check();
    }
    session = state.session;
  });
  if (typeof document !== "undefined")
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) check();
    });
}
