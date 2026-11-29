import {
  baseName,
  type FileTreeRow,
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
import { useEffect, useMemo, useRef, useState } from "react";
import { canvasStore, useWorkspace } from "../canvas/canvas-store";
import { getEngine } from "../engine/engine-client";
import { useProjects } from "../project/project-store";
import { isReadOnly } from "../read-only/read-only-store";
import { GlyphIcon } from "../shell/icons";
import { ContextMenu } from "../ui/context-menu";
import { toast } from "../ui/toast-store";
import { type AddFilesState, createAddFiles } from "./add-files";
import { AddFilesDialog } from "./add-files-dialog";
import { dropKind, isFileDrag } from "./drop";
import { fileActionsFor } from "./file-actions";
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

/** The panel's layout: the header with its actions, the status line, the tree or why there isn't one, and the drop hint. */
export function FilesPanelView({
  status,
  message,
  projectName,
  rows,
  selected,
  notice,
  dropTarget = null,
  uploadDisabled = false,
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
  readonly projectName?: string;
  readonly rows: readonly FileTreeRow[];
  readonly selected: string | null;
  readonly notice?: FilesNotice | null;
  /** The folder a file drag is over: "" is the top of the project, null is no drag. */
  readonly dropTarget?: string | null;
  readonly uploadDisabled?: boolean;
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
  return (
    <div className="files-panel">
      <header className="files-header">
        <h3 className="files-title" title={projectName}>
          {projectName}
        </h3>
        <button
          type="button"
          className="icon-button"
          aria-label="New file"
          title="New file"
          onClick={() => onNew?.("file")}
        >
          <GlyphIcon name="new-file" />
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label="New folder"
          title="New folder"
          onClick={() => onNew?.("folder")}
        >
          <GlyphIcon name="new-folder" />
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label="Upload files"
          title={
            uploadDisabled
              ? "Choose a folder other than .nf-builder/"
              : "Upload files"
          }
          disabled={uploadDisabled}
          onClick={() => picker.current?.click()}
        >
          <GlyphIcon name="upload" />
        </button>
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
        {notice?.tone === "status" ? notice.text : null}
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
      ) : (
        <>
          {onOpenConfig === undefined ? null : (
            <button
              type="button"
              className="files-config"
              onClick={onOpenConfig}
            >
              Configuration
            </button>
          )}
          <FileTree
            rows={rows}
            selected={selected}
            dropTarget={dropTarget === "" ? null : dropTarget}
            onSelect={onSelect}
            onActivate={onActivate}
            onContextMenu={onContextMenu}
            onKeyDown={onKeyDown}
          />
        </>
      )}
      <p className="files-hint muted">{DROP_HINT}</p>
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
  const session = useWorkspace((s) => s.session);
  const source = useWorkspace((s) => s.source);
  const openFile = useWorkspace((s) => s.openFile);
  const current = useProjects((s) => s.status.current);
  const rows = useMemo(
    () => fileTreeRows({ files, registry, expanded }),
    [files, registry, expanded],
  );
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
  add.current ??= createAddFiles({
    workspace: getEngine,
    session: () => canvasStore.getState().session,
    flush: () => canvasStore.getState().flushEdits(),
    readOnly: isReadOnly,
    onChange: (state) => {
      setAdding(state);
      const { notify } = filesStore.getState();
      if (state.status === "reading")
        notify({ tone: "status", text: `Reading ${state.name}…` });
      else if (state.status === "refused")
        notify({ tone: "alert", text: state.message });
      else if (state.status === "ready") notify(null);
    },
    onAdded: (folder, count) => {
      const store = filesStore.getState();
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
  // after a re-pull that removed the focused row, focus moves to the selection (its parent), else the first row
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs after each new list of rows only
  useEffect(() => {
    const tree = host.current;
    if (!hadFocus.current || tree === null) return;
    if (tree.contains(document.activeElement)) return;
    const next = filesStore.getState().selected ?? rows[0]?.path;
    if (next !== undefined) focusRow(next);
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
    const { action, typeAhead: next } = treeKey(
      rows,
      focused,
      event.nativeEvent,
      typeAhead.current,
      event.timeStamp,
    );
    typeAhead.current = next;
    // keys the tree owns never reach the shortcuts (G, S and C stay inert), even when they move nothing
    const mods = event.ctrlKey || event.metaKey || event.altKey;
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
  const projectName =
    source === "project" && current !== null ? current.name : "Unsaved project";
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
        projectName={projectName}
        rows={rows}
        selected={selected}
        notice={notice}
        dropTarget={dropFolder}
        uploadDisabled={isManagedPath(target)}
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
