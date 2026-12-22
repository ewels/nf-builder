// The Files view's store (F-210, AR-30): the project's file list pulled from the worker while the panel is visible, and
// the tree's session-only state (expanded folders, selection). It holds paths, statuses and counts, never file text.
import {
  ancestorsOf,
  baseName,
  type EditCommand,
  type EngineApi,
  type FileSummary,
  folderOf,
  folderSet,
  joinFolder,
  localCopyFolder,
  projectTreeOf,
  type RegistryFolder,
} from "@nf-builder/engine";
import { useStore } from "zustand";
import { createStore, type StoreApi } from "zustand/vanilla";
import {
  canvasStore,
  type WorkspaceActions,
  type WorkspaceState,
} from "../canvas/canvas-store";
import { forgetDrafts } from "../code/draft-registry";
import {
  getEngine,
  onEngineChange,
  onLayoutWritten,
} from "../engine/engine-client";
import { toast } from "../ui/toast-store";

export type FilesStatus = "none" | "loading" | "ready" | "unavailable";

/** A line for the panel's status region: a message, or a refusal outside a dialog. */
export interface FilesNotice {
  readonly tone: "status" | "alert";
  readonly text: string;
}

export interface FilesState {
  /** The canvas session the list belongs to. */
  readonly session: number;
  readonly status: FilesStatus;
  readonly message: string | null;
  readonly files: readonly FileSummary[];
  readonly registry: readonly RegistryFolder[];
  readonly expanded: ReadonlySet<string>;
  readonly selected: string | null;
  /** The search box's text (ADR 0130); blank shows the tree. */
  readonly query: string;
  readonly notice: FilesNotice | null;
  readonly visible: boolean;
}

/** Where a new path goes: the folder and canvas session the dialog opened with, not what is selected at submit. */
export interface CreateAt {
  readonly folder: string;
  readonly session: number;
}

export interface FilesActions {
  /** The panel is shown or hidden; showing it pulls when the list is missing or stale. */
  setVisible(visible: boolean): void;
  refresh(): Promise<void>;
  toggle(path: string): void;
  expand(path: string): void;
  collapse(path: string): void;
  select(path: string | null): void;
  /** Expands every folder above `path` and selects it. */
  reveal(path: string): void;
  /** Opens a file: a script with a workflow shows its canvas, a text file a code-only tab (UX-20, UX-52), a binary file only a notice (FI-32). */
  open(path: string): Promise<void>;
  /** The folder new files go to: the selected folder, else the selected file's folder, else the top. */
  targetFolder(): string;
  /** Creates an empty file in `at.folder`, reveals and opens it; the refusal's message, or null. */
  createFile(name: string, at: CreateAt): Promise<string | null>;
  /** Creates a folder as its `.gitkeep` (UX-16), reveals it; the refusal's message, or null. */
  createFolder(name: string, at: CreateAt): Promise<string | null>;
  /** Renames a file or folder, keeping its folder (F-313): one `MoveFile`; the refusal's message, or null. */
  rename(path: string, name: string, at: CreateAt): Promise<string | null>;
  /** Moves a file or folder into `folder` ("" is the top of the project); the refusal's message, or null. */
  move(path: string, folder: string, at: CreateAt): Promise<string | null>;
  /** Deletes a file, or a folder with everything in it, as one undo step; the refusal's message, or null. */
  remove(path: string, at: CreateAt): Promise<string | null>;
  /**
   * Makes a registry module folder a local module (F-506, FI-22): one `MakeLocalCopy`; the refusal's message, or null.
   * The copy is revealed, and tabs and includes follow it.
   */
  makeLocalCopy(folder: string, at: CreateAt): Promise<string | null>;
  /**
   * Replaces a registry module folder with a newer release (F-507, UX-32, IO-32): one `UpdateRegistryModule`; the
   * refusal's message, or null.
   */
  updateRegistryModule(
    folder: string,
    bundle: Extract<EditCommand, { kind: "updateRegistryModule" }>["bundle"],
    at: CreateAt,
  ): Promise<string | null>;
  notify(notice: FilesNotice | null): void;
  /** Sets the search text; a status message about something else makes way for the result count. */
  setQuery(query: string): void;
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const plural = (n: number): string =>
  n === 1 ? "1 file includes it." : `${n} files include it.`;

export function createFilesStore(deps: {
  engine: () => Pick<EngineApi, "listFiles" | "diagnostics">;
  canvas: StoreApi<WorkspaceState & WorkspaceActions>;
  onChange: (fn: () => void) => () => void;
}): StoreApi<FilesState & FilesActions> {
  const { engine, canvas } = deps;
  return createStore<FilesState & FilesActions>()((set, get) => {
    let inFlight = false;
    let again = false;
    // set by a change while hidden or before the first reply: the list is out of date
    let stale = true;
    // counts pulls and session changes, so a reply that is no longer the newest is dropped
    let requests = 0;

    async function pull(): Promise<void> {
      if (inFlight) {
        again = true;
        return;
      }
      inFlight = true;
      try {
        do {
          again = false;
          const { summary, session } = canvas.getState();
          if (summary === null) break;
          const mine = ++requests;
          stale = false;
          if (get().status !== "ready") set({ status: "loading" });
          let result: Awaited<ReturnType<EngineApi["listFiles"]>>;
          try {
            result = await engine().listFiles();
          } catch (error) {
            result = {
              ok: false,
              revision: null,
              code: "internal",
              message: messageOf(error),
              path: null,
              problems: [],
            };
          }
          if (canvas.getState().session !== session || mine !== requests)
            continue;
          if ("ok" in result) {
            set({ status: "unavailable", message: result.message });
            continue;
          }
          const folders = folderSet(result.files);
          const { expanded, selected } = get();
          // a folder that vanished leaves the set; a selection that vanished falls back to its nearest parent
          const kept = new Set([...expanded].filter((f) => folders.has(f)));
          const exists = (p: string) =>
            folders.has(p) || result.files.some((f) => f.path === p);
          let next = selected ?? activePath();
          while (next !== null && !exists(next))
            next = folderOf(next) === "" ? null : folderOf(next);
          set({
            session,
            status: "ready",
            message: null,
            files: result.files,
            registry: result.registry,
            expanded: kept,
            selected: next,
          });
        } while (again);
      } finally {
        inFlight = false;
      }
    }

    const reset = (session: number, hasProject: boolean) => {
      requests++;
      stale = true;
      set({
        session,
        status: hasProject ? "loading" : "none",
        message: null,
        files: [],
        registry: [],
        expanded: new Set(),
        selected: null,
        query: "",
        notice: null,
      });
      if (hasProject && get().visible) void pull();
    };

    /** The file of the active tab, or null. */
    const activePath = (): string | null => {
      const { tabs, activeTab } = canvas.getState();
      const tab = tabs.find((t) => t.id === activeTab);
      // the Changes tab has no file (F-411)
      return tab === undefined || tab.kind === "changes" ? null : tab.path;
    };

    canvas.subscribe((state, before) => {
      if (state.session !== before.session)
        reset(state.session, state.summary !== null);
      else if (state.activeTab !== before.activeTab) {
        const path = activePath();
        if (path !== null) set({ selected: path });
      }
    });
    deps.onChange(() => {
      stale = true;
      if (get().visible && canvas.getState().summary !== null) void pull();
    });

    /** The files with an include that fails to resolve; empty when the engine can't say. */
    const brokenIncluders = async (): Promise<ReadonlySet<string>> => {
      try {
        const result = await engine().diagnostics();
        if ("ok" in result) return new Set();
        return new Set(
          result.diagnostics
            .filter((d) => d.code === "include-target")
            .map((d) => d.path),
        );
      } catch {
        return new Set();
      }
    };

    /** One command from the Files view: a refusal toasts as an error; a success reveals `reveal` and toasts with Undo. */
    async function change(
      command: EditCommand,
      at: CreateAt,
      reveal: string,
      said: (broken: number) => string,
    ): Promise<string | null> {
      const failing =
        command.kind === "deleteFile" ? await brokenIncluders() : null;
      const outcome = await canvas.getState().apply(command, at.session);
      if (!outcome.ok) {
        toast({ text: outcome.message, tone: "error", key: "files-change" });
        return outcome.message;
      }
      // a refused draft of a file that is gone (or now has another path) no longer holds the page open
      if (command.kind === "deleteFile" || command.kind === "moveFile")
        forgetDrafts(command.path);
      if (reveal === "") get().select(null);
      else get().reveal(reveal);
      const step = outcome.history;
      let broken = 0;
      if (failing !== null) {
        const now = await brokenIncluders();
        broken = [...now].filter((p) => !failing.has(p)).length;
      }
      toast({
        text: said(broken),
        tone: "success",
        key: "files-change",
        action: {
          label: "Undo",
          run: () => {
            // only while this change is still the newest step: the toast outlives other edits
            const now = canvas.getState().history;
            if (now.undoCount === step.undoCount && now.undo === step.undo)
              void canvas.getState().undo();
            else toast({ text: "Already changed.", key: "files-change" });
          },
        },
      });
      return null;
    }

    const setExpanded = (change: (s: Set<string>) => void) => {
      const next = new Set(get().expanded);
      change(next);
      set({ expanded: next });
    };

    return {
      session: canvas.getState().session,
      status: canvas.getState().summary === null ? "none" : "loading",
      message: null,
      files: [],
      registry: [],
      expanded: new Set(),
      selected: null,
      query: "",
      notice: null,
      visible: false,

      setVisible(visible) {
        if (get().visible === visible) return;
        set({ visible });
        if (visible && stale && canvas.getState().summary !== null) void pull();
      },
      refresh: pull,
      toggle(path) {
        setExpanded((s) => {
          if (!s.delete(path)) s.add(path);
        });
      },
      expand: (path) => setExpanded((s) => void s.add(path)),
      collapse: (path) => setExpanded((s) => void s.delete(path)),
      select: (path) => set({ selected: path }),
      reveal(path) {
        setExpanded((s) => {
          for (const a of ancestorsOf(path)) s.add(a);
        });
        set({ selected: path });
      },
      async open(path) {
        set({ selected: path });
        // a binary file gets a notice instead of a tab (FI-32, ADR 0089)
        if (get().files.some((f) => f.path === path && f.binary))
          await canvas.getState().openPath(path);
        else await canvas.getState().openFile(path);
      },
      targetFolder() {
        const { selected, files } = get();
        if (selected === null) return "";
        return folderSet(files).has(selected) ? selected : folderOf(selected);
      },
      async createFile(name, at) {
        const path = joinFolder(at.folder, name);
        const outcome = await canvas
          .getState()
          .apply({ kind: "createFile", path }, at.session);
        if (!outcome.ok) return outcome.message;
        set({ query: "" });
        get().reveal(path);
        set({ notice: { tone: "status", text: `Created ${path}.` } });
        await get().open(path);
        return null;
      },
      async createFolder(name, at) {
        const folder = joinFolder(at.folder, name.replace(/\/+$/, ""));
        const outcome = await canvas
          .getState()
          .apply(
            { kind: "createFile", path: `${folder}/.gitkeep` },
            at.session,
            {
              label: `Create folder ${folder}`,
            },
          );
        if (!outcome.ok) return outcome.message;
        set({ query: "" });
        get().reveal(folder);
        set({ notice: { tone: "status", text: `Created folder ${folder}.` } });
        return null;
      },
      rename(path, name, at) {
        if (name.includes("/")) {
          const message = `A name can't contain /. Use Move to… to change the folder.`;
          toast({ text: message, tone: "error", key: "files-change" });
          return Promise.resolve(message);
        }
        const newPath = joinFolder(folderOf(path), name);
        return change(
          { kind: "moveFile", path, newPath },
          at,
          newPath,
          () => `Renamed ${path} to ${name}.`,
        );
      },
      move(path, folder, at) {
        const newPath = joinFolder(folder, baseName(path));
        return change(
          { kind: "moveFile", path, newPath },
          at,
          newPath,
          () =>
            `Moved ${path} to ${folder === "" ? "the top of the project" : `${folder}/`}.`,
        );
      },
      remove(path, at) {
        return change(
          { kind: "deleteFile", path },
          at,
          folderOf(path),
          (broken) =>
            `Deleted ${path}.${broken === 0 ? "" : ` ${plural(broken)}`}`,
        );
      },
      makeLocalCopy(folder, at) {
        const module = get().registry.find((r) => r.path === folder);
        // where the engine will put it, worked out from the same rule, for the reveal and the message
        const target =
          module === undefined
            ? ""
            : localCopyFolder(
                module,
                projectTreeOf(get().files.map((f) => f.path)),
              );
        return change(
          { kind: "makeLocalCopy", folder },
          at,
          target,
          () =>
            `Made a local copy of ${module?.module ?? folder}${target === "" ? "." : ` in ${target}.`}`,
        );
      },
      updateRegistryModule(folder, bundle, at) {
        return change(
          { kind: "updateRegistryModule", folder, bundle },
          at,
          folder,
          () => `Updated ${bundle.name} to ${bundle.version}.`,
        );
      },
      notify: (notice) => set({ notice }),
      setQuery(query) {
        set(
          get().notice?.tone === "status" ? { query, notice: null } : { query },
        );
      },
    };
  });
}

export const filesStore = createFilesStore({
  engine: getEngine,
  canvas: canvasStore,
  // edits and writes, and the layout sidecar a canvas move writes (F-207)
  onChange: (fn) => {
    const stops = [onEngineChange(fn), onLayoutWritten(fn)];
    return () => {
      for (const stop of stops) stop();
    };
  },
});

export function useFiles<T>(
  selector: (state: FilesState & FilesActions) => T,
): T {
  return useStore(filesStore, selector);
}
