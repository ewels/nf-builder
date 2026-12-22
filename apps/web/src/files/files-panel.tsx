import {
  baseName,
  type FileTreeRow,
  fileSearchRows,
  fileTreeRows,
  folderOf,
  folderSet,
  isManagedPath,
  joinFolder,
  newFolderProblem,
  newPathProblem,
  projectTreeOf,
} from "@nf-builder/engine";
import type {
  ChangeEvent,
  DragEvent,
  JSX,
  KeyboardEvent,
  ReactNode,
} from "react";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { canvasStore, useWorkspace } from "../canvas/canvas-store";
import { getEngine } from "../engine/engine-client";
import { isReadOnly } from "../read-only/read-only-store";
import { GlyphIcon } from "../shell/icons";
import { ContextMenu } from "../ui/context-menu";
import { IconButton } from "../ui/icon-button";
import { toast } from "../ui/toast-store";
import { type AddFilesState, createAddFiles } from "./add-files";
import { AddFilesDialog } from "./add-files-dialog";
import { dropKind, isFileDrag } from "./drop";
import { fileActionsFor } from "./file-actions";
import { FileSearch } from "./file-search";
import { FileTree } from "./file-tree";
import {
  type FilesNotice,
  type FilesStatus,
  filesStore,
  useFiles,
} from "./files-store";
import { MoveDialog } from "./move-dialog";
import { NewPathDialog, PathNameDialog } from "./new-path-dialog";
import { type TypeAhead, treeKey } from "./tree-keys";
import "./files.css";

const NAV_KEYS = new Set([
  "ArrowDown",
  "ArrowUp",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
  "Enter",
]);

const DROP_HINT = "Drop files or a .zip here to add them to the project.";
const MANAGED_TARGET =
  "nf-builder keeps .nf-builder/ up to date itself. Choose another folder.";

/** What the status line says about a search. */
const countText = (found: number, query: string): string =>
  found === 0
    ? `No files match "${query}".`
    : found === 1
      ? "1 file found"
      : `${found} files found`;

/** The panel's layout: the search box, the header with Configuration and its actions, the status line, the tree or why there isn't one, and the drop hint while a file is dragged over. */
export function FilesPanelView({
  status,
  message,
  rows,
  selected,
  notice,
  dropTarget = null,
  uploadDisabled = false,
  query = "",
  searched = query,
  onQuery,
  onSearchKey,
  onNew,
  onFiles,
  onSelect,
  onActivate,
  onContextMenu,
  onOpenConfig,
  onKeyDown,
  dialogs,
}: {
  readonly status: FilesStatus;
  readonly message: string | null;
  readonly rows: readonly FileTreeRow[];
  readonly selected: string | null;
  readonly notice?: FilesNotice | null;
  /** The folder a file drag is over: "" is the top of the project, null is no drag. */
  readonly dropTarget?: string | null;
  readonly uploadDisabled?: boolean;
  /** The search box's text. */
  readonly query?: string;
  /** The query `rows` answer, when it lags behind the box; blank means `rows` are the tree. */
  readonly searched?: string;
  readonly onQuery?: (query: string) => void;
  readonly onSearchKey?: (key: "ArrowDown" | "Enter") => void;
  readonly onNew?: (kind: "file" | "folder") => void;
  readonly onFiles?: (files: readonly File[]) => void;
  readonly onSelect: (path: string) => void;
  readonly onActivate: (row: FileTreeRow) => void;
  readonly onContextMenu?: (
    row: FileTreeRow,
    at: { readonly x: number; readonly y: number },
  ) => void;
  /** Opens the root nextflow.config; given only when that file exists (F-318). */
  readonly onOpenConfig?: () => void;
  readonly onKeyDown?: (
    event: KeyboardEvent<HTMLUListElement>,
    focused: string | null,
  ) => void;
  readonly dialogs?: ReactNode;
}): JSX.Element {
  const picker = useRef<HTMLInputElement>(null);
  if (status === "none") return <p className="muted">No project open</p>;
  const found = searched.trim();
  const searching = found !== "";
  return (
    <div className="files-panel">
      <FileSearch value={query} onChange={onQuery} onKey={onSearchKey} />
      <header className="files-header">
        {onOpenConfig === undefined ? null : (
          <button
            type="button"
            className="btn btn-secondary btn-sm files-config"
            onClick={onOpenConfig}
          >
            <GlyphIcon name="settings" />
            Configuration
          </button>
        )}
        <IconButton
          size="sm"
          variant="outline"
          tooltipSide="bottom"
          label="New file"
          icon={<GlyphIcon name="plus" />}
          onClick={() => onNew?.("file")}
        />
        <IconButton
          size="sm"
          variant="outline"
          tooltipSide="bottom"
          label="New folder"
          icon={<GlyphIcon name="folder" />}
          onClick={() => onNew?.("folder")}
        />
        <IconButton
          size="sm"
          variant="outline"
          tooltipSide="bottom"
          label="Upload files"
          tooltip={
            uploadDisabled
              ? "Choose a folder other than .nf-builder/"
              : undefined
          }
          icon={<GlyphIcon name="upload" />}
          disabled={uploadDisabled}
          onClick={() => picker.current?.click()}
        />
        <input
          ref={picker}
          type="file"
          multiple
          hidden
          aria-label="Files to upload"
          data-testid="files-upload"
          onChange={(event: ChangeEvent<HTMLInputElement>) => {
            const chosen = [...(event.target.files ?? [])];
            // choosing the same file again still fires change
            event.target.value = "";
            onFiles?.(chosen);
          }}
        />
      </header>
      {/* one live region that stays in the page, so its changes are announced */}
      <p className="files-status muted" role="status">
        {notice?.tone === "status"
          ? notice.text
          : searching && status === "ready"
            ? countText(rows.length, found)
            : null}
      </p>
      {notice?.tone === "alert" ? (
        <p className="files-alert" role="alert">
          {notice.text}
        </p>
      ) : null}
      {status === "unavailable" ? (
        <p className="muted" role="alert">
          The files couldn't be listed ({message ?? "no detail"}).
        </p>
      ) : status === "loading" ? (
        <p className="muted">Loading files…</p>
      ) : searching && rows.length === 0 ? null : (
        <FileTree
          rows={rows}
          label={searching ? "Search results" : undefined}
          showFolder={searching}
          selected={selected}
          dropTarget={dropTarget === "" ? null : dropTarget}
          onSelect={onSelect}
          onActivate={onActivate}
          onContextMenu={onContextMenu}
          onKeyDown={onKeyDown}
        />
      )}
      {dropTarget === null ? null : (
        <p className="files-hint muted">{DROP_HINT}</p>
      )}
      {dialogs}
    </div>
  );
}

/** Whether the project has a nextflow.config at its root. */
export const hasRootConfig = (files: readonly { path: string }[]): boolean =>
  files.some((f) => f.path === "nextflow.config");

/** The Files view of the left column (UX-16). */
export function FilesPanel(): JSX.Element {
  const status = useFiles((s) => s.status);
  const message = useFiles((s) => s.message);
  const files = useFiles((s) => s.files);
  const registry = useFiles((s) => s.registry);
  const expanded = useFiles((s) => s.expanded);
  const selected = useFiles((s) => s.selected);
  const notice = useFiles((s) => s.notice);
  const query = useFiles((s) => s.query);
  // typing doesn't wait for the search; the rows, their label and the count all answer this one
  const searched = useDeferredValue(query);
  const session = useWorkspace((s) => s.session);
  const openFile = useWorkspace((s) => s.openFile);
  const treeRows = useMemo(
    () => fileTreeRows({ files, registry, expanded }),
    [files, registry, expanded],
  );
  const results = useMemo(
    () => fileSearchRows({ files, registry, query: searched }),
    [files, registry, searched],
  );
  const rows = results ?? treeRows;
  const folders = useMemo(() => folderSet(files), [files]);
  const host = useRef<HTMLDivElement>(null);
  const typeAhead = useRef<TypeAhead>({ text: "", at: 0 });
  const hadFocus = useRef(false);
  const [dropFolder, setDropFolder] = useState<string | null>(null);
  const [creating, setCreating] = useState<{
    kind: "file" | "folder";
    folder: string;
    session: number;
  } | null>(null);
  const [renaming, setRenaming] = useState<{
    path: string;
    session: number;
  } | null>(null);
  const [moving, setMoving] = useState<{
    path: string;
    session: number;
  } | null>(null);
  const [menu, setMenu] = useState<{
    row: FileTreeRow;
    at: { x: number; y: number };
  } | null>(null);
  const [adding, setAdding] = useState<AddFilesState>({ status: "idle" });
  const add = useRef<ReturnType<typeof createAddFiles>>(undefined);
  // the notice of the add being read, which a cancel takes with it
  const reading = useRef<FilesNotice>(null);
  add.current ??= createAddFiles({
    workspace: getEngine,
    session: () => canvasStore.getState().session,
    flush: () => canvasStore.getState().flushEdits(),
    readOnly: isReadOnly,
    onChange: (state) => {
      setAdding(state);
      const { notice: shown, notify } = filesStore.getState();
      if (state.status === "reading") {
        reading.current = { tone: "status", text: `Reading ${state.name}…` };
        notify(reading.current);
      } else if (state.status === "idle" && shown === reading.current)
        notify(null);
      else if (state.status === "refused")
        notify({ tone: "alert", text: state.message });
      else if (state.status === "ready") notify(null);
    },
    onAdded: (folder, count) => {
      const store = filesStore.getState();
      // the added files must show
      store.setQuery("");
      if (folder !== "") store.reveal(folder);
      const what = count === 1 ? "1 file" : `${count} files`;
      store.notify({
        tone: "status",
        text: `Added ${what} to ${folder === "" ? "the top of the project" : `${folder}/`}.`,
      });
    },
  });
  const adder = add.current;
  // another project: a half-finished add belongs to the old one
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the project changes
  useEffect(() => () => adder.cancel(), [session, adder]);

  const target = filesStore.getState().targetFolder();
  const focusRow = (path: string) =>
    host.current
      ?.querySelector<HTMLElement>(`[data-path="${CSS.escape(path)}"]`)
      ?.focus();
  const searchBox = () =>
    host.current?.querySelector<HTMLInputElement>('input[type="search"]');
  // after a re-pull that removed the focused row, focus moves to the selection (its parent), else the first row; search
  // results may not hold the selection, and with none left focus goes to the search box
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs after each new list of rows only
  useEffect(() => {
    const tree = host.current;
    if (!hadFocus.current || tree === null) return;
    if (tree.contains(document.activeElement)) return;
    const { selected: now } = filesStore.getState();
    const kept = results === null || rows.some((r) => r.path === now);
    const next = (kept ? now : null) ?? rows[0]?.path;
    if (next !== undefined) focusRow(next);
    else if (results !== null) searchBox()?.focus();
  }, [rows]);

  const rowOf = (path: string) => rows.find((r) => r.path === path);
  const rowActions = (row: FileTreeRow) =>
    fileActionsFor(row, {
      readOnly: isReadOnly(),
      registry,
      run: {
        rename: (path) => setRenaming({ path, session }),
        move: (path) => setMoving({ path, session }),
        remove: (path) =>
          void filesStore.getState().remove(path, { folder: "", session }),
      },
    });
  /** Runs the action `id` on a row's behalf, as its key does; a disabled one says why in a toast. */
  const runAction = (id: string, path: string) => {
    const row = rowOf(path);
    const item = row && rowActions(row).find((a) => a.id === id);
    if (item === undefined) return;
    if (item.disabled)
      toast({ text: item.disabled, tone: "error", key: "files-change" });
    else item.run();
  };

  const onKeyDown = (
    event: KeyboardEvent<HTMLUListElement>,
    focused: string | null,
  ) => {
    const mods = event.ctrlKey || event.metaKey || event.altKey;
    // Escape in the results ends the search; a menu or dialog keeps its own, and the plain tree leaves it alone
    const overlay =
      menu !== null ||
      renaming !== null ||
      moving !== null ||
      creating !== null ||
      adding.status === "ready";
    if (
      event.key === "Escape" &&
      results !== null &&
      !mods &&
      !event.shiftKey &&
      !overlay
    ) {
      event.preventDefault();
      searchBox()?.focus();
      filesStore.getState().setQuery("");
      return;
    }
    const { action, typeAhead: next } = treeKey(
      rows,
      focused,
      event.nativeEvent,
      typeAhead.current,
      event.timeStamp,
    );
    typeAhead.current = next;
    // keys the tree owns never reach the shortcuts (G, S and C stay inert), even when they move nothing
    if (!mods && (event.key.length === 1 || NAV_KEYS.has(event.key)))
      event.preventDefault();
    if (action.kind === "none") return;
    // a key the tree acts on is not the canvas's too: Delete would also delete the selected nodes (AR-23)
    event.preventDefault();
    const store = filesStore.getState();
    switch (action.kind) {
      case "focus":
        focusRow(action.path);
        break;
      case "expand":
        store.expand(action.path);
        break;
      case "collapse":
        store.collapse(action.path);
        break;
      case "toggle":
        store.toggle(action.path);
        break;
      case "open":
        void store.open(action.path);
        break;
      case "rename":
        runAction("rename", action.path);
        break;
      case "delete":
        runAction("delete", action.path);
        break;
      case "menu": {
        const row = rowOf(action.path);
        const box = host.current
          ?.querySelector<HTMLElement>(
            `[data-path="${CSS.escape(action.path)}"]`,
          )
          ?.getBoundingClientRect();
        if (row !== undefined && box !== undefined)
          setMenu({ row, at: { x: box.left + 8, y: box.bottom } });
        break;
      }
    }
  };

  const onSearchKey = (key: "ArrowDown" | "Enter") => {
    if (key === "ArrowDown") {
      host.current?.querySelector<HTMLElement>("[role=treeitem]")?.focus();
      return;
    }
    // Enter acts on what is typed, which the rows may not have caught up with
    const live =
      query === searched ? results : fileSearchRows({ files, registry, query });
    const first = live?.[0];
    if (first !== undefined) void filesStore.getState().open(first.path);
  };

  /** The folder a drag or drop is over: a folder row, a file's folder, else the top of the project. */
  const folderAt = (element: EventTarget | null): string => {
    const path =
      element instanceof Element
        ? element.closest<HTMLElement>("[data-path]")?.dataset.path
        : undefined;
    if (path === undefined) return "";
    return folders.has(path) ? path : folderOf(path);
  };
  const refuseManaged = () =>
    filesStore.getState().notify({ tone: "alert", text: MANAGED_TARGET });
  const onDrag = (event: DragEvent<HTMLDivElement>) => {
    if (!isFileDrag([...event.dataTransfer.types])) return;
    event.preventDefault();
    const over = folderAt(event.target);
    event.dataTransfer.dropEffect = isManagedPath(over) ? "none" : "copy";
    setDropFolder(over);
  };
  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    if (!isFileDrag([...event.dataTransfer.types])) return;
    event.preventDefault();
    setDropFolder(null);
    const folder = folderAt(event.target);
    if (isManagedPath(folder)) return refuseManaged();
    // the entries are only readable while the event is being handled
    const entries = [...event.dataTransfer.items]
      .filter((item) => item.kind === "file")
      .map((item) => item.webkitGetAsEntry?.() ?? null);
    filesStore.getState().notify(null);
    adder.start(dropKind([...event.dataTransfer.files], entries), folder);
  };

  const tree = () => projectTreeOf(files.map((f) => f.path));
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a drop zone has no keyboard equivalent; Upload files is the one
    <div
      ref={host}
      data-file-drop={status === "none" ? undefined : ""}
      className={status === "none" ? undefined : "files-drop"}
      data-dragging={dropFolder === "" ? "" : undefined}
      onDragEnter={status === "none" ? undefined : onDrag}
      onDragOver={status === "none" ? undefined : onDrag}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setDropFolder(null);
      }}
      onDrop={status === "none" ? undefined : onDrop}
      onFocus={() => {
        hadFocus.current = true;
      }}
      onBlur={(event) => {
        // focus leaving the panel for elsewhere, not a row being removed
        if (!host.current?.contains(event.relatedTarget as Node | null))
          hadFocus.current = false;
      }}
    >
      <FilesPanelView
        status={status}
        message={message}
        rows={rows}
        selected={selected}
        notice={notice}
        dropTarget={dropFolder}
        uploadDisabled={isManagedPath(target)}
        query={query}
        searched={searched}
        onQuery={filesStore.getState().setQuery}
        onSearchKey={onSearchKey}
        onNew={(kind) => setCreating({ kind, folder: target, session })}
        onFiles={(chosen) => {
          if (chosen.length === 0) return;
          filesStore.getState().notify(null);
          adder.start(dropKind(chosen, []), target);
        }}
        onSelect={filesStore.getState().select}
        onActivate={(row) => {
          if (row.kind === "folder") filesStore.getState().toggle(row.path);
          else void filesStore.getState().open(row.path);
        }}
        onOpenConfig={
          hasRootConfig(files)
            ? () => void openFile("nextflow.config")
            : undefined
        }
        onContextMenu={(row, at) => {
          if (isReadOnly()) return;
          filesStore.getState().select(row.path);
          setMenu({ row, at });
        }}
        onKeyDown={onKeyDown}
        dialogs={
          <>
            {menu === null || rowActions(menu.row).length === 0 ? null : (
              <ContextMenu
                items={rowActions(menu.row)}
                label={`Actions for ${menu.row.name}`}
                at={menu.at}
                fallbackFocus={() => {
                  // the row the menu was opened on: if it goes, the effect above moves focus to its parent
                  const { selected: now } = filesStore.getState();
                  const row = host.current?.querySelector<HTMLElement>(
                    `[data-path="${CSS.escape(now ?? "")}"]`,
                  );
                  return (
                    row ??
                    host.current?.querySelector<HTMLElement>(
                      "[role=treeitem]",
                    ) ??
                    searchBox() ??
                    null
                  );
                }}
                onClose={() => setMenu(null)}
              />
            )}
            {renaming === null ? null : (
              <PathNameDialog
                title={`Rename ${baseName(renaming.path)}`}
                help="Only the name changes; use Move to… for another folder."
                initial={baseName(renaming.path)}
                submitLabel="Rename"
                check={(name) =>
                  name.includes("/")
                    ? "A name can't contain /. Use Move to… to change the folder."
                    : newPathProblem(
                        joinFolder(folderOf(renaming.path), name),
                        tree(),
                      )
                }
                onSubmit={(name) =>
                  filesStore.getState().rename(renaming.path, name, {
                    folder: "",
                    session: renaming.session,
                  })
                }
                onClose={() => setRenaming(null)}
              />
            )}
            {moving === null ? null : (
              <MoveDialog
                path={moving.path}
                folders={[...folders].sort()}
                check={(folder) =>
                  newPathProblem(
                    joinFolder(folder, baseName(moving.path)),
                    tree(),
                  )
                }
                onSubmit={(folder) =>
                  filesStore.getState().move(moving.path, folder, {
                    folder: "",
                    session: moving.session,
                  })
                }
                onClose={() => setMoving(null)}
              />
            )}
            {creating === null ? null : (
              <NewPathDialog
                kind={creating.kind}
                folder={creating.folder}
                check={(name) =>
                  creating.kind === "file"
                    ? newPathProblem(joinFolder(creating.folder, name), tree())
                    : newFolderProblem(
                        joinFolder(creating.folder, name),
                        tree(),
                      )
                }
                onSubmit={(name) =>
                  creating.kind === "file"
                    ? filesStore.getState().createFile(name, creating)
                    : filesStore.getState().createFolder(name, creating)
                }
                onClose={() => setCreating(null)}
              />
            )}
            {adding.status === "ready" ? (
              <AddFilesDialog
                view={{ ...adder, state: adding }}
                onClose={adder.cancel}
              />
            ) : null}
          </>
        }
      />
    </div>
  );
}
