// The canvas store (F-205, AR-30): the open project's summary, its workflow tabs and the active tab's projection, the
// UI's read-only copy. The engine is injected so tests use a fake; `canvasStore` uses the worker-backed one. The project
// store (F-202) opens stored projects in the worker and hands the summary to `show`; `open` is the test hook's raw open.
import {
  type ApplyOptions,
  type ApplyOutcome,
  type ClipboardSummary,
  type ConnectChoice,
  type ConnectionTarget,
  canvasView,
  connectChoices,
  type DeclarationForm,
  declarationNoun,
  defaultWorkflowRef,
  type EditCommand,
  EMPTY_HISTORY,
  type EngineApi,
  type EngineRefusal,
  type FieldProblem,
  type FormAddress,
  formatNodeKey,
  formCommand,
  formName,
  formTitle,
  type HistoryOutcome,
  type HistoryStatus,
  type IncludeCandidate,
  type IncludeChoice,
  isModuleSpecPath,
  isOperatorKey,
  languageOf,
  type NodeDetails,
  type OpenRequest,
  type PasteAlias,
  type Pasted,
  type PipelineChoices,
  type PlacementMatch,
  type Point,
  type PortDropResult,
  type PortRef,
  type Positions,
  type ProjectChange,
  type Projection,
  type ProjectSummary,
  paletteAction,
  parseNodeKey,
  type QuickFix,
  type ReadOnlyReason,
  readOnlyReason,
  type WorkflowRef,
  type WorkflowTarget,
} from "@nf-builder/engine";
import {
  bundleFilesOf,
  type RegistryClient,
  type RegistryIndex,
  resolveBundles,
  toFailure,
} from "@nf-builder/sources";
import {
  type DownloadedFile,
  type RepoRef,
  repoSlug,
} from "@nf-builder/sources/github";
import { useStore } from "zustand";
import { createStore, type StoreApi } from "zustand/vanilla";
import { getEngine, onEngineChange } from "../engine/engine-client";
import { fileEditorOf, openTargetOf } from "../files/file-kinds";
import { candidateMmds, hasMetroLine } from "../metro/metro-files";
import { isReadOnly, READ_ONLY_REFUSAL } from "../read-only/read-only-store";
import { liveOnlyReason, noComponentReason } from "../registry/registry-insert";
import { registryStore } from "../registry/registry-store";
import { leftViewStore } from "../shell/left-view";
import { movedPath, pageForPath } from "../shell/page-files";
import {
  type FilePage,
  type PageState,
  pageStore,
  revealOnPage,
  showWorkflow,
} from "../shell/page-store";
import { toast } from "../ui/toast-store";
import {
  modesFor,
  openingMode,
  type PreferredMode,
  type ViewMode,
} from "../views/view-mode";
import type { PageEngineApi, WorkspaceApi } from "../workspace/types";

/** One ancestor in a workflow tab's breadcrumb (F-307, UX-50): where it opens, and what it is called. */
export interface Crumb {
  readonly path: string;
  /** Null for the entry workflow. */
  readonly workflow: string | null;
  readonly label: string;
}

export interface WorkflowTab {
  /** `<path>#<workflow>`, the empty name for the entry workflow (the projection key prefix, ADR 0036); `file:<path>` for a file tab, `meta:<path>` for a meta.yml tab (F-604), `changes:` for the Changes tab (F-411). */
  readonly id: string;
  /** A workflow's canvas tab, or a code-only tab of a file (F-309, UX-20). */
  readonly kind: "workflow" | "file" | "moduleSpec" | "changes";
  readonly path: string;
  /** Null for the entry workflow. */
  readonly workflow: string | null;
  readonly label: string;
  /** The tooltip: the full path of a file tab. */
  readonly title?: string;
  /** The view mode of this tab, for the session (AR-30, UX-27). */
  readonly mode: ViewMode;
  /** Why a file tab can't be edited (F-210, IO-02), or null. Always null for a workflow tab. */
  readonly readOnly: ReadOnlyReason | null;
  /** The path from the entry workflow to this one, ancestors first; empty for the entry. Workflow tabs only (F-307, UX-50). Session only. */
  readonly trail?: readonly Crumb[];
}

export type CanvasContent =
  | { readonly status: "empty" }
  | { readonly status: "loading" }
  | {
      readonly status: "ready";
      readonly revision: number;
      readonly projection: Projection;
      /** The node positions: stored ones from the engine, then those placed and moved here (F-207). Whole nodes only. */
      readonly positions: Positions;
      /** False for the one view that shows a node just added from the palette: the canvas keeps its viewport (F-301). */
      readonly refit: boolean;
      /** Why layout isn't as expected (ELK failed, a save was refused), or null. */
      readonly notice: string | null;
    }
  | { readonly status: "unavailable"; readonly message: string };

/** The worker's details for the selected node (F-206). */
export type DetailsContent =
  | { readonly status: "idle" }
  | { readonly status: "loading"; readonly node: string }
  | {
      readonly status: "ready";
      readonly node: string;
      readonly revision: number;
      readonly details: NodeDetails;
    }
  | {
      readonly status: "unavailable";
      readonly node: string;
      readonly message: string;
    };

/** Who opened the project on show: a stored project (F-202) or a raw `open` of the test hook, which is never stored. */
export type CanvasSource = "project" | "unsaved";

/** Where a tab's canvas was left, for the session: `user` is true once the user panned or zoomed it (F-319, UX-27). */
export interface TabViewport {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
  readonly user: boolean;
  /** The canvas's size when this was stored: a fitted viewport is fitted again when it comes back at another (F-719). */
  readonly size?: CanvasSize;
}

export interface CanvasSize {
  readonly width: number;
  readonly height: number;
}

export interface WorkspaceState {
  readonly source: CanvasSource | null;
  /** Counts the projects shown; a command sent from an older session never reaches the engine (ADR 0004, IO-01). */
  readonly session: number;
  readonly summary: ProjectSummary | null;
  readonly tabs: readonly WorkflowTab[];
  readonly activeTab: string | null;
  /** The position of the mode the user last picked, which tabs opened afterwards start in; null for the tab defaults. For the page session, across projects (UX-27, ADR 0127). */
  readonly preferredMode: PreferredMode;
  readonly content: CanvasContent;
  /** Session only (F-205 open point 11). */
  readonly portLabels: boolean;
  /** The last change to the project and the files it touched, never their text (AR-30). */
  readonly lastChange: {
    readonly revision: number;
    readonly paths: readonly string[];
  } | null;
  /** The selected node's id, in the active tab's projection (single selection, F-206). */
  readonly selected: string | null;
  /** The selected nodes' ids, in the order selected; `selected` is the one of them when there is exactly one (F-310). */
  readonly selection: readonly string[];
  /**
   * The id of the edge selected on the canvas, in the active tab's projection (F-302, F-308). It is the store's so the
   * palette can insert an operator into it by keyboard; cleared when the project or tab changes.
   */
  readonly selectedEdge: string | null;
  /** The chains drawn expanded, by tab id then node id; for the session only, cleared when a project opens or closes (F-308, UX-28). */
  readonly expandedChains: ReadonlyMap<string, ReadonlySet<string>>;
  readonly details: DetailsContent;
  /**
   * The layout file's own problem, shown for the session: it was unreadable (and is replaced at the first save) or
   * comes from a newer nf-builder (and is never written). Null otherwise (F-207).
   */
  readonly layoutNotice: string | null;
  /** What the engine's undo and redo stacks hold (F-209, AR-23). */
  readonly history: HistoryStatus;
  /** The last undo or redo result or refusal, for the history live region (F-209). */
  readonly historyNotice: string | null;
  /** The last request to show a range of a file's code: offsets only, never text; `seq` rises with each (F-309). */
  readonly reveal: {
    readonly path: string;
    readonly start: number;
    readonly end: number;
    readonly seq: number;
  } | null;
  /** The last request to centre a node of the active tab's canvas (F-309). */
  readonly focusNode: { readonly id: string; readonly seq: number } | null;
  /** The viewport of each tab's canvas, kept while the project is open; cleared on project open and close and on tab close (F-319, UX-27). */
  readonly viewports: ReadonlyMap<string, TabViewport>;
  /** What the engine's clipboard holds, as a summary: never the copied text (AR-30, F-310). */
  readonly clipboard: ClipboardSummary | null;
  /** A paste that needs new names, waiting for the user to confirm them (F-310, ADR 0039). */
  readonly pendingPaste: {
    readonly aliases: readonly PasteAlias[];
    /** Variables the paste renames, for the toast it ends in (F-315). */
    readonly renames: readonly { readonly from: string; readonly to: string }[];
    readonly at: Point | null;
  } | null;
}

/** The result of a copy, paste or delete (F-310). */
export type ClipboardOutcome =
  | { readonly ok: true }
  | { readonly ok: false; readonly message: string };

export interface WorkspaceActions {
  /** The test hook: a raw, unsaved open in the engine, then `show`. */
  open(request: OpenRequest): Promise<ProjectSummary>;
  /** Shows a project the engine has just opened: its default workflow's tab and projection. */
  show(summary: ProjectSummary, source?: CanvasSource): Promise<void>;
  /** The stored project is no longer current (deleted, closed, a failed open): back to the empty canvas. */
  projectGone(): void;
  /** The engine changed the open project: re-project the active tab, or open the default workflow of a blank project. */
  changed(change: ProjectChange): Promise<void>;
  /**
   * Opens a workflow's canvas tab, or focuses it. A new tab's breadcrumb is the engine's shortest call path from the
   * default workflow, empty when it isn't reachable; an open tab keeps its own (F-307, UX-50).
   */
  openWorkflow(path: string, workflow: string | null): Promise<void>;
  /**
   * Opens the definition of the call node `node` of the active workflow tab, or focuses it. The new tab's breadcrumb is
   * the active tab's plus the active tab. A refusal raises a toast (F-307, UX-50). Works read-only.
   */
  openCallee(node: string): Promise<OpenCalleeOutcome>;
  /**
   * Opens a code-only tab for a file, once per path, and shows it (F-309, UX-20). A `.nf` file that has a workflow opens
   * that workflow's canvas tab instead, and a file that has a page opens on its page (ADR 0132). F-210, F-605 and F-601
   * open files through this.
   */
  openFile(path: string): Promise<void>;
  /** Opens the Changes tab (F-411, UX-63), or focuses it; it lists the open project's changes against GitHub. No project, no tab. */
  openChanges(): Promise<void>;
  /**
   * Opens a project file by its path (F-605, UX-52): a file with workflows in its default workflow's tab, a file that
   * has a page on that page (`page`, ADR 0132), any other text file in a file or meta.yml tab, a binary file nowhere but a notice (`binary`, FI-32), and a path that isn't in the project nowhere. Preview links and the Files view use it.
   */
  openPath(
    path: string,
  ): Promise<"workflow" | "file" | "page" | "binary" | "missing">;
  /**
   * Closes a tab (F-210); the previous tab takes over, else the next, else none. The default workflow's tab stays open,
   * since the breadcrumb leads back to it (F-307, ADR 0055).
   */
  closeTab(id: string): Promise<void>;
  /** Records where a tab's canvas stands after a pan, a zoom or a fit; `user` is true for the user's own (F-319, UX-27). */
  setViewport(
    tab: string,
    viewport: { readonly x: number; readonly y: number; readonly zoom: number },
    user: boolean,
    size?: CanvasSize,
  ): void;
  /** Asks the file's code editor to select and scroll to a range; the editor shows it when it is mounted (F-309). */
  revealCode(path: string, range: { start: number; end: number }): void;
  /** Asks the active canvas to centre a node at its current zoom (F-309). */
  focusOn(id: string): void;
  selectTab(id: string): Promise<void>;
  setMode(tabId: string, mode: ViewMode): void;
  /** `setMode` for the user's own pick (toggle, G, S, C): the mode is also remembered for tabs opened later (UX-27, ADR 0127). */
  chooseMode(tabId: string, mode: ViewMode): void;
  /** Keeps the user's pick for files opened later (ADR 0127), a tab's or a page's. */
  rememberMode(mode: ViewMode): void;
  setPortLabels(value: boolean): void;
  /**
   * The single UI path for edit commands: sends `command` at the current revision; the change then reaches `changed`.
   * With a `session`, a command from a project that is no longer shown is refused without calling the engine.
   */
  apply(
    command: EditCommand,
    session?: number,
    options?: ApplyOptions,
  ): Promise<ApplyOutcome>;
  /**
   * Applies a quick fix diagnosed at `revision` as one undo step (F-309, ADR 0042). Pending code edits are sent first, so
   * the fix may then be refused as stale. Joins the queue of applies, undos and redos.
   */
  applyFix(
    fix: QuickFix,
    revision: number,
    session?: number,
    options?: ApplyOptions,
  ): Promise<ApplyOutcome>;
  /** Undoes the newest step (F-209). Pending code edits are sent first. Applies, undos and redos run one at a time. */
  undo(session?: number): Promise<HistoryOutcome>;
  redo(session?: number): Promise<HistoryOutcome>;
  /** A code pane registers its flush, awaited before an undo or redo; returns the unregister function. */
  registerFlush(flush: () => Promise<void>): () => void;
  /** Awaits every registered flush, so pending code edits are sent; one that fails doesn't stop the others (F-703). */
  flushEdits(): Promise<void>;
  /** Selects a node and loads its details; null clears the selection. */
  select(id: string | null): Promise<void>;
  /** Replaces the selection: none clears it, one is `select`, several show the selection summary (F-310, UX-26). */
  selectNodes(ids: readonly string[]): Promise<void>;
  /**
   * Deletes the selected nodes as one `DeleteNodes` command and one undo step (F-310, AR-23). Refused read-only without
   * calling the engine; a refusal becomes the canvas notice.
   */
  deleteSelection(session?: number): Promise<ClipboardOutcome>;
  /** Copies the selected call nodes to the engine's clipboard (F-310). Allowed read-only: it writes nothing. */
  copySelection(session?: number): Promise<ClipboardOutcome>;
  /**
   * Pastes the clipboard into the active workflow with its centre at `at` (null: the layout places it). Callees that need
   * new names wait in `pendingPaste` for `confirmPaste` or `cancelPaste` (F-310, ADR 0039). Refused read-only.
   */
  paste(at: Point | null, session?: number): Promise<ClipboardOutcome>;
  confirmPaste(): Promise<ClipboardOutcome>;
  cancelPaste(): void;
  /**
   * Keeps and saves the nodes the user has moved (a drag stop or a keyboard move). Moves are rounded, and one that
   * lands where the node is saves nothing. Not undoable in v0.1 (F-207).
   */
  moveNodes(moves: Positions): Promise<void>;
  /**
   * Takes the result of a layout run on the canvas. Dropped when the tab or the projection it was computed for is no
   * longer shown.
   */
  placeNodes(
    at: { readonly tab: string; readonly revision: number },
    placement: Placement,
  ): Promise<void>;
  /**
   * Adds a palette item to the active workflow tab (F-301, F-314, UX-15): the worker plans the commands (fresh names
   * included), and they are applied as one undo step with the new node placed at `request.at` before it is first drawn.
   * A refused add is undone, so it changes nothing (AR-23). Runs as one task of the queue of applies, undos and redos.
   */
  addFromPalette(
    request: PaletteAdd,
    session?: number,
  ): Promise<PaletteAddOutcome>;
  /**
   * Inserts a registry module into the workflow tab `request.tab` (F-504, IO-32, ADR 0088): the worker plans the commands,
   * the page reads the bundle (and its pinned requires) from the snapshot when the folder isn't in the project, and the
   * insert and the call are applied as one undo step with the node placed at `request.at`. Refused read-only, with no
   * project, on a file tab, for a module with no snapshot version or component, and when the bundle can't be read, all
   * without changing anything. Runs as one task of the queue.
   */
  insertFromRegistry(
    request: RegistryInsert,
    session?: number,
  ): Promise<PaletteAddOutcome>;
  /**
   * Includes a typed pipeline downloaded from GitHub into the workflow tab `request.tab` (F-414, IO-23, ADR 0128): the
   * worker decodes the files and plans the commands from the user's review choices, and the folder, the include, the
   * params, the call and the `includeConfig` lines are applied as one undo step ("Include pipeline NAME") with the node
   * placed at `request.at`. The files are sent to the worker and can't be reused afterwards. Refused read-only, with no
   * project, on a file tab, after a change of project and when the worker refuses, all without changing anything. Runs as
   * one task of the queue.
   */
  includeGithubPipeline(
    request: GithubPipelineInclude,
    session?: number,
  ): Promise<PaletteAddOutcome>;
  /**
   * Inserts the operator `request.item` into the edge `request.edge` (an edge id of the tab's projection) as one undo
   * step, planned by the worker like any palette add; the chain it makes is placed at `request.at` (F-308, UX-15).
   * Refused read-only, with no project, on a file tab or when the edge is gone, without calling the engine.
   */
  insertOperator(
    request: OperatorInsert,
    session?: number,
  ): Promise<PaletteAddOutcome>;
  /** Selects the edge with this id on the canvas, or none (F-308); a node's selection is separate. */
  selectEdge(id: string | null): void;
  /** Expands or collapses the chain `id` of the active tab in place (F-308, UX-28); the code and history are untouched. */
  toggleChain(id: string): void;
  /**
   * What the Include or Include pipeline dialog lists for the workflow tab `tab` (F-314). Refused read-only, on a file
   * tab and with no project, without calling the engine.
   */
  includeCandidates(
    tab: string,
    kind: "include" | "pipeline" | "project",
    session?: number,
  ): Promise<IncludeCandidatesOutcome>;
  /**
   * Applies the popup's edit of a typed process (F-303, UX-44): one `UpdateDeclaration`, or, when the name changes, that
   * update, `RenameDeclaration` and the move of the module folder as one undo step (AR-23, ADR 0051). A refused part
   * undoes the parts before it, so a refusal changes nothing. Refused as stale when the project moved on since
   * `request.revision`. Runs as one task of the queue of applies, undos and redos.
   */
  editDeclaration(
    request: DeclarationEdit,
    session?: number,
  ): Promise<EditOutcome>;
  /**
   * Applies the popup's Code tab text for a typed process (F-304, UX-44) as one undo step: `RenameDeclaration` when the
   * text names it differently, then `ReplaceDeclaration`, then the move of the module folder. Refused as stale and
   * discarded on a refused part as `editDeclaration` is.
   */
  editDeclarationText(
    request: DeclarationTextEdit,
    session?: number,
  ): Promise<EditOutcome>;
  /**
   * Migrates the legacy process `request.at` names to typed (F-322, UX-45) as one command, one undo step labelled
   * `Migrate NAME to typed`. Refused as `editDeclaration` is: a stale session or revision, or read-only.
   */
  migrateProcess(
    request: ProcessMigration,
    session?: number,
  ): Promise<EditOutcome>;
  /**
   * Adds a registry plugin to the project's `plugins` block as one undo step: `CreateFile` of `nextflow.config` first
   * when it is missing, then `AddConfigPlugin`. A refused second part is undone, so a refusal changes nothing (F-505,
   * IO-33, AR-23). Runs as one task of the queue of applies, undos and redos.
   */
  addPlugin(request: PluginAdd, session?: number): Promise<PluginAddOutcome>;
  /**
   * Feeds the `from` output port into the `to` input port of the active workflow tab as one undo step (F-302, UX-25).
   * A refusal raises a toast. The view that follows keeps the viewport (ADR 0052).
   */
  connect(from: PortRef, to: PortRef, session?: number): Promise<ApplyOutcome>;
  /** Removes the argument that feeds `port` in the active workflow tab (F-302, UX-70). Refusals as `connect`. */
  disconnect(port: PortRef, session?: number): Promise<ApplyOutcome>;
  /**
   * The status of every input port of the active workflow for a dragged output port (F-302, UX-25). Null when the
   * project, tab or revision moved on, or nothing can be answered (read-only, no workflow tab, a refusal).
   */
  connectionTargets(
    from: PortRef,
    session?: number,
  ): Promise<readonly ConnectionTarget[] | null>;
  /**
   * Everything the keyboard route to Connect offers for the output `from` (UX-25, UX-51, QA-11, F-701): the input
   * ports with their status, then an add choice for each call node that can grow a matching input or take. Null when
   * `connectionTargets` is, or the tab shows no workflow.
   */
  connectChoices(
    from: PortRef,
    session?: number,
  ): Promise<readonly ConnectChoice[] | null>;
  /**
   * What holding the output `from` over the call node `node` of the active workflow would add and connect (F-320,
   * UX-25): the plan, or the engine's reason there is none. Null when the project or tab moved on, nothing is offered
   * (read-only, no workflow tab) or the engine failed twice. A plan made at an older revision is still returned: the
   * drop checks the revision (`addPortAndConnect`).
   */
  portDropPlan(
    from: PortRef,
    node: string,
    session?: number,
  ): Promise<PortDropResult | EngineRefusal | null>;
  /**
   * Applies a drop plan's commands as one undo step labelled with its `label`, discarding the add when the connect is
   * refused; the view keeps the viewport. A refusal, the engine's reason for offering nothing or a refused part,
   * raises a toast (F-320, AR-23, ADR 0060).
   */
  addPortAndConnect(
    answer: PortDropResult | EngineRefusal,
    session?: number,
  ): Promise<ApplyOutcome>;
}

/** A layout run on the canvas: every node's position, and what to save (`saved`, merged, or replacing the workflow's entries). */
export interface Placement {
  readonly positions: Positions;
  readonly saved: Positions;
  readonly replace: boolean;
  readonly notice: string | null;
}

/** Adds a palette item to a workflow tab (F-301, UX-15). */
export interface PaletteAdd {
  /** The palette item's key. */
  readonly item: string;
  /** What the refusal calls the item; the key when absent. */
  readonly label?: string;
  /** The script or declaration picked in the Include dialog (F-314). */
  readonly choice?: IncludeChoice;
  /** The workflow tab's id. */
  readonly tab: string;
  /** Where the node's centre goes, in flow coordinates; null leaves the placement to the layout. */
  readonly at: Point | null;
  /** The input port whose edge an operator is inserted into (F-308). */
  readonly edge?: PortRef;
}

/** A registry module added to a workflow tab (F-504, UX-15). */
export interface RegistryInsert {
  /** The module's full name, such as `nf-core/fastqc`. */
  readonly module: string;
  /** The workflow tab's id. */
  readonly tab: string;
  /** Where the node's centre goes, in flow coordinates; null leaves the placement to the layout. */
  readonly at: Point | null;
}

/** A typed pipeline from GitHub included in a workflow tab (F-414, IO-23). */
export interface GithubPipelineInclude {
  /** The workflow tab's id. */
  readonly tab: string;
  /** Where the node's centre goes, in flow coordinates; null leaves the placement to the layout. */
  readonly at: Point | null;
  readonly repo: RepoRef;
  /** Every file of the import, repository-relative. */
  readonly files: readonly DownloadedFile[];
  /** The review's ticks. */
  readonly choices: PipelineChoices;
}

/** An operator inserted into an edge (F-308, UX-15). */
export interface OperatorInsert {
  /** The palette item's key: `operator:<name>` or a plugin's operator. */
  readonly item: string;
  readonly label?: string;
  /** The workflow tab's id. */
  readonly tab: string;
  /** The id of the edge, in the tab's projection. */
  readonly edge: string;
  readonly at: Point | null;
}

export type PaletteAddOutcome =
  | {
      readonly ok: true;
      readonly name: string;
      /** The file to reveal in the Files view; null when none changed. */
      readonly path: string | null;
      /** The new node, when the add shows one. */
      readonly node: string | null;
      /** What to tell the user. */
      readonly summary: string;
      /** A file to open as a tab afterwards (the config, ADR 0061). */
      readonly open: string | null;
    }
  | { readonly ok: false; readonly message: string };

export type IncludeCandidatesOutcome =
  | { readonly ok: true; readonly candidates: readonly IncludeCandidate[] }
  | { readonly ok: false; readonly message: string };

export type OpenCalleeOutcome =
  | { readonly ok: true; readonly tab: string }
  | { readonly ok: false; readonly message: string };
/** The popup's edit of a typed process or a named workflow (F-303, F-316). */
export interface DeclarationEdit {
  /** The declaration, as the form was read: its file and name. */
  readonly at: FormAddress;
  /** The revision the form was read at. */
  readonly revision: number;
  readonly form: DeclarationForm;
  /** The node the popup was opened from; selected again afterwards. Null when it was opened from a workflow's summary. */
  readonly node: string | null;
}

/** The popup's Code tab edit of a typed process or a named workflow (F-304, F-316): the declaration's text, applied as written. */
export interface DeclarationTextEdit {
  readonly at: FormAddress;
  readonly revision: number;
  readonly text: string;
  /** The name the text gives the declaration. */
  readonly name: string;
  /** The name to end with when it isn't the text's: a rename made in Configure after the code was edited (UX-44). */
  readonly newName?: string;
  readonly node: string | null;
  /** The declaration is a workflow, not a process: its folder is `subworkflows/local/<name>` (F-316). */
  readonly workflow?: boolean;
  /** The label of the undo step for a block or a statement (F-305); the popup's title. */
  readonly title?: string;
  /** The form the text parsed to; for a chain or factory it finds the node again when its key changes (F-305). */
  readonly form?: DeclarationForm;
}

/** The popup's Migrate to typed (F-322): the process and the type of each input name. */
export interface ProcessMigration {
  readonly at: FormAddress;
  readonly revision: number;
  readonly node: string | null;
  readonly types: readonly { readonly name: string; readonly type: string }[];
}

export type EditOutcome =
  | { readonly ok: true; readonly node: string | null }
  | {
      readonly ok: false;
      readonly message: string;
      readonly fields: readonly FieldProblem[];
    };

/** A registry plugin to add to `nextflow.config` (F-505, IO-33). */
export interface PluginAdd {
  readonly id: string;
  /** The snapshot's release. */
  readonly version: string;
}

export type PluginAddOutcome =
  | { readonly ok: true; readonly id: string; readonly version: string }
  | { readonly ok: false; readonly message: string };

/**
 * Whether a tab can be closed: a file, meta.yml or Changes tab always; a workflow tab unless it is the project's default workflow,
 * the one the project opens with (the engine's `defaultWorkflowRef`), which closes only as the one open tab: closing it
 * then closes the project (F-714, UX-20).
 */
export function closesTab(
  tab: WorkflowTab,
  workflows: readonly WorkflowRef[],
  openTabs: number,
): boolean {
  if (isFileLike(tab)) return true;
  const home = defaultWorkflowRef(workflows);
  return (
    home !== null &&
    (openTabs === 1 || !(tab.path === home.path && tab.workflow === home.name))
  );
}

const fileName = (path: string): string =>
  path.slice(path.lastIndexOf("/") + 1);

/** The tab label of a file: its name, with the folder too for the many `main.nf` of a project (`legacy_count/main.nf`). */
export const fileLabel = (path: string): string =>
  path.endsWith("/main.nf")
    ? path.split("/").slice(-2).join("/")
    : fileName(path);

/** A code-only tab for a file (F-309, UX-20). */
export function fileTabFor(path: string): WorkflowTab {
  return {
    id: `file:${path}`,
    kind: "file",
    path,
    workflow: null,
    label: fileLabel(path),
    title: path,
    mode: fileEditorOf(path) === "code" ? "code" : "preview",
    readOnly: readOnlyReason(path),
  };
}

/** A meta.yml tab (F-604, UX-27): the form of a module's meta.yml, shown as Graph mode (the label says Form), with its code beside it in Split. */
export function moduleSpecTabFor(path: string): WorkflowTab {
  return {
    id: `meta:${path}`,
    kind: "moduleSpec",
    path,
    workflow: null,
    label: fileLabel(path),
    title: path,
    mode: "graph",
    readOnly: readOnlyReason(path),
  };
}

export const CHANGES_TAB_ID = "changes:";

/** The Changes tab (F-411, UX-63, ADR 0120 point 2): one per project, with no file behind it. */
export function changesTabFor(): WorkflowTab {
  return {
    id: CHANGES_TAB_ID,
    kind: "changes",
    path: "",
    workflow: null,
    label: "Changes",
    title: "Changes to push to GitHub",
    mode: "graph",
    readOnly: null,
  };
}

/** What opening, moving or showing something does to the pages (F-719, ADR 0131 and 0132). */
export interface CanvasPages
  extends Pick<PageState, "reset" | "openFile" | "follow"> {
  /** Shows the Workflow page. */
  show(): void;
  /** Whether the current page shows the file, which then makes room for its code. */
  reveal(path: string): boolean;
}

const NO_PAGES: CanvasPages = {
  show() {},
  reset() {},
  openFile() {},
  reveal: () => false,
  follow() {},
};

/** The tab of a file that is not a workflow: a meta.yml or a code-only file. */
function fileLikeTabFor(path: string): WorkflowTab {
  return isModuleSpecPath(path) ? moduleSpecTabFor(path) : fileTabFor(path);
}

/** Whether a tab has no canvas projection: a code-only, meta.yml or Changes tab. */
export const isFileLike = (tab: { readonly kind: string }): boolean =>
  tab.kind !== "workflow";

export function tabFor(
  ref: {
    readonly path: string;
    readonly name: string | null;
  },
  trail: readonly Crumb[] = [],
): WorkflowTab {
  return {
    id: `${ref.path}#${ref.name ?? ""}`,
    kind: "workflow",
    path: ref.path,
    workflow: ref.name,
    label: ref.name ?? fileName(ref.path),
    mode: "graph",
    readOnly: null,
    trail,
  };
}

/** The breadcrumb entry of a workflow tab. */
const crumbOf = (tab: WorkflowTab): Crumb => ({
  path: tab.path,
  workflow: tab.workflow,
  label: tab.label,
});

/** A trail through a change: crumbs of renamed workflows follow the rename, those of vanished ones are dropped (F-307). */
function carriedTrail(
  trail: readonly Crumb[],
  renamed: ReadonlyMap<string, WorkflowRef>,
  workflows: readonly WorkflowRef[],
): readonly Crumb[] {
  return trail.flatMap((c) => {
    const now =
      renamed.get(`${c.path}#${c.workflow ?? ""}`) ??
      workflows.find((w) => w.path === c.path && w.name === c.workflow);
    return now === undefined ? [] : [crumbOf(tabFor(now))];
  });
}

const CONFIG_PATH = "nextflow.config";
const NO_PROJECT_ADD = "Open or create a project to add components.";
const FILE_TAB_ADD = "Open a workflow tab to add components to it.";
const NO_PROJECT_EDIT = "Open a project to edit it.";
const NO_ACTION_ADD = "That item can't be added from the palette yet.";
const OPERATOR_NEEDS_EDGE = "Drop an operator on an edge to insert it.";
const EDGE_GONE = "That edge isn't on the canvas any more.";

const REPLACED_NOTICE = "The layout file couldn't be read and was replaced.";

const STALE_MOVE =
  "Your last move couldn't be saved because the workflow changed. Move the node again.";
/**
 * Pairs each workflow that vanished from a file with the one that appeared in it, when there is exactly one of each:
 * a rename, forwards or back (F-209). Keys are tab ids.
 */
function renamedTabs(
  before: readonly WorkflowRef[],
  after: readonly WorkflowRef[],
): Map<string, WorkflowRef> {
  const key = (w: WorkflowRef) => tabFor(w).id;
  const had = new Set(before.map(key));
  const has = new Set(after.map(key));
  const out = new Map<string, WorkflowRef>();
  for (const path of new Set(before.map((w) => w.path))) {
    const gone = before.filter((w) => w.path === path && !has.has(key(w)));
    const added = after.filter((w) => w.path === path && !had.has(key(w)));
    const [from] = gone;
    const [to] = added;
    if (gone.length === 1 && added.length === 1 && from && to)
      out.set(key(from), to);
  }
  return out;
}

/** What a queued change answers with: an applied command, a history step or a paste. */
type Sent = ApplyOutcome | HistoryOutcome | Pasted;

const refusal = (
  code: EngineRefusal["code"],
  message: string,
): EngineRefusal => ({
  ok: false,
  revision: null,
  code,
  message,
  path: null,
  problems: [],
});

const EMPTY: CanvasContent = { status: "empty" };
const IDLE: DetailsContent = { status: "idle" };

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** `modules/local/<lower name>`, the folder of a module of that name, or `subworkflows/local/<lower name>` for a workflow (LA-12). */
const folderOf = (name: string, workflow = false): string =>
  `${workflow ? "subworkflows" : "modules"}/local/${name.toLowerCase()}`;

/** The module folder of a process or workflow whose file is its module's `main.nf`; else null. */
function moduleFolder(
  path: string,
  name: string,
  workflow = false,
): string | null {
  const folder = folderOf(name, workflow);
  return path === `${folder}/main.nf` ? folder : null;
}

/** Whether the declarations of a file are this process alone: a module folder moves only then (LA-12). */
function declaresOnly(
  items: readonly { readonly kind: string; readonly name: string }[],
  name: string,
): boolean {
  const declared = items.filter((i) =>
    [
      "process",
      "workflow",
      "function",
      "record",
      "enum",
      "agent",
      "unparsed",
    ].includes(i.kind),
  );
  return declared.length === 1 && declared[0]?.name === name;
}

/** The key of a node after its process was renamed: an unassigned call carries the callee in its key. */
function nodeAfterRename(
  node: string,
  from: string,
  to: string,
  content: CanvasContent,
): string {
  if (from === to) return node;
  const key = parseNodeKey(node);
  if (key?.local.kind !== "unassigned" || key.local.callee !== from)
    return node;
  const renamed = formatNodeKey({
    ...key,
    local: { ...key.local, callee: to },
  });
  return content.status === "ready" &&
    content.projection.nodes.some((n) => n.id === renamed)
    ? renamed
    : node;
}

/**
 * The node a chain or factory edit leaves selected (F-305): an unassigned node is keyed by its first operator or its
 * factory, so changing either renames the key; the node keeps its key otherwise.
 */
function nodeAfterStatementEdit(
  node: string | null,
  form: DeclarationForm,
  content: CanvasContent,
): string | null {
  if (node === null) return null;
  const key = parseNodeKey(node);
  if (key?.local.kind !== "unassigned") return node;
  const first = form.kind === "chain" ? form.steps[0] : undefined;
  const to =
    form.kind === "factory"
      ? `${form.namespace}.${form.factory}`
      : first?.kind === "step"
        ? `.${first.operator}`
        : null;
  return to === null
    ? node
    : nodeAfterRename(node, key.local.callee, to, content);
}

/**
 * `files` after a change, so what is read from the summary follows a create, delete or move (F-719): a move arrives as a
 * null text for the old path and the content at the new one. An existing entry is kept.
 */
function foldFiles(
  files: ProjectSummary["files"],
  changes: ProjectChange["files"],
): ProjectSummary["files"] {
  const next = new Map(files.map((f) => [f.path, f]));
  for (const { path, text, bytes } of changes) {
    if (text === null && bytes === undefined) next.delete(path);
    else if (!next.has(path))
      next.set(path, {
        path,
        language: bytes === undefined ? languageOf(path) : "text",
        status: "plain",
        problems: 0,
        ...(bytes === undefined
          ? {}
          : { binary: true as const, size: bytes.byteLength }),
      });
  }
  return [...next.values()];
}

export type CanvasStore = StoreApi<WorkspaceState & WorkspaceActions>;

export function createCanvasStore(
  engine: () => PageEngineApi,
  readOnly: () => boolean = () => false,
  registry: () => Pick<RegistryClient, "index" | "bundle"> = () =>
    registryStore.getState().client(),
  pipeline: () => Pick<WorkspaceApi, "importPipelinePlan"> = getEngine,
  pages: CanvasPages = NO_PAGES,
): CanvasStore {
  return createStore<WorkspaceState & WorkspaceActions>()((set, get, store) => {
    // a result for a superseded tab or project is dropped
    let generation = 0;
    // a details result for a superseded selection is dropped
    let selection = 0;
    // sequence numbers of reveal and focus requests: never reset, so a late editor can tell a request it has seen
    let requests = 0;

    // apply, undo and redo run one at a time, each at the revision the previous one produced
    let queue: Promise<unknown> = Promise.resolve();
    const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
      const run = queue.then(task);
      queue = run.catch(() => undefined);
      return run;
    };
    const flushes = new Set<() => Promise<void>>();
    // the last layout write the engine refused as stale, sent again after the next refresh
    let pendingMove: {
      tab: string;
      positions: Positions;
      replace: boolean;
    } | null = null;
    // the node an add from the palette is about to show, and where its centre goes (F-301)
    let pendingPlacement: {
      session: number;
      tab: string;
      /** The nodes shown before the add: only a node that wasn't there is placed. */
      before: ReadonlySet<string>;
      match: PlacementMatch;
      at: Point;
      /** The revision the add ends at: a view of it or a later one that holds no such node uses the placement up (F-314). */
      until: number;
    } | null = null;
    let adds = 0;
    let edits = 0;
    // palette adds in flight: every view they cause keeps the viewport, the intermediate one included (F-301)
    let addsPending = 0;

    /** The active workflow tab, or undefined on a file tab or none. */
    function workflowTab(): WorkflowTab | undefined {
      const tab = get().tabs.find((t) => t.id === get().activeTab);
      return tab?.kind === "workflow" ? tab : undefined;
    }

    /** One connect or disconnect: the views it causes keep the viewport; a refusal becomes the canvas notice. */
    async function rewire(
      verb: "connect" | "disconnect" | "delete",
      command: (target: WorkflowTarget) => EditCommand,
      session: number | undefined,
    ): Promise<ApplyOutcome> {
      const tab = workflowTab();
      if (tab === undefined)
        return refusal("no-project", "No workflow is shown.");
      addsPending++;
      try {
        const outcome = await send(
          session,
          (revision) =>
            engine().apply(
              command({ path: tab.path, workflow: tab.workflow }),
              revision,
            ),
          afterApply,
        );
        if (!outcome.ok && outcome.code !== "read-only")
          toast({
            text: `Couldn't ${verb}: ${outcome.message}`,
            tone: "error",
            key: "canvas",
          });
        return outcome;
      } finally {
        addsPending--;
      }
    }

    /** The toast of a drop that added nothing: the engine's reason for offering nothing, or a refused part (F-320). */
    function dropFailed(
      message: string,
      plan?: { readonly offer: string; readonly name: string },
    ): void {
      toast({
        text:
          plan === undefined
            ? message
            : `Couldn't add ${plan.offer} ${plan.name}: ${message} Nothing was changed.`,
        tone: "error",
        key: "canvas",
      });
    }

    function clearSelection(): void {
      selection++;
      set({ selected: null, selection: [], details: IDLE });
    }

    async function load(tab: WorkflowTab, quiet = false): Promise<void> {
      const mine = ++generation;
      // a file tab has no projection: its code pane reads the file itself
      if (isFileLike(tab)) {
        clearSelection();
        set({ activeTab: tab.id, content: EMPTY, selectedEdge: null });
        return;
      }
      if (!quiet) {
        clearSelection();
        set({ selectedEdge: null });
      }
      // a refresh keeps the canvas on screen (and its viewport) until the new projection arrives
      set(
        quiet
          ? { activeTab: tab.id }
          : {
              activeTab: tab.id,
              content: { status: "loading" },
            },
      );
      let content: CanvasContent;
      try {
        const result = await engine().project(tab.path, tab.workflow);
        if ("ok" in result)
          content = { status: "unavailable", message: result.message };
        else if (result.projection === null)
          content = {
            status: "unavailable",
            message: `${tab.label} could not be parsed, so there is no canvas to show.`,
          };
        else
          content = {
            status: "ready",
            revision: result.revision,
            projection: result.projection,
            positions: result.positions,
            refit: addsPending === 0,
            notice: null,
          };
      } catch (error) {
        content = { status: "unavailable", message: messageOf(error) };
      }
      if (mine !== generation) return;
      if (content.status === "ready") {
        // the node an add from the palette shows gets its place in the same update as the projection, so it is never
        // drawn unplaced and the layout never moves it (ADR 0052); its view never refits, as the add is pending
        const placed = placement(tab, content);
        // a chain's key changes when its first operator does: expanded state for a node that isn't here is dropped, so
        // it can't reopen an unrelated chain later (F-308)
        const ids = new Set(content.projection.nodes.map((n) => n.id));
        const open = get().expandedChains.get(tab.id);
        let expandedChains = get().expandedChains;
        if (open !== undefined && [...open].some((id) => !ids.has(id))) {
          const kept = new Set([...open].filter((id) => ids.has(id)));
          const pruned = new Map(expandedChains);
          if (kept.size === 0) pruned.delete(tab.id);
          else pruned.set(tab.id, kept);
          expandedChains = pruned;
        }
        set({
          expandedChains,
          content:
            placed === null
              ? content
              : {
                  ...content,
                  positions: { ...content.positions, [placed.key]: placed.at },
                },
        });
        if (placed !== null)
          await save(tab, content.revision, { [placed.key]: placed.at }, false);
      } else {
        set({ content });
        // no canvas, so no node to select (the header and the body agree)
        clearSelection();
      }
    }

    /** Resolves when the canvas shows revision `revision` or a later one, or after a bound, whichever is first. */
    function viewOf(revision: number, timeoutMs = 2000): Promise<void> {
      const shown = () => {
        const c = get().content;
        return c.status === "ready" && c.revision >= revision;
      };
      if (shown()) return Promise.resolve();
      return new Promise((resolve) => {
        const done = () => {
          clearTimeout(timer);
          unsubscribe();
          resolve();
        };
        const timer = setTimeout(done, timeoutMs);
        const unsubscribe = store.subscribe(() => {
          if (shown()) done();
        });
      });
    }

    /** The node an add shows (one that wasn't there before it) in `projection`, or undefined. */
    function plannedNode(
      pending: { before: ReadonlySet<string>; match: PlacementMatch },
      projection: Projection,
    ): string | undefined {
      const { match } = pending;
      return projection.nodes.find(
        (n) =>
          !pending.before.has(n.id) &&
          ("key" in match
            ? n.id === match.key
            : n.kind === match.kind && !match.notIn.includes(n.id)),
      )?.id;
    }

    /** The pending add's node and top-left corner when this projection holds it, which uses the placement up. */
    function placement(
      tab: WorkflowTab,
      content: Extract<CanvasContent, { status: "ready" }>,
    ): { key: string; at: Point } | null {
      const pending = pendingPlacement;
      if (
        pending === null ||
        pending.session !== get().session ||
        pending.tab !== tab.id
      ) {
        return null;
      }
      const planned = plannedNode(pending, content.projection);
      if (planned === undefined) {
        if (content.revision >= pending.until) pendingPlacement = null;
        return null;
      }
      pendingPlacement = null;
      const box = canvasView(content.projection, {
        portLabels: true,
      }).nodes.find((n) => n.id === planned);
      if (box === undefined) return null;
      return {
        key: planned,
        at: {
          x: Math.round(pending.at.x - box.width / 2),
          y: Math.round(pending.at.y - box.height / 2),
        },
      };
    }

    async function loadDetails(id: string): Promise<void> {
      const { tabs, activeTab, content } = get();
      const tab = tabs.find((t) => t.id === activeTab);
      if (tab === undefined || content.status !== "ready") return;
      const mine = ++selection;
      // a node and an edge are never selected together (UX-26, F-308)
      set({
        selected: id,
        selection: [id],
        selectedEdge: null,
        details: { status: "loading", node: id },
      });
      const unavailable = (message: string): DetailsContent => ({
        status: "unavailable",
        node: id,
        message,
      });
      let details: DetailsContent;
      try {
        const result = await engine().details(tab.path, tab.workflow, id);
        if (mine !== selection) return;
        if ("ok" in result) details = unavailable(result.message);
        else if (result.details === null) {
          clearSelection();
          return;
        } else {
          const current = get().content;
          const shown = current.status === "ready" ? current.revision : null;
          if (shown !== null && shown === result.revision)
            details = {
              status: "ready",
              node: id,
              revision: result.revision,
              details: result.details,
            };
          else if (shown !== null && result.revision > shown)
            // the reprojection is on its way, and `changed` loads the details again
            return;
          else
            details = unavailable(
              "The project changed. Select the node again.",
            );
        }
      } catch (error) {
        if (mine !== selection) return;
        details = unavailable(messageOf(error));
      }
      set({ details });
    }

    /** Saves `positions` for the active tab, and keeps the sidecar's status and any refusal where the canvas shows them. */
    async function save(
      tab: WorkflowTab,
      revision: number,
      positions: Positions,
      replace: boolean,
      retried = false,
    ): Promise<void> {
      // read-only writes nothing to the project: placements are shown, never saved (F-703, UX-04)
      if (readOnly()) return;
      let notice: string | null = null;
      try {
        const result = await engine().setLayout({
          revision,
          path: tab.path,
          workflow: tab.workflow,
          positions,
          replace,
        });
        // computed before a change shifted the keys: sent once more after the refresh, if its nodes are still there
        if ("ok" in result && result.code === "stale") {
          if (!retried) {
            pendingMove = { tab: tab.id, positions, replace };
            return;
          }
          notice = STALE_MOVE;
        } else if ("ok" in result)
          notice = `The positions couldn't be saved (${result.message}).`;
        else {
          const { summary } = get();
          if (summary !== null)
            set({
              summary: { ...summary, layout: result.layout },
              // a file newer than this build is a problem for the rest of the session; a replaced one stays reported,
              // in the past tense
              layoutNotice:
                result.layout.message ??
                (summary.layout.state === "invalid" &&
                result.layout.state === "ok"
                  ? REPLACED_NOTICE
                  : get().layoutNotice),
            });
        }
      } catch (error) {
        notice = `The positions couldn't be saved (${messageOf(error)}).`;
      }
      if (notice === null) return;
      const { content, activeTab } = get();
      if (
        content.status === "ready" &&
        content.revision === revision &&
        activeTab === tab.id
      )
        set({ content: { ...content, notice } });
    }

    /** Sends a move the engine refused as stale once more, now that the projection is refreshed; says so if it can't. */
    async function resendMove(tab: WorkflowTab): Promise<void> {
      const pending = pendingMove;
      pendingMove = null;
      if (pending === null || pending.tab !== tab.id) return;
      const { content } = get();
      if (content.status !== "ready") return;
      const present = new Set(content.projection.nodes.map((n) => n.id));
      if (!Object.keys(pending.positions).every((id) => present.has(id))) {
        set({ content: { ...content, notice: STALE_MOVE } });
        return;
      }
      set({
        content: {
          ...content,
          positions: { ...content.positions, ...pending.positions },
        },
      });
      await save(
        tab,
        content.revision,
        pending.positions,
        pending.replace,
        true,
      );
    }

    /** A refusal that reports a newer revision: another writer got in first, so adopt it and show what it left. */
    async function adoptNewer(outcome: Sent): Promise<void> {
      const now = get().summary;
      if (outcome.ok || now === null || outcome.revision === null) return;
      if (outcome.revision <= now.revision) return;
      set({ summary: { ...now, revision: outcome.revision } });
      const active = get().tabs.find((t) => t.id === get().activeTab);
      if (active !== undefined) await load(active, true);
    }

    /**
     * Sends one change at the current revision, after every earlier one, and adopts the engine's answer. `after` runs in
     * the same turn, only when the engine was called and the project is still shown.
     */
    async function sendNow<T extends Sent>(
      session: number | undefined,
      call: (revision: number) => Promise<T>,
      after: (outcome: T) => Promise<void> | void = adoptNewer,
    ): Promise<T | EngineRefusal> {
      const { summary } = get();
      if (session !== undefined && session !== get().session)
        return refusal("no-project", "The project changed.");
      if (summary === null) return refusal("no-project", "No project is open.");
      // read when the task runs, so an edit flushed on the way to read-only still passes (F-703, UX-04)
      if (readOnly()) return refusal("read-only", READ_ONLY_REFUSAL);
      const outcome = await call(summary.revision);
      const now = get().summary;
      if (now === null) return outcome;
      // the engine client announces changes to `changed` already; this covers an engine that doesn't
      if (outcome.ok && outcome.revision > now.revision)
        await get().changed(outcome);
      await after(outcome);
      return outcome;
    }

    /**
     * Applies an add plan's `commands` as one undo group with the new node placed at `at` before it is first drawn, then
     * selects it (F-301, F-314, F-504, ADR 0060). A refused group is undone (AR-23).
     */
    async function applyPlanned(
      mine: number,
      tabId: string,
      shownTab: string | undefined,
      at: Point | null,
      plan: {
        readonly label: string;
        readonly name: string;
        readonly path: string | null;
        readonly node: PlacementMatch | null;
        readonly open: string | null;
        readonly summary: string;
      },
      commands: readonly EditCommand[],
    ): Promise<PaletteAddOutcome> {
      const group = `palette-${mine}-${++adds}`;
      const { content } = get();
      const pending =
        at === null || plan.node === null
          ? null
          : {
              session: mine,
              tab: tabId,
              before: new Set(
                content.status === "ready" && get().activeTab === shownTab
                  ? content.projection.nodes.map((n) => n.id)
                  : [],
              ),
              match: plan.node,
              at,
              until: Number.POSITIVE_INFINITY,
            };
      pendingPlacement = pending;
      let endRevision: number | null = null;
      if (commands.length > 0) {
        const applied = await applyGroup(mine, group, commands, plan.label);
        if (!applied.ok) {
          pendingPlacement = null;
          return {
            ok: false,
            message: `Couldn't add ${plan.name}: ${applied.message}${/Nothing was changed\.$/.test(applied.message) ? "" : " Nothing was changed."}`,
          };
        }
        endRevision = applied.revision;
        // the views of this revision are the last that may place the node (they load after this returns)
        if (pending !== null) {
          pending.until = applied.revision;
          const seen = get().content;
          if (seen.status === "ready" && seen.revision >= applied.revision)
            pendingPlacement = null;
        }
      } else pendingPlacement = null;
      // the engine announces a change to the page on its own, so the view of the last revision may still be on its
      // way: wait for it (bounded), so it is drawn while the add is pending (no refit) and holds the node to select
      if (endRevision !== null) await viewOf(endRevision);
      // the node the add shows, found in the view the group ended with (the placement may have used it up)
      const shown = get().content;
      const nodeKey =
        plan.node !== null && shown.status === "ready"
          ? (plannedNode(
              {
                before: pending?.before ?? new Set(),
                match: plan.node,
              },
              shown.projection,
            ) ?? ("key" in plan.node ? plan.node.key : undefined))
          : undefined;
      if (nodeKey !== undefined) await get().select(nodeKey);
      return {
        ok: true,
        name: plan.name,
        path: plan.path,
        node: nodeKey ?? null,
        summary: plan.summary,
        open: plan.open,
      };
    }

    /**
     * Applies `commands` one after another under one history group with `label`, as one undo step. A refused
     * part undoes the parts before it (`discard`, so the step isn't left to redo) and its refusal is returned; else the
     * last part's outcome. Runs inside a task of the queue.
     */
    async function applyGroup(
      session: number | undefined,
      group: string,
      commands: readonly EditCommand[],
      label: string,
    ): Promise<ApplyOutcome> {
      let last: ApplyOutcome | undefined;
      // a part whose patches are empty records no step, so only the others leave a step to undo
      let recorded = false;
      for (const command of commands) {
        const outcome = (await sendNow(
          session,
          async (revision) => {
            try {
              return await engine().apply(
                command,
                revision,
                // every part carries the label: one with no patches starts no step, so a later one may
                { group, label },
              );
            } catch (error) {
              return refusal("internal", messageOf(error));
            }
          },
          afterApply,
        )) as ApplyOutcome;
        if (!outcome.ok) {
          if (recorded)
            // the step holds the parts applied so far, so nothing is left behind
            await sendNow(
              session,
              async (revision) => {
                try {
                  return await engine().undo(revision, { discard: true });
                } catch (error) {
                  return refusal("internal", messageOf(error));
                }
              },
              async (undone) => {
                if (!undone.ok) await refreshHistory();
              },
            );
          return outcome;
        }
        if (outcome.patches?.length !== 0) recorded = true;
        last = outcome;
      }
      return last as ApplyOutcome;
    }

    /**
     * One popup edit of a process or workflow as a group (F-303, F-304, F-316): refused when the session or revision is
     * stale or the page is read-only, the commands built by `build` applied as one undo step labelled
     * `Edit process <name>` (or `Edit workflow <name>`), the node selected again under its new name.
     */
    function applyDeclarationGroup(
      session: number | undefined,
      request: {
        readonly at: FormAddress;
        readonly revision: number;
        readonly node: string | null;
      },
      name: string,
      workflow: boolean,
      build: (target: { path: string; name: string }) => Promise<EditCommand[]>,
      /** The undo step's noun ("Edit record X"); a record or function has no module folder to move (F-323). */
      noun: ReturnType<typeof declarationNoun>,
    ): Promise<EditOutcome> {
      const mine = session ?? get().session;
      const fail = (
        message: string,
        fields: readonly FieldProblem[] = [],
      ): EditOutcome => ({ ok: false, message, fields });
      const { at } = request;
      if (at.kind !== "declaration")
        return Promise.resolve(fail("That can't be edited here."));
      const target = { path: at.path, name: at.name };
      if (mine !== get().session || get().summary === null)
        return Promise.resolve(fail(NO_PROJECT_EDIT));
      if (readOnly()) return Promise.resolve(fail(READ_ONLY_REFUSAL));
      return enqueue(async () => {
        if (get().summary?.revision !== request.revision)
          return fail(
            `${target.name} changed since the popup opened. Close it and open it again.`,
          );
        const commands = await build(target);
        const outcome = await applyGroup(
          mine,
          `popup-${mine}-${++edits}`,
          commands,
          `Edit ${noun} ${name}`,
        );
        if (!outcome.ok)
          return fail(
            // a refusal that says so already isn't followed by it again
            /Nothing was changed\.$/.test(outcome.message)
              ? `Couldn't apply: ${outcome.message}`
              : `Couldn't apply: ${outcome.message} Nothing was changed.`,
            outcome.fields ?? [],
          );
        const node =
          request.node === null
            ? null
            : nodeAfterRename(request.node, target.name, name, get().content);
        if (node !== null) await get().select(node);
        return { ok: true, node } as const;
      });
    }

    /**
     * One popup edit of the params or output block, a chain or a channel factory (F-305): one command, one undo step.
     * Refused as `applyDeclarationGroup` is: a stale session or revision, or read-only.
     */
    function applyFormGroup(
      session: number | undefined,
      request: { readonly revision: number },
      command: EditCommand | null,
      label: string,
      /** The node to select afterwards, found in the content the edit leaves. */
      settle: (content: CanvasContent) => string | null,
    ): Promise<EditOutcome> {
      const mine = session ?? get().session;
      const fail = (
        message: string,
        fields: readonly FieldProblem[] = [],
      ): EditOutcome => ({ ok: false, message, fields });
      if (command === null)
        return Promise.resolve(fail("That form can't be applied here."));
      if (mine !== get().session || get().summary === null)
        return Promise.resolve(fail(NO_PROJECT_EDIT));
      if (readOnly()) return Promise.resolve(fail(READ_ONLY_REFUSAL));
      return enqueue(async () => {
        if (get().summary?.revision !== request.revision)
          return fail(
            "The project changed since the popup opened. Close it and open it again.",
          );
        const outcome = await applyGroup(
          mine,
          `popup-${mine}-${++edits}`,
          [command],
          label,
        );
        if (!outcome.ok)
          return fail(
            /Nothing was changed\.$/.test(outcome.message)
              ? `Couldn't apply: ${outcome.message}`
              : `Couldn't apply: ${outcome.message} Nothing was changed.`,
            outcome.fields ?? [],
          );
        const next = settle(get().content);
        if (next !== null) await get().select(next);
        return { ok: true, node: next } as const;
      });
    }

    /** The move of a process's or workflow's module folder to the one `newName` gives, when it is the only thing in it and the new folder is free. */
    async function moveParts(
      target: { readonly path: string; readonly name: string },
      newName: string,
      workflow: boolean,
    ): Promise<EditCommand | null> {
      const folder = moduleFolder(target.path, target.name, workflow);
      const newFolder = folderOf(newName, workflow);
      // a case-only rename keeps the folder, and a folder that is taken stays where it is
      if (folder === null || newFolder === folder) return null;
      const [outline, taken] = await Promise.all([
        engine()
          .outline(target.path)
          .catch(() => null),
        engine()
          .readFile(`${newFolder}/main.nf`)
          .catch(() => null),
      ]);
      if (
        taken === null &&
        outline !== null &&
        !("ok" in outline) &&
        declaresOnly(outline.items, target.name)
      )
        return { kind: "moveFile", path: folder, newPath: newFolder };
      return null;
    }

    const send = <T extends Sent>(
      session: number | undefined,
      call: (revision: number) => Promise<T>,
      after?: (outcome: T) => Promise<void> | void,
    ): Promise<T | EngineRefusal> =>
      enqueue(() => sendNow(session, call, after));

    async function refreshHistory(): Promise<void> {
      try {
        set({ history: await engine().history() });
      } catch {
        // the status stays as it was; the next change carries it
      }
    }

    /** After an apply or a fix: adopt a newer revision; an internal refusal can follow a write that cleared the history. */
    async function afterApply(outcome: ApplyOutcome | Pasted): Promise<void> {
      await adoptNewer(outcome);
      if (!outcome.ok && outcome.code === "internal") await refreshHistory();
    }

    /** `call`, with a throw turned into an internal refusal. */
    async function safely<T>(
      call: () => Promise<T>,
    ): Promise<T | EngineRefusal> {
      try {
        return await call();
      } catch (error) {
        return refusal("internal", messageOf(error));
      }
    }

    /** Undoes only the first part of a group, so a refused second part leaves nothing behind. */
    async function discardFirstPart(session: number): Promise<void> {
      await sendNow(
        session,
        (revision) =>
          safely(() =>
            engine().undo(revision, { discard: true }),
          ) as Promise<HistoryOutcome>,
        async (outcome) => {
          if (!outcome.ok) await refreshHistory();
        },
      );
    }

    /** Sends the code panes' pending edits; outside the queue, as their send is queued itself. */
    const flushPending = async (): Promise<void> => {
      await Promise.all([...flushes].map((flush) => flush().catch(() => {})));
    };

    /** Adds `tab` once and shows it. */
    /** The breadcrumb of a workflow opened without a caller: the engine's shortest call path, none when it fails (F-307). */
    async function trailTo(tab: WorkflowTab): Promise<readonly Crumb[]> {
      try {
        const result = await engine().callPath({
          path: tab.path,
          workflow: tab.workflow,
        });
        if ("ok" in result) return [];
        return result.trail.map((w) => crumbOf(tabFor(w)));
      } catch {
        return [];
      }
    }

    /** A tab about to be added, in the mode the user last chose when it offers it (UX-27, ADR 0127). */
    const opening = (tab: WorkflowTab): WorkflowTab => ({
      ...tab,
      mode: openingMode(tab.kind, tab.path, tab.mode, get().preferredMode),
    });

    /** A metro map elsewhere than the main one opens on the Metro map page too (F-724, UX-16). */
    async function isMetroMap(path: string): Promise<boolean> {
      try {
        const listed = await engine().listFiles();
        if (!("files" in listed)) return false;
        const file = listed.files.find((f) => f.path === path);
        if (file === undefined || file.binary) return false;
        if (!candidateMmds(listed.files).includes(path)) return false;
        const text = await engine().readFile(path);
        return text !== null && hasMetroLine(text);
      } catch {
        return false;
      }
    }

    /**
     * The editor page of a file that has one, asking the engine whether a `.json` file is a samplesheet schema (F-603).
     * A refusal or an error leaves it to a tab.
     */
    async function pageOf(path: string): Promise<FilePage | null> {
      const named = pageForPath(path);
      if (named !== null) return named;
      if (path.endsWith(".mmd"))
        return (await isMetroMap(path)) ? "metro" : null;
      if (!path.endsWith(".json")) return null;
      try {
        const answer = await engine().schemaKind(path);
        return "kind" in answer && answer.kind === "rows"
          ? "samplesheets"
          : null;
      } catch {
        return null;
      }
    }

    /** Opens a file on its page: the tabs stay as they are, but one that still holds the file goes (ADR 0132). */
    async function openOnPage(page: FilePage, path: string): Promise<void> {
      pages.openFile(page, path);
      await get().closeTab(fileTabFor(path).id);
    }

    async function openTab(opened: WorkflowTab): Promise<void> {
      pages.show();
      const isNew = !get().tabs.some((t) => t.id === opened.id);
      const tab = isNew ? opening(opened) : opened;
      if (isNew) set({ tabs: [...get().tabs, tab] });
      const loading = load(tab);
      if (isNew && tab.kind === "workflow") {
        // the tab is already open and loading; its breadcrumb arrives when the engine has answered
        const mine = get().session;
        const trail = await trailTo(tab);
        if (get().session === mine && trail.length > 0)
          set({
            tabs: get().tabs.map((t) =>
              t.id === tab.id ? { ...t, trail } : t,
            ),
          });
      }
      await loading;
    }

    async function stepHistory(
      kind: "undo" | "redo",
      session: number | undefined,
    ): Promise<HistoryOutcome> {
      // the project shown when the key was pressed, not whichever is shown once the flushes are done
      const mine = session ?? get().session;
      if (mine !== get().session)
        return refusal("no-project", "The project changed.");
      // pending code edits become the step that gets undone
      await flushPending();
      pendingPlacement = null;
      return send(
        mine,
        async (revision) => {
          try {
            return await engine()[kind](revision);
          } catch (error) {
            return refusal("internal", messageOf(error));
          }
        },
        async (outcome) => {
          if (outcome.ok) {
            set({
              historyNotice: `${kind === "undo" ? "Undone" : "Redone"}: ${outcome.label}`,
            });
            return;
          }
          // no retry: the top step may no longer be the one the user saw
          set({ historyNotice: outcome.message });
          await adoptNewer(outcome);
          await refreshHistory();
        },
      );
    }

    // what the last copy, paste or delete did: a toast, which replaces the one before it (F-319, UX-05)
    function say(message: string, tone: "success" | "error" = "success"): void {
      toast({ text: message, tone, key: "clipboard" });
    }

    /** A selection of several nodes keeps the ids the view still has. */
    function pruneSelection(): void {
      const { selection: ids, content } = get();
      if (ids.length < 2 || content.status !== "ready") return;
      const present = new Set(content.projection.nodes.map((n) => n.id));
      const kept = ids.filter((id) => present.has(id));
      if (kept.length === ids.length) return;
      if (kept.length === 0) clearSelection();
      else
        set({
          selection: kept,
          selected: kept.length === 1 ? (kept[0] ?? null) : null,
        });
    }

    const nodesOf = (n: number): string => `${n} node${n === 1 ? "" : "s"}`;
    /** `a`, `a and b`, `a, b and c`. */
    const listOf = (items: readonly string[]): string =>
      items.length < 2
        ? items.join("")
        : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
    const failed = (message: string): ClipboardOutcome => ({
      ok: false,
      message,
    });

    /** Pastes with `aliases` into `tab` as one task of the queue; the views it causes keep the viewport. */
    async function pasteNow(
      tab: WorkflowTab,
      aliases: readonly PasteAlias[],
      renames: readonly { readonly from: string; readonly to: string }[],
      at: Point | null,
      mine: number,
    ): Promise<ClipboardOutcome> {
      addsPending++;
      try {
        const outcome = await sendNow(
          mine,
          (revision) =>
            engine().paste(
              {
                target: { path: tab.path, workflow: tab.workflow },
                aliases,
                at,
              },
              revision,
            ),
          afterApply,
        );
        if (!outcome.ok) {
          if (outcome.code !== "read-only") say(outcome.message, "error");
          return failed(outcome.message);
        }
        const { pasted } = outcome;
        await get().selectNodes(pasted);
        const connections = get().clipboard?.connections ?? 0;
        const renamed =
          renames.length === 0
            ? ""
            : ` Renamed ${listOf(renames.map((r) => `${r.from} to ${r.to}`))}.`;
        say(
          `${
            connections === 0
              ? `Pasted ${nodesOf(pasted.length)}.`
              : `Pasted ${nodesOf(pasted.length)} and ${connections} connection${connections === 1 ? "" : "s"}.`
          }${renamed}`,
        );
        return { ok: true };
      } finally {
        addsPending--;
      }
    }

    return {
      source: null,
      session: 0,
      summary: null,
      tabs: [],
      activeTab: null,
      preferredMode: null,
      content: EMPTY,
      portLabels: true,
      lastChange: null,
      selected: null,
      selection: [],
      selectedEdge: null,
      expandedChains: new Map(),
      details: IDLE,
      layoutNotice: null,
      history: EMPTY_HISTORY,
      historyNotice: null,
      reveal: null,
      focusNode: null,
      clipboard: null,
      viewports: new Map(),
      pendingPaste: null,

      async open(request) {
        generation++;
        pendingMove = null;
        pendingPlacement = null;
        const summary = await engine().open(request);
        await get().show(summary, "unsaved");
        return summary;
      },

      async show(summary, source = "project") {
        pages.reset();
        generation++;
        pendingMove = null;
        pendingPlacement = null;
        clearSelection();
        const first = defaultWorkflowRef(summary.workflows);
        const tab = first === null ? null : opening(tabFor(first));
        set({
          source,
          session: get().session + 1,
          summary,
          tabs: tab === null ? [] : [tab],
          activeTab: null,
          content: EMPTY,
          lastChange: null,
          layoutNotice: summary.layout.message,
          history: EMPTY_HISTORY,
          historyNotice: null,
          reveal: null,
          focusNode: null,
          pendingPaste: null,
          viewports: new Map(),
          selectedEdge: null,
          expandedChains: new Map(),
        });
        if (tab !== null) await load(tab);
      },

      projectGone() {
        if (get().source !== "project") return;
        pages.reset();
        generation++;
        pendingPlacement = null;
        clearSelection();
        set({
          source: null,
          session: get().session + 1,
          summary: null,
          tabs: [],
          activeTab: null,
          content: EMPTY,
          lastChange: null,
          layoutNotice: null,
          history: EMPTY_HISTORY,
          historyNotice: null,
          reveal: null,
          focusNode: null,
          pendingPaste: null,
          viewports: new Map(),
          selectedEdge: null,
          expandedChains: new Map(),
        });
      },

      async changed(change) {
        const { summary } = get();
        if (summary === null) return;
        // a workflow renamed (or renamed back) keeps its tab, and its view mode
        const renamed = renamedTabs(summary.workflows, change.workflows);
        // a stale tab that already holds a new id gives way to the renamed one
        const taken = new Set([...renamed.values()].map((w) => tabFor(w).id));
        // a file tab follows its file when the change moved it (F-303)
        const moves = change.moves ?? [];
        const following = (t: WorkflowTab): WorkflowTab => {
          if (moves.length === 0 || t.kind === "changes") return t;
          if (!isFileLike(t)) {
            // a workflow tab follows its script, and so do the crumbs that name it (F-313)
            const trail = (t.trail ?? []).map((c) => ({
              ...c,
              path: movedPath(c.path, moves),
            }));
            const at = movedPath(t.path, moves);
            if (at === t.path) return { ...t, trail };
            return {
              ...tabFor({ path: at, name: t.workflow }, trail),
              mode: t.mode,
            };
          }
          const to = movedPath(t.path, moves);
          if (to === t.path) return t;
          return {
            ...(t.kind === "moduleSpec"
              ? moduleSpecTabFor(to)
              : fileLikeTabFor(to)),
            mode: t.mode,
          };
        };
        const followed = new Map(
          get()
            .tabs.map((t) => [t.id, following(t).id] as const)
            .filter(([from, to]) => from !== to),
        );
        // a file tab goes with its file (text null: deleted, e.g. by undoing CreateProcess)
        const deleted = new Set(
          change.files.filter((f) => f.text === null).map((f) => f.path),
        );
        pages.follow(moves, deleted);
        const before = get().tabs.map(following);
        const tabs = before
          // a file renamed to a page's file has its editor there, not in a tab
          .filter((t) => t.kind !== "file" || pageForPath(t.path) === null)
          .filter((t) => renamed.has(t.id) || !taken.has(t.id))
          // a script's workflow tabs go with it too (F-313)
          .filter((t) => t.kind === "changes" || !deleted.has(t.path))
          .map((t) => {
            const to = renamed.get(t.id);
            if (isFileLike(t)) return t;
            const trail = carriedTrail(
              t.trail ?? [],
              renamed,
              change.workflows,
            );
            return to === undefined
              ? { ...t, trail }
              : { ...tabFor(to, trail), mode: t.mode };
          });
        const current = followed.get(get().activeTab ?? "") ?? get().activeTab;
        const moved = current === null ? undefined : renamed.get(current);
        let activeTab = moved === undefined ? current : tabFor(moved).id;
        // the active file tab went: the previous tab takes over, else the first left
        const closed =
          activeTab !== null && !tabs.some((t) => t.id === activeTab)
            ? before.find((t) => t.id === activeTab)
            : undefined;
        if (closed !== undefined) {
          const at = before.indexOf(closed);
          const left = before
            .slice(0, at)
            .reverse()
            .find((t) => tabs.some((k) => k.id === t.id));
          activeTab = left?.id ?? tabs[0]?.id ?? null;
        }
        set({
          tabs,
          activeTab,
          history: change.history,
          historyNotice: null,
          summary: {
            ...summary,
            // read from the store: a `changed` before this one may have landed while this one waited
            files: foldFiles(
              get().summary?.files ?? summary.files,
              change.files,
            ),
            revision: change.revision,
            workflows: change.workflows,
          },
          lastChange: {
            revision: change.revision,
            paths: change.files.map((f) => f.path),
          },
        });
        const active = tabs.find((t) => t.id === activeTab);
        if (closed !== undefined && active !== undefined) {
          if (!isFileLike(closed)) set({ selected: null });
          await load(active);
          return;
        }
        if (active !== undefined && isFileLike(active)) return;
        if (active !== undefined) {
          await load(active, true);
          await resendMove(active);
          const { selected } = get();
          if (selected !== null) await loadDetails(selected);
          else pruneSelection();
          return;
        }
        const first = defaultWorkflowRef(change.workflows);
        if (first === null) return;
        const tab = opening(tabFor(first));
        set({ tabs: [tab] });
        await load(tab);
      },

      openWorkflow: (path, workflow) =>
        openTab(tabFor({ path, name: workflow })),

      async openCallee(node) {
        const { tabs, activeTab, session } = get();
        const active = tabs.find((t) => t.id === activeTab);
        if (active === undefined || isFileLike(active))
          return { ok: false, message: "Open a workflow tab first." };
        let result: Awaited<ReturnType<EngineApi["calleeWorkflow"]>>;
        try {
          result = await engine().calleeWorkflow({
            path: active.path,
            workflow: active.workflow,
            node,
          });
        } catch (error) {
          result = refusal("internal", messageOf(error));
        }
        if (get().session !== session)
          return { ok: false, message: "The project changed." };
        if ("ok" in result) {
          toast({ text: result.message, tone: "error", key: "navigation" });
          return { ok: false, message: result.message };
        }
        pages.show();
        // the path the user took replaces whatever trail an open tab had
        const crumbed = tabFor(result, [
          ...(active.trail ?? []),
          crumbOf(active),
        ]);
        const wasOpen = get().tabs.some((t) => t.id === crumbed.id);
        const tab = wasOpen ? crumbed : opening(crumbed);
        set({
          tabs: wasOpen
            ? get().tabs.map((t) =>
                t.id === tab.id ? { ...t, trail: tab.trail } : t,
              )
            : [...get().tabs, tab],
        });
        await load(get().tabs.find((t) => t.id === tab.id) ?? tab);
        return { ok: true, tab: tab.id };
      },

      async openFile(path) {
        const { summary, session } = get();
        if (summary === null) return;
        const workflow = defaultWorkflowRef(
          summary.workflows.filter((w) => w.path === path),
        );
        if (workflow !== null) return openTab(tabFor(workflow));
        const page = await pageOf(path);
        // the project may have been replaced while the engine was asked
        if (get().session !== session) return;
        if (page !== null) return openOnPage(page, path);
        await openTab(fileLikeTabFor(path));
      },

      async openPath(path) {
        const { summary, session } = get();
        if (summary === null) return "missing";
        const target = openTargetOf(path, summary.workflows);
        if (target.kind === "workflow") {
          await openTab(tabFor(target.ref));
          return "workflow";
        }
        // a binary file is listed but never opened: a notice instead of a tab (FI-32, ADR 0089). The flag comes from
        // the file list, so no bytes are read.
        let binary = false;
        try {
          const listed = await engine().listFiles();
          binary =
            "files" in listed &&
            listed.files.some((f) => f.path === path && f.binary === true);
        } catch {
          binary = false;
        }
        if (get().session !== session) return "missing";
        if (binary) {
          toast({
            text: `${path.slice(path.lastIndexOf("/") + 1)} is a binary file. nf-builder keeps it and exports it unchanged but can't open it.`,
            tone: "info",
            key: "binary-file",
          });
          return "binary";
        }
        let text: string | null;
        try {
          text = await engine().readFile(path);
        } catch {
          text = null;
        }
        // the project may have been replaced while the file was read
        if (text === null || get().session !== session) return "missing";
        const page = await pageOf(path);
        if (get().session !== session) return "missing";
        if (page !== null) {
          await openOnPage(page, path);
          return "page";
        }
        await openTab(fileLikeTabFor(path));
        return "file";
      },

      async openChanges() {
        if (get().summary === null) return;
        await openTab(changesTabFor());
      },

      async closeTab(id) {
        const { tabs, activeTab, summary } = get();
        const at = tabs.findIndex((t) => t.id === id);
        const tab = tabs[at];
        if (tab === undefined) return;
        if (!closesTab(tab, summary?.workflows ?? [], tabs.length)) return;
        const rest = tabs.filter((t) => t.id !== id);
        const viewports = new Map(get().viewports);
        viewports.delete(id);
        const expandedChains = new Map(get().expandedChains);
        expandedChains.delete(id);
        set({ tabs: rest, viewports, expandedChains });
        if (activeTab !== id) return;
        const next = rest[at - 1] ?? rest[at];
        if (next !== undefined) {
          await load(next);
          return;
        }
        generation++;
        clearSelection();
        set({ activeTab: null, content: EMPTY });
      },

      setViewport(tab, viewport, user, size) {
        const viewports = new Map(get().viewports);
        // a fit (the button, a refit) is not the user's own: it lets the next resize refit again
        viewports.set(tab, { ...viewport, user, size });
        set({ viewports });
      },

      revealCode(path, range) {
        if (!pages.reveal(path)) pages.show();
        set({
          reveal: { path, start: range.start, end: range.end, seq: ++requests },
        });
      },

      focusOn(id) {
        pages.show();
        set({ focusNode: { id, seq: ++requests } });
      },

      async selectTab(id) {
        const tab = get().tabs.find((t) => t.id === id);
        if (tab !== undefined) await openTab(tab);
      },

      setMode(tabId, mode) {
        set({
          tabs: get().tabs.map((t) =>
            t.id === tabId &&
            modesFor(t.kind, t.path).some((m) => m.mode === mode)
              ? { ...t, mode }
              : t,
          ),
        });
      },

      chooseMode(tabId, mode) {
        get().setMode(tabId, mode);
        const tab = get().tabs.find((t) => t.id === tabId);
        const modes = tab === undefined ? [] : modesFor(tab.kind, tab.path);
        if (!modes.some((m) => m.mode === mode)) return;
        get().rememberMode(mode);
      },

      rememberMode(mode) {
        set({
          preferredMode: mode === "split" || mode === "code" ? mode : null,
        });
      },

      setPortLabels(portLabels) {
        set({ portLabels });
      },

      apply: (command, session, options) =>
        send(
          session,
          (revision) => engine().apply(command, revision, options),
          afterApply,
        ),

      async applyFix(fix, revision, session, options) {
        const mine = session ?? get().session;
        if (mine !== get().session)
          return refusal("no-project", "The project changed.");
        await flushPending();
        return send(
          mine,
          () => engine().applyFix(fix, revision, options),
          afterApply,
        );
      },

      undo: (session) => stepHistory("undo", session),
      redo: (session) => stepHistory("redo", session),

      registerFlush(flush) {
        flushes.add(flush);
        return () => void flushes.delete(flush);
      },

      flushEdits: flushPending,

      async select(id) {
        if (id === null) {
          clearSelection();
          return;
        }
        const { selected, details } = get();
        if (id === selected && details.status !== "unavailable") return;
        await loadDetails(id);
      },

      async selectNodes(ids) {
        const unique = [...new Set(ids)];
        if (unique.length === 0) {
          clearSelection();
          return;
        }
        if (unique.length === 1) {
          await get().select(unique[0] as string);
          return;
        }
        selection++;
        set({
          selected: null,
          selection: unique,
          selectedEdge: null,
          details: IDLE,
        });
      },

      async deleteSelection(session) {
        const ids = get().selection;
        if (readOnly()) return failed(READ_ONLY_REFUSAL);
        if (ids.length === 0) return failed("Nothing is selected.");
        // a take or an emit pill on its own is removed with its call sites (F-316, UX-51)
        const { content } = get();
        const only =
          ids.length === 1 && content.status === "ready"
            ? content.projection.nodes.find((n) => n.id === ids[0])
            : undefined;
        const pill =
          only?.kind === "take" || only?.kind === "emit" ? only : undefined;
        const outcome = await rewire(
          "delete",
          (target): EditCommand =>
            pill
              ? {
                  kind: pill.kind === "take" ? "removeTake" : "removeEmit",
                  target,
                  name: pill.name,
                }
              : { kind: "deleteNodes", target, nodes: ids },
          session,
        );
        if (!outcome.ok) return failed(outcome.message);
        clearSelection();
        say(
          pill
            ? `Removed ${pill.kind} ${pill.name}.`
            : `Deleted ${nodesOf(ids.length)}.`,
        );
        return { ok: true };
      },

      async copySelection(session) {
        const mine = session ?? get().session;
        const ids = get().selection;
        const { content } = get();
        const tab = workflowTab();
        if (mine !== get().session || get().summary === null)
          return failed("No project is open.");
        if (tab === undefined || content.status !== "ready")
          return failed("Open a workflow tab to copy nodes.");
        if (ids.length === 0) return failed("Nothing is selected.");
        // pending code edits are in the project before it is read
        await flushPending();
        const positions: Record<string, Point> = {};
        for (const id of ids) {
          const at = content.positions[id];
          if (at !== undefined) positions[id] = at;
        }
        return enqueue(async () => {
          try {
            const result = await engine().copy({
              path: tab.path,
              workflow: tab.workflow,
              nodes: ids,
              positions,
            });
            if ("ok" in result) {
              say(`Couldn't copy: ${result.message}`, "error");
              return failed(result.message);
            }
            set({ clipboard: result.summary });
            const { widened } = result.summary;
            say(
              widened.length === 0
                ? `Copied ${nodesOf(result.summary.nodes)}.`
                : `Copied ${nodesOf(result.summary.nodes)}: the whole statement of ${listOf(widened)}.`,
            );
            return { ok: true } as const;
          } catch (error) {
            say(`Couldn't copy: ${messageOf(error)}`, "error");
            return failed(messageOf(error));
          }
        });
      },

      async paste(at, session) {
        const mine = session ?? get().session;
        const tab = workflowTab();
        if (mine !== get().session || get().summary === null)
          return failed("No project is open.");
        if (readOnly()) return failed(READ_ONLY_REFUSAL);
        if (tab === undefined)
          return failed("Open a workflow tab to paste nodes.");
        await flushPending();
        return enqueue(async () => {
          let plan: Awaited<ReturnType<EngineApi["planPaste"]>>;
          try {
            plan = await engine().planPaste({
              target: { path: tab.path, workflow: tab.workflow },
            });
          } catch (error) {
            say(`Couldn't paste: ${messageOf(error)}`, "error");
            return failed(messageOf(error));
          }
          if ("ok" in plan) {
            say(plan.message, "error");
            return failed(plan.message);
          }
          if (plan.aliases.length > 0) {
            set({
              pendingPaste: {
                aliases: plan.aliases,
                renames: plan.renames,
                at,
              },
            });
            return { ok: true } as const;
          }
          return pasteNow(tab, [], plan.renames, at, mine);
        });
      },

      async confirmPaste() {
        const pending = get().pendingPaste;
        const tab = workflowTab();
        set({ pendingPaste: null });
        if (pending === null || tab === undefined)
          return failed("Nothing is waiting to be pasted.");
        const mine = get().session;
        return enqueue(() =>
          pasteNow(tab, pending.aliases, pending.renames, pending.at, mine),
        );
      },

      cancelPaste() {
        set({ pendingPaste: null });
      },

      async moveNodes(moves) {
        if (readOnly()) return;
        const { content, tabs, activeTab } = get();
        const tab = tabs.find((t) => t.id === activeTab);
        if (content.status !== "ready" || tab === undefined) return;
        const rounded: Record<string, Point> = {};
        for (const [id, at] of Object.entries(moves)) {
          const x = Math.round(at.x);
          const y = Math.round(at.y);
          const now = content.positions[id];
          if (now === undefined || now.x !== x || now.y !== y)
            rounded[id] = { x, y };
        }
        if (Object.keys(rounded).length === 0) return;
        set({
          content: {
            ...content,
            positions: { ...content.positions, ...rounded },
          },
        });
        await save(tab, content.revision, rounded, false);
      },

      async placeNodes(at, placement) {
        const { content, tabs, activeTab } = get();
        const tab = tabs.find((t) => t.id === activeTab);
        if (
          content.status !== "ready" ||
          tab === undefined ||
          tab.id !== at.tab ||
          content.revision !== at.revision
        )
          return;
        // a node the user moved while the layout ran keeps its place; a replace overrides on purpose, and so do the nodes
        // a run was asked to move (`saved`: the selection of Auto-layout selected nodes, F-310)
        const present = new Set(content.projection.nodes.map((n) => n.id));
        const positions = placement.replace
          ? placement.positions
          : {
              ...placement.positions,
              ...Object.fromEntries(
                Object.entries(content.positions).filter(([id]) =>
                  present.has(id),
                ),
              ),
              ...placement.saved,
            };
        set({
          content: {
            ...content,
            positions,
            notice: placement.notice,
          },
        });
        if (placement.replace || Object.keys(placement.saved).length > 0)
          await save(tab, content.revision, placement.saved, placement.replace);
      },

      addFromPalette(request, session) {
        const mine = session ?? get().session;
        const fail = (message: string): PaletteAddOutcome => ({
          ok: false,
          message,
        });
        const { summary, tabs } = get();
        const tab = tabs.find((t) => t.id === request.tab);
        const action = paletteAction({
          key: request.item,
        });
        if (mine !== get().session || summary === null)
          return Promise.resolve(fail(NO_PROJECT_ADD));
        if (readOnly()) return Promise.resolve(fail(READ_ONLY_REFUSAL));
        // a config scope needs no workflow, so it is added from any tab (F-314, ADR 0076)
        const needsWorkflow = action?.kind !== "config";
        if (needsWorkflow && (tab === undefined || tab.kind !== "workflow"))
          return Promise.resolve(fail(FILE_TAB_ADD));
        if (action === null) return Promise.resolve(fail(NO_ACTION_ADD));
        // an operator needs an edge to go into (F-308); a drop on the pane or a key with none selected says so
        if (isOperatorKey(request.item) && request.edge === undefined)
          return Promise.resolve(fail(OPERATOR_NEEDS_EDGE));
        const called = request.label ?? request.item;
        addsPending++;
        return enqueue(async () => {
          try {
            const plan = await engine()
              .paletteAddPlan({
                item: request.item,
                target: {
                  path: tab?.path ?? "",
                  workflow: tab?.kind === "workflow" ? tab.workflow : null,
                },
                ...(request.choice ? { choice: request.choice } : {}),
                ...(request.edge ? { edge: request.edge } : {}),
              })
              .catch((error: unknown) => refusal("internal", messageOf(error)));
            // an `invalid` refusal is a reason about this item (read as "Couldn't add X: <reason>"); the others say what's wrong
            if ("ok" in plan)
              return fail(
                plan.code === "invalid"
                  ? `Couldn't add ${called}: ${plan.message} Nothing was changed.`
                  : plan.message,
              );
            return await applyPlanned(
              mine,
              request.tab,
              tab?.id,
              request.at,
              plan,
              plan.commands,
            );
          } finally {
            addsPending--;
          }
        });
      },

      insertFromRegistry(request, session) {
        const mine = session ?? get().session;
        const { module } = request;
        const fail = (message: string): PaletteAddOutcome => ({
          ok: false,
          message,
        });
        const tab = get().tabs.find((t) => t.id === request.tab);
        if (mine !== get().session || get().summary === null)
          return Promise.resolve(fail(NO_PROJECT_ADD));
        if (readOnly()) return Promise.resolve(fail(READ_ONLY_REFUSAL));
        if (tab === undefined || tab.kind !== "workflow")
          return Promise.resolve(fail(FILE_TAB_ADD));
        const target = { path: tab.path, workflow: tab.workflow };
        const nothing = (reason: string) =>
          fail(`Couldn't insert ${module}: ${reason} Nothing was changed.`);
        addsPending++;
        return enqueue(async () => {
          try {
            const client = registry();
            let listed: RegistryIndex["modules"][number] | undefined;
            try {
              listed = (await client.index()).modules.find(
                (m) => m.name === module,
              );
            } catch (error) {
              return nothing(toFailure(error).message);
            }
            if (listed === undefined)
              return nothing("it isn't in the registry index.");
            if (listed.version === null) return nothing(liveOnlyReason(module));
            if (listed.component === null)
              return nothing(noComponentReason(module));
            const { version, component } = listed;
            const plan = await engine()
              .registryInsertPlan({ module, component, target })
              .catch((error: unknown) => refusal("internal", messageOf(error)));
            if ("ok" in plan)
              return plan.code === "invalid"
                ? nothing(plan.message)
                : fail(plan.message);
            let commands = plan.commands;
            if (plan.needsBundle) {
              let files: ReturnType<typeof bundleFilesOf>;
              try {
                const root = await client.bundle(module, version);
                files = bundleFilesOf(await resolveBundles(client, root));
              } catch (error) {
                return nothing(toFailure(error).message);
              }
              commands = plan.commands.map((c) =>
                c.kind === "insertRegistryModule" ? { ...c, bundle: files } : c,
              );
            }
            if (mine !== get().session) return fail(NO_PROJECT_ADD);
            return await applyPlanned(
              mine,
              request.tab,
              tab.id,
              request.at,
              plan,
              commands,
            );
          } finally {
            addsPending--;
          }
        });
      },

      includeGithubPipeline(request, session) {
        const mine = session ?? get().session;
        const slug = repoSlug(request.repo);
        const fail = (message: string): PaletteAddOutcome => ({
          ok: false,
          message,
        });
        const tab = get().tabs.find((t) => t.id === request.tab);
        if (mine !== get().session || get().summary === null)
          return Promise.resolve(fail(NO_PROJECT_ADD));
        if (readOnly()) return Promise.resolve(fail(READ_ONLY_REFUSAL));
        if (tab === undefined || tab.kind !== "workflow")
          return Promise.resolve(fail(FILE_TAB_ADD));
        const target = { path: tab.path, workflow: tab.workflow };
        addsPending++;
        return enqueue(async () => {
          try {
            const plan = await pipeline()
              .importPipelinePlan({
                target,
                name: request.repo.name,
                label: slug,
                files: request.files,
                choices: request.choices,
              })
              .catch((error: unknown) => refusal("internal", messageOf(error)));
            // the engine's refusals already name the repository and end "Nothing was changed."
            if ("ok" in plan) return fail(plan.message);
            if (mine !== get().session) return fail(NO_PROJECT_ADD);
            return await applyPlanned(
              mine,
              request.tab,
              tab.id,
              request.at,
              plan,
              plan.commands,
            );
          } finally {
            addsPending--;
          }
        });
      },

      async insertOperator(request, session) {
        const { content, activeTab } = get();
        const edge =
          content.status === "ready" && activeTab === request.tab
            ? content.projection.edges.find((e) => e.id === request.edge)
            : undefined;
        // whatever happens, the user has acted on an edge: none stays selected (UX-26)
        set({ selectedEdge: null });
        if (edge === undefined) {
          const mine = session ?? get().session;
          if (mine !== get().session || get().summary === null)
            return { ok: false, message: NO_PROJECT_ADD };
          return {
            ok: false,
            message: readOnly() ? READ_ONLY_REFUSAL : EDGE_GONE,
          };
        }
        return get().addFromPalette(
          {
            item: request.item,
            tab: request.tab,
            at: request.at,
            ...(request.label === undefined ? {} : { label: request.label }),
            edge: edge.to,
          },
          session,
        );
      },

      selectEdge(id) {
        if (get().selectedEdge !== id) set({ selectedEdge: id });
      },

      toggleChain(id) {
        const tab = get().activeTab;
        if (tab === null) return;
        const all = new Map(get().expandedChains);
        const open = new Set(all.get(tab));
        if (!open.delete(id)) open.add(id);
        if (open.size === 0) all.delete(tab);
        else all.set(tab, open);
        set({ expandedChains: all });
      },

      async includeCandidates(tab, kind, session) {
        const mine = session ?? get().session;
        const found = get().tabs.find((t) => t.id === tab);
        const fail = (message: string): IncludeCandidatesOutcome => ({
          ok: false,
          message,
        });
        if (mine !== get().session || get().summary === null)
          return fail(NO_PROJECT_ADD);
        if (readOnly()) return fail(READ_ONLY_REFUSAL);
        if (found === undefined || found.kind !== "workflow")
          return fail(FILE_TAB_ADD);
        const listed = await engine()
          .includeCandidates({ caller: found.path, kind })
          .catch((error: unknown) => refusal("internal", messageOf(error)));
        return "ok" in listed
          ? fail(listed.message)
          : { ok: true, candidates: listed.candidates };
      },

      editDeclaration(request, session) {
        const { form, at } = request;
        // the params and output blocks and the chain and factory statements are one command each (F-305)
        if (at.kind !== "declaration")
          return applyFormGroup(
            session,
            request,
            formCommand(at, form),
            formTitle(at, form.kind),
            (content) => nodeAfterStatementEdit(request.node, form, content),
          );
        const workflow = form.kind === "workflow";
        const noun = declarationNoun(form.kind);
        return applyDeclarationGroup(
          session,
          request,
          formName(form),
          workflow,
          async (target) => {
            const commands: EditCommand[] = [
              {
                kind: "updateDeclaration",
                path: target.path,
                name: target.name,
                form,
              },
            ];
            if (formName(form) !== target.name) {
              commands.push({
                kind: "renameDeclaration",
                path: target.path,
                name: target.name,
                newName: formName(form),
              });
              const move =
                noun === "process" || noun === "workflow"
                  ? await moveParts(target, formName(form), workflow)
                  : null;
              if (move) commands.push(move);
            }
            return commands;
          },
          noun,
        );
      },

      migrateProcess(request, session) {
        const { at, types } = request;
        if (at.kind !== "declaration")
          return Promise.resolve({
            ok: false,
            message: "That can't be migrated.",
            fields: [],
          });
        return applyFormGroup(
          session,
          request,
          { kind: "migrateProcess", path: at.path, name: at.name, types },
          `Migrate ${at.name} to typed`,
          () => request.node,
        );
      },

      editDeclarationText(request, session) {
        const { name, text } = request;
        if (request.at.kind !== "declaration")
          return applyFormGroup(
            session,
            request,
            { kind: "replaceDeclaration", at: request.at, text },
            request.title ?? "Edit code",
            (content) =>
              request.form === undefined
                ? request.node
                : nodeAfterStatementEdit(request.node, request.form, content),
          );
        const workflow = request.workflow === true;
        const noun = request.form
          ? declarationNoun(request.form.kind)
          : workflow
            ? "workflow"
            : "process";
        // the name the declaration ends with: a rename made in Configure after the code was edited comes last
        const last = request.newName ?? name;
        return applyDeclarationGroup(
          session,
          request,
          last,
          workflow,
          async (target) => {
            const rename = (from: string, to: string): EditCommand => ({
              kind: "renameDeclaration",
              path: target.path,
              name: from,
              newName: to,
            });
            const commands: EditCommand[] = [];
            // a rename first, so the replace finds the declaration under the name its text gives
            if (name !== target.name) commands.push(rename(target.name, name));
            commands.push({
              kind: "replaceDeclaration",
              at: { kind: "declaration", path: target.path, name },
              text,
            });
            if (last !== name) commands.push(rename(name, last));
            if (
              last !== target.name &&
              (noun === "process" || noun === "workflow")
            ) {
              const move = await moveParts(target, last, workflow);
              if (move) commands.push(move);
            }
            return commands;
          },
          noun,
        );
      },

      addPlugin(request, session) {
        const mine = session ?? get().session;
        const fail = (message: string): PluginAddOutcome => ({
          ok: false,
          message,
        });
        const { summary } = get();
        if (mine !== get().session || summary === null)
          return Promise.resolve(fail(NO_PROJECT_ADD));
        if (readOnly()) return Promise.resolve(fail(READ_ONLY_REFUSAL));
        const { id, version } = request;
        return enqueue(async () => {
          await flushPending();
          const group = `plugin-${mine}-${++adds}`;
          const label = `Add plugin ${id}@${version}`;
          const refused = (outcome: EngineRefusal): PluginAddOutcome =>
            fail(`Couldn't add ${id}: ${outcome.message} Nothing was changed.`);
          const missing = !get().summary?.files.some(
            (f) => f.path === CONFIG_PATH,
          );
          if (missing) {
            const creating = await sendNow(
              mine,
              (revision) =>
                safely(() =>
                  engine().apply(
                    { kind: "createFile", path: CONFIG_PATH },
                    revision,
                    { group, label },
                  ),
                ) as Promise<ApplyOutcome>,
              afterApply,
            );
            if (!creating.ok) return refused(creating);
          }
          const adding = await sendNow(
            mine,
            async (revision) => {
              try {
                return await engine().apply(
                  {
                    kind: "addConfigPlugin",
                    path: CONFIG_PATH,
                    id: `${id}@${version}`,
                  },
                  revision,
                  { group, label },
                );
              } catch (error) {
                return refusal("internal", messageOf(error));
              }
            },
            afterApply,
          );
          if (!adding.ok) {
            if (missing) await discardFirstPart(mine);
            return refused(adding);
          }
          return { ok: true, id, version };
        });
      },

      connect: (from, to, session) =>
        rewire(
          "connect",
          (target) => ({ kind: "connect", target, from, to }),
          session,
        ),

      disconnect: (port, session) =>
        rewire(
          "disconnect",
          (target) => ({ kind: "disconnect", target, port }),
          session,
        ),

      async connectionTargets(from, session) {
        const mine = session ?? get().session;
        const tab = workflowTab();
        if (mine !== get().session || tab === undefined || readOnly())
          return null;
        try {
          const result = await engine().connectionTargets({
            path: tab.path,
            workflow: tab.workflow,
            from,
          });
          if ("ok" in result) return null;
          // a newer revision or project, or another tab, makes the answer stale
          if (
            mine !== get().session ||
            workflowTab()?.id !== tab.id ||
            result.revision !== get().summary?.revision
          )
            return null;
          return result.targets;
        } catch {
          return null;
        }
      },

      async portDropPlan(from, node, session) {
        const mine = session ?? get().session;
        const tab = workflowTab();
        if (mine !== get().session || tab === undefined || readOnly())
          return null;
        // an engine error is tried once more; a plan from an older revision is kept, the drop checks it
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const result = await engine().portDropPlan({
              path: tab.path,
              workflow: tab.workflow,
              from,
              node,
            });
            // another project or tab makes the answer stale
            if (mine !== get().session || workflowTab()?.id !== tab.id)
              return null;
            return result;
          } catch {
            // fall through to the second attempt
          }
        }
        return null;
      },

      async connectChoices(from, session) {
        const mine = session ?? get().session;
        const shown = get().content;
        if (shown.status !== "ready") return null;
        const targets = await get().connectionTargets(from, mine);
        if (targets === null) return null;
        const calls = shown.projection.nodes
          .filter((n) => n.kind === "call")
          .map((n) => n.id);
        const plans = await Promise.all(
          calls.map((id) => get().portDropPlan(from, id, mine)),
        );
        const drops = new Map<string, PortDropResult | EngineRefusal>();
        calls.forEach((id, i) => {
          const plan = plans[i];
          if (plan !== null && plan !== undefined) drops.set(id, plan);
        });
        return connectChoices(
          canvasView(shown.projection, { portLabels: false }),
          targets,
          drops,
        );
      },

      addPortAndConnect(answer, session) {
        const mine = session ?? get().session;
        if (readOnly())
          return Promise.resolve(refusal("read-only", READ_ONLY_REFUSAL));
        if ("ok" in answer) {
          dropFailed(answer.message);
          return Promise.resolve(answer);
        }
        const plan = answer;
        addsPending++;
        return enqueue(async () => {
          try {
            if (get().summary?.revision !== plan.revision) {
              const stale = refusal(
                "internal",
                "The project changed while you were dropping.",
              );
              dropFailed(stale.message, plan);
              return stale;
            }
            const outcome = await applyGroup(
              mine,
              `drop-${mine}-${++adds}`,
              plan.commands,
              plan.label,
            );
            if (!outcome.ok && outcome.code !== "read-only")
              dropFailed(outcome.message, plan);
            return outcome;
          } finally {
            addsPending--;
          }
        });
      },
    };
  });
}

export const canvasStore = createCanvasStore(
  getEngine,
  isReadOnly,
  undefined,
  undefined,
  {
    show: showWorkflow,
    reset: () => {
      pageStore.getState().reset();
      // the palette search belongs to the project it was typed in
      leftViewStore.getState().setQuery("");
    },
    openFile: (page, path) => {
      pageStore.getState().openFile(page, path);
      // below 1024 px there are no pages: say why nothing opened (UX-04)
      if (isReadOnly())
        toast({
          text: `${fileName(path)} opens on screens 1024 px or wider.`,
          tone: "info",
          key: "page-read-only",
        });
    },
    reveal: revealOnPage,
    follow: (moves, deleted) => pageStore.getState().follow(moves, deleted),
  },
);
onEngineChange((change) => void canvasStore.getState().changed(change));

export function useWorkspace<T>(
  selector: (state: WorkspaceState & WorkspaceActions) => T,
): T {
  return useStore(canvasStore, selector);
}
