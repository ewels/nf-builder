// The metro map's UI state (F-607, FI-54, AR-30): whether the SVG is being drawn and why it failed. It holds no project
// data. When the SVG is missing or was rendered from another `.mmd` (the marker hash differs), it renders the map in
// the metro worker after a pause and has the engine write the SVG beside the project's files. A map nf-builder didn't
// make, or whose SVG is the user's own, is drawn for the open page only and never written (F-724).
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
import { candidateMmds, hasMetroLine, withoutLogo } from "./metro-files";

export type MetroStatus = "idle" | "loading" | "rendering" | "error";

/** Drawings kept in memory, by the hash of the text they were drawn from. */
const KEPT = 8;
/** A larger `.mmd` isn't looked into for metro directives (the main map is listed by name). */
const LARGEST_SCANNED = 1_000_000;

/** A drawing held for the open page only. */
export interface MemoryDrawing {
  readonly path: string;
  /** The file's text the drawing is, or is to be, of. */
  readonly text: string;
  /** The newest drawing there is; while a newer text is drawn, the earlier one. */
  readonly svg: string | null;
  readonly status: MetroStatus;
  readonly message: string | null;
  readonly logoLeftOut: boolean;
}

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
  /** The project's metro maps, the main one first; null until read. */
  readonly maps: readonly string[] | null;
  /** The drawing of the shown map when it is drawn in memory; null otherwise. */
  readonly drawing: MemoryDrawing | null;
}

interface MetroActions {
  /** Reads which `.mmd` files are metro maps; only reads text. */
  scan(): Promise<void>;
  /** The open page asks for this file; the returned function releases it. */
  show(path: string): () => void;
  /** Files changed: the shown map is looked at again. */
  changed(paths: readonly string[]): void;
  /** Another project: forgets the maps and the drawings. */
  reset(): void;
  setSettingsOpen(open: boolean): void;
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
      mmd !== null &&
      readMetroHeader(mmd) !== null &&
      (await deps.stations()) > 0;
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

    // the drawing held in memory for the open page
    const cache = new Map<string, string>();
    let shown: { readonly path: string } | null = null;
    /** The text being drawn or drawn; null when the next one starts at once. */
    let wanted: string | null = null;
    let reads = 0;
    let turn = 0;
    let wait: unknown;
    let scans = 0;

    /** Drops what is scheduled or running for the shown map; a late result is discarded. */
    const forget = (): void => {
      turn++;
      wanted = null;
      if (wait !== undefined) clearTimer(wait);
      wait = undefined;
    };

    const drawInMemory = async (
      mine: number,
      path: string,
      text: string,
    ): Promise<void> => {
      // overtaken while it waited
      if (mine !== turn) return;
      const { text: source, removed } = withoutLogo(text);
      const before = get().drawing;
      const svg = before?.path === path ? before.svg : null;
      const next = { path, text, logoLeftOut: removed, message: null };
      set({ drawing: { ...next, svg, status: busy() } });
      try {
        const made = await (await boot()).render(source);
        cache.set(metroHash(source), made);
        if (cache.size > KEPT)
          cache.delete(cache.keys().next().value as string);
        if (mine === turn)
          set({ drawing: { ...next, svg: made, status: "idle" } });
      } catch (error) {
        // not kept: showing the map again tries again
        if (mine === turn)
          set({
            drawing: {
              ...next,
              svg: null,
              status: "error",
              message: reasonOf(error),
            },
          });
      }
    };

    /** True when `path` is drawn for the page only: a map that isn't the builder's, or whose SVG isn't. */
    const inMemory = async (path: string, text: string): Promise<boolean> => {
      if (path !== METRO_MMD_PATH || readMetroHeader(text) === null)
        return true;
      const svg = await deps.read(METRO_SVG_PATH);
      return (
        svg !== null &&
        svgSourceHash(svg) === null &&
        (await deps.stations()) > 0
      );
    };

    const look = async (): Promise<void> => {
      const target = shown;
      if (target === null) return;
      const mine = ++reads;
      const text = await deps.read(target.path);
      const memory = text !== null && (await inMemory(target.path, text));
      if (mine !== reads || shown !== target) return;
      if (text === null || !memory) {
        forget();
        set({ drawing: null });
        return;
      }
      if (text === wanted) return;
      // the first drawing starts at once; an edit waits, as a redraw does
      const edit = wanted !== null;
      forget();
      wanted = text;
      const run = turn;
      const source = withoutLogo(text);
      const kept = cache.get(metroHash(source.text));
      if (kept !== undefined) {
        set({
          drawing: {
            path: target.path,
            text,
            svg: kept,
            status: "idle",
            message: null,
            logoLeftOut: source.removed,
          },
        });
        return;
      }
      if (!edit) {
        void drawInMemory(run, target.path, text);
        return;
      }
      wait = setTimer(() => {
        wait = undefined;
        void drawInMemory(run, target.path, text);
      }, delay);
    };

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
      show: (path) => {
        const target = { path };
        shown = target;
        forget();
        if (get().drawing?.path !== path) set({ drawing: null });
        void look();
        return () => {
          if (shown !== target) return;
          shown = null;
          forget();
          set({ drawing: null });
        };
      },
      changed: (paths) => {
        if (
          shown !== null &&
          (paths.includes(shown.path) || paths.includes(METRO_SVG_PATH))
        )
          void look();
      },
      reset: () => {
        scans++;
        shown = null;
        forget();
        cache.clear();
        set({ maps: null, drawing: null });
      },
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
    state.changed(paths);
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
