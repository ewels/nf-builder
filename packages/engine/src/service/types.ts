// The engine's API as plain data (F-113, ADR 0003). Pure TypeScript: the Comlink bridge in apps/web wraps it. Every result
// survives structuredClone, so it can cross the worker boundary unchanged.

import type {
  DeclarationForm,
  Diagnostic,
  EditCommand,
  FieldProblem,
  FileText,
  FormAddress,
  FormChoices,
  PaletteView,
  ParseProblem,
  ParseStatus,
  PortRef,
  Projection,
  QuickFix,
  RefusalCode,
  SamplesheetsView,
  SchemaView,
  SourceLanguage,
  TextPatch,
  WorkflowRef,
  WorkflowTarget,
} from "@nf-builder/lang-core";
import type { ClipboardSummary, CopyRequest } from "../clipboard/fragment";
import type { PasteAlias } from "../clipboard/paste";
import type { ConfigSchema, ConfigView } from "../config/types";
import type { NodeDetails, OutlineItem } from "../details/types";
import type { DraftLints } from "../diagnostics/draft";
import type { DocsView } from "../docs-view/types";
import type { ConnectionTarget } from "../edit/connection-targets";
import type { FreshNameRequest } from "../edit/fresh-name";
import type { PortDropPlan, PortDropRequest } from "../edit/port-drop";
import type {
  RegistryInsertPlanBody,
  RegistryInsertRequest,
} from "../edit/registry-insert-plan";
import type { ProjectFiles, RegistryFolder } from "../files/types";
import type { MigrationInput } from "../form/migrate";
import type { HistoryStatus } from "../history/history";
import type { HoverResult } from "../hover/hover";
import type {
  LayoutChange,
  LayoutStatus,
  LayoutWrite,
  MoveHint,
  Point,
  Positions,
} from "../layout";
import type { MetroDifferences } from "../metro/differences";
import type { ProjectFile } from "../model/project";
import type {
  ModuleSpecUpdatePreview,
  ModuleSpecView,
} from "../module-spec/types";
import type {
  IncludeCandidate,
  IncludeCandidatesRequest,
  PaletteAddPlan,
  PaletteAddRequest,
} from "../palette-add";
import type {
  ImportPipelinePlan,
  ImportPipelineRequest,
  PipelineEntryRequest,
  PipelineEntryResult,
  PipelineReview,
  PipelineReviewRequest,
} from "../pipeline-import";
import type { PluginScopes } from "../plugins/config-scopes";
import type { DeclaredPlugin } from "../plugins/declared";
import type { DocumentationTarget } from "../problems/doc-target";
import type { RegistryModuleInfo } from "../registry/status";
import type { ProjectReport } from "../report/report";
import type { TemplateList } from "../templates";

export interface OpenRequest {
  readonly version: string;
  readonly files: readonly ProjectFile[];
}

export type LoadPhase = "loading" | "parsing" | "modelling";

/** Advisory loading progress. `done` counts files started (parsing begins on each), not finished; `path` is null outside the parsing phase. */
export interface LoadProgress {
  readonly phase: LoadPhase;
  readonly done: number;
  readonly total: number;
  readonly path: string | null;
}

export type { ProjectFiles, RegistryFolder } from "../files/types";

export interface FileSummary {
  readonly path: string;
  readonly language: SourceLanguage;
  readonly status: ParseStatus;
  readonly problems: number;
  /** A binary file: kept and exported unchanged, never opened (F-407, ADR 0089). Absent for text files. */
  readonly binary?: true;
  /** The size in bytes of a binary file. */
  readonly size?: number;
}

export interface ProjectSummary {
  readonly revision: number;
  readonly version: string;
  readonly files: readonly FileSummary[];
  readonly workflows: readonly WorkflowRef[];
  /** How the layout sidecar read at open (F-207). */
  readonly layout: LayoutStatus;
}

export interface ProjectChange {
  readonly revision: number;
  readonly files: readonly FileText[];
  /** The files whose model was recomputed, sorted. */
  readonly remodelled: readonly string[];
  readonly workflows: readonly WorkflowRef[];
  /** The undo history after this change (F-209). */
  readonly history: HistoryStatus;
  /** The files or folders this change moved, so open tabs can follow them (F-303); absent when none. */
  readonly moves?: readonly MoveHint[];
}

export type EngineRefusalCode =
  | RefusalCode
  | "stale"
  | "no-project"
  | "no-history"
  /** Returned only by the page's canvas store below 1024 px (F-703, UX-04), never by the worker. */
  | "read-only";

export interface EngineRefusal {
  readonly ok: false;
  /** The project's revision, null without a project. */
  readonly revision: number | null;
  readonly code: EngineRefusalCode;
  readonly message: string;
  readonly path: string | null;
  readonly problems: readonly ParseProblem[];
  /** The form fields a refused `UpdateDeclaration` is about (F-303). */
  readonly fields?: readonly FieldProblem[];
}

export interface Applied extends ProjectChange {
  readonly ok: true;
  readonly patches: readonly TextPatch[];
  /** Applying these restores the exact previous bytes (AR-23). */
  readonly inverse: readonly TextPatch[];
}

/** A default name for a new definition and the file it would be written to (F-301). */
export interface FreshName {
  readonly revision: number;
  readonly name: string;
  readonly path: string;
}

/** The plan for adding a palette item to a workflow tab, at `revision` (F-314, UX-15). */
export interface PaletteAddPlanResult extends PaletteAddPlan {
  readonly revision: number;
}

/** The plan for inserting a registry module, at `revision` (F-504, IO-32, ADR 0088). */
export interface RegistryInsertPlanResult extends RegistryInsertPlanBody {
  readonly revision: number;
}

/** The review of a pipeline repository, at `revision` (F-414, IO-23). */
export interface PipelineReviewResult extends PipelineReview {
  readonly revision: number;
}

/** The plan for importing a pipeline repository, at `revision` (F-414, IO-23). */
export interface ImportPipelinePlanResult extends ImportPipelinePlan {
  readonly revision: number;
}

/** What the Include and Include pipeline dialogs list (F-314). */
export interface IncludeCandidatesResult {
  readonly revision: number;
  readonly candidates: readonly IncludeCandidate[];
}

/** The output port being dragged, in the workflow `path`/`workflow` (null for the entry workflow) (F-302). */
export interface ConnectionTargetsRequest {
  readonly path: string;
  readonly workflow: string | null;
  readonly from: PortRef;
}

/** What connecting `from` to each input port of the workflow would do, at `revision` (F-302, UX-25). */
export interface ConnectionTargetsResult {
  readonly revision: number;
  readonly from: PortRef;
  readonly targets: readonly ConnectionTarget[];
}

/** What dropping the output `from` on the call node `node` would add and connect, at `revision` (F-320, UX-25, UX-51). */
export interface PortDropResult extends PortDropPlan {
  readonly revision: number;
}

/** The call node to open: a node of the projection of `path`/`workflow` (F-307, UX-50). */
export interface CalleeRequest {
  readonly path: string;
  readonly workflow: string | null;
  readonly node: string;
}

/** The workflows from the project's default workflow down to, but not including, the one asked about (F-307, UX-50). */
export interface CallPathResult {
  readonly revision: number;
  /** Empty for the default workflow itself and for one it can't reach. */
  readonly trail: readonly WorkflowRef[];
}

export type { ClipboardSummary, CopyRequest } from "../clipboard/fragment";
export type { PasteAlias } from "../clipboard/paste";

/** What a copy put on the clipboard (F-310). */
export interface Copied {
  readonly revision: number;
  readonly summary: ClipboardSummary;
}

/** The aliases a paste into `target` needs, at `revision` (F-310, ADR 0039). */
export interface PastePlanned {
  readonly revision: number;
  readonly aliases: readonly PasteAlias[];
  /** F-315: variables the paste assigns under a new name because the target uses theirs. */
  readonly renames: readonly { readonly from: string; readonly to: string }[];
}

export interface PasteRequest {
  readonly target: WorkflowTarget;
  /** The aliases `planPaste` offered, confirmed by the user; a paste that needs others is refused. */
  readonly aliases: readonly PasteAlias[];
  /** Where the centre of the pasted nodes lands (canvas coordinates); null leaves them to the auto-layout. */
  readonly at: Point | null;
}

/** A paste: one change, one undo step. */
export interface Pasted extends ProjectChange {
  readonly ok: true;
  /** The ids of the new nodes, in the order the nodes were copied. */
  readonly pasted: readonly string[];
}

export type ApplyOutcome = Applied | EngineRefusal;

/** What Add docs publishing would do (F-606). */
export interface DocsPublishingPreview {
  readonly revision: number;
  /** Files it would create, sorted. */
  readonly creates: readonly string[];
  /** Whether README.md changes (appended to, or created). */
  readonly readme: boolean;
  /** Docs files that already exist and stay as they are. */
  readonly kept: readonly string[];
}

/** What Build from workflow would write, and what the map is now (F-607, FI-52). */
export interface MetroPreview {
  readonly revision: number;
  /** The text of assets/metro_map.mmd; null when the project has none. */
  readonly current: string | null;
  /** The map generated from the entry workflow now; null when the project has no entry workflow. */
  readonly generated: string | null;
  /** How many stations the generated map has. */
  readonly stations: number;
  /** `manifest.name`, the title Add metro map starts from; null when there is none (F-712, FI-50). */
  readonly title: string | null;
  /** Whose the SVG at docs/images/metro_map.svg is: there is none, nf-builder's drawing, or the user's own (F-724). */
  readonly svg: "none" | "own" | "foreign";
}

/** The rendered SVG of the metro map, written beside the project's files (F-607, FI-54). */
export interface MetroSvgWrite {
  /** The text of the `.mmd` that was rendered; refused as `stale` when the file has changed since. */
  readonly mmd: string;
  readonly svg: string;
}

/** What `setMetroSvg` wrote: the SVG file, or nothing when it was already there. */
export interface MetroSvgChange {
  readonly files: readonly FileText[];
}

/** How `apply` records a command in the undo history (F-209). */
export interface ApplyOptions {
  /** Commands applied in a row with the same group token make one undo step (F-301, F-310). */
  readonly group?: string;
  /** The step's label; the first command of a group sets it. Defaults to the command's own label. */
  readonly label?: string;
}

/** How `undo` treats the step it takes back. */
export interface UndoOptions {
  /** Leave no redo step: for a rollback of a step that should never come back (F-301). */
  readonly discard?: boolean;
}

/** A successful undo or redo: the change it made and the label of the step it moved. */
export interface Undone extends ProjectChange {
  readonly ok: true;
  readonly label: string;
}

export type HistoryOutcome = Undone | EngineRefusal;

export interface ProjectionResult {
  readonly revision: number;
  readonly projection: Projection | null;
  /** The stored positions of this projection's nodes; empty when the sidecar is unreadable (F-207). */
  readonly positions: Positions;
}

export interface DiagnosticsResult {
  readonly revision: number;
  readonly diagnostics: readonly Diagnostic[];
  /** The registry module folders, so the Suggestions tab can list their files last (F-405). */
  readonly registry: readonly RegistryFolder[];
  /** The plugin scopes the lints used (`EngineApi.setPluginScopes`); the page pulls again when it changes (F-505). */
  readonly pluginsKey: string;
  /** Where each diagnostic with an action goes, by `problemKey`: the page words the action from it (F-312, ADR 0079). */
  readonly documentation: Readonly<Record<string, DocumentationTarget>>;
}

/** The Configure form of a node's declaration, read at `revision` (F-303, UX-41). */
export interface DeclarationFormResult {
  readonly revision: number;
  /** What the form edits (F-316). */
  readonly at: FormAddress;
  readonly form: DeclarationForm;
  readonly choices: FormChoices;
  /** The declaration's text as the Code tab shows it, doc comment included, and where it sits in its file (F-304, UX-43). */
  readonly text: string;
  readonly span: { readonly start: number; readonly end: number };
  /** The inputs the user types to migrate a legacy process to typed (F-322, UX-45); null for any other declaration and when the migration isn't available. */
  readonly migration: { readonly inputs: readonly MigrationInput[] } | null;
}

/** What Migrate to typed would do, without doing it (F-322, UX-45). */
export interface MigrationPreview {
  readonly revision: number;
  /** The process as written, and as it would be written (doc comment to end). */
  readonly legacy: string;
  readonly typed: string;
  /** The files whose readers of the process's outputs would be rewritten, and how many. */
  readonly files: readonly { readonly path: string; readonly reads: number }[];
}

/** A declaration's text as the Code tab holds it (F-304, UX-43). */
export interface DeclarationCode {
  /** The declaration as it is named in the project now. */
  readonly at: FormAddress;
  readonly text: string;
}

/** A hover question about text an editor holds: the offset in `text`, which is a declaration of the file at `path` or that whole file (F-317, UX-43). */
export interface HoverRequest {
  readonly path: string;
  readonly text: string;
  readonly offset: number;
  readonly scope: "declaration" | "file";
}

/** The draft the Code tab holds, to be checked against the project without applying it (F-321, UX-43). */
export interface DraftDiagnosticsRequest {
  readonly at: FormAddress;
  readonly text: string;
}

/** What the unapplied draft would cause (F-321, ADR 0082). */
export type DraftDiagnosticsResult = { readonly revision: number } & DraftLints;

/** The Configure form of a Code tab text (F-304, UX-44). */
export interface DeclarationCodeResult {
  readonly revision: number;
  /** The name the text gives the declaration. */
  readonly name: string;
  readonly form: DeclarationForm;
  readonly choices: FormChoices;
}

export interface NodeDetailsResult {
  readonly revision: number;
  /** Null when the projection has no such node. */
  readonly details: NodeDetails | null;
}

/** The config editor's view of one config file at a revision (F-601, AR-30). */
export interface ConfigViewResult {
  readonly revision: number;
  /** Null when the file's text can't be viewed at all. */
  readonly view: ConfigView | null;
  /** The plugin scopes the view's rules used; the page pulls again when it changes (F-505). */
  readonly pluginsKey: string;
}

/** The Docs site page's preview at a revision (F-726). */
export interface DocsViewResult {
  readonly revision: number;
  readonly view: DocsView;
}

/** The schema builder's view of the root nextflow_schema.json at a revision (F-602). */
export interface SchemaViewResult {
  readonly revision: number;
  readonly view: SchemaView;
}

/** What the Samplesheets page lists at a revision (F-721). */
export interface SamplesheetsResult {
  readonly revision: number;
  readonly view: SamplesheetsView;
}

/** Which schema builder a file opens in (F-603): `params` for the root nextflow_schema.json, `rows` for a samplesheet schema. */
export interface SchemaKindResult {
  readonly revision: number;
  readonly kind: "params" | "rows" | null;
}

/** The plugins the root `nextflow.config` declares at a revision (F-505, IO-33). */
export interface PluginsResult {
  readonly revision: number;
  readonly plugins: readonly DeclaredPlugin[];
}

export interface OutlineResult {
  readonly revision: number;
  /** The declarations of a Nextflow file; empty for any other file (F-605, FI-31). */
  readonly items: readonly OutlineItem[];
}

export interface EngineApi {
  palette(version: string): Promise<PaletteView>;
  /** The pack's project templates for a version, without file text (F-203). Needs no open project. */
  templates(version: string): Promise<TemplateList>;
  open(
    request: OpenRequest,
    onProgress?: (progress: LoadProgress) => void,
  ): Promise<ProjectSummary>;
  /** Raw writes (imports, uploads, deletes) with no AR-24 guard (ADR 0004). */
  writeFiles(
    files: readonly FileText[],
  ): Promise<ProjectChange | EngineRefusal>;
  apply(
    command: EditCommand,
    revision: number,
    options?: ApplyOptions,
  ): Promise<ApplyOutcome>;
  /**
   * Applies a quick fix as one `ReplaceFileText` and one undo step labelled `options.label ?? fix.title` (F-309, ADR 0042).
   * `revision` is the revision the fix was diagnosed at: the fix is refused as stale when its own file changed after that.
   */
  applyFix(
    fix: QuickFix,
    revision: number,
    options?: ApplyOptions,
  ): Promise<ApplyOutcome>;
  /** Undoes the newest step; `revision` must be current. Advances the revision by one (F-209, AR-23). */
  undo(revision: number, options?: UndoOptions): Promise<HistoryOutcome>;
  /** Re-applies the newest undone step; `revision` must be current. */
  redo(revision: number): Promise<HistoryOutcome>;
  /** The undo history of the open project; empty with no project. */
  history(): Promise<HistoryStatus>;
  /** Raw patches built on `revision`. They clear the undo history. */
  applyPatches(
    patches: readonly TextPatch[],
    revision: number,
  ): Promise<ApplyOutcome>;
  project(
    path: string,
    workflow: string | null,
  ): Promise<ProjectionResult | EngineRefusal>;
  diagnostics(): Promise<DiagnosticsResult | EngineRefusal>;
  /** Parse failures, legacy share and diagnostic counts of the current revision (F-401, UX-61). */
  report(): Promise<ProjectReport | EngineRefusal>;
  /** The declaration details and diagnostics of one node of a workflow's projection (F-206). */
  details(
    path: string,
    workflow: string | null,
    node: string,
  ): Promise<NodeDetailsResult | EngineRefusal>;
  /** The Configure form and choices for a call node of a typed process (F-303); `invalid` with the reason for any other node, `not-found` for an unknown one. */
  declarationForm(
    path: string,
    workflow: string | null,
    node: string,
  ): Promise<DeclarationFormResult | EngineRefusal>;
  /** The typed text Migrate to typed would give the legacy process `at` names, with the user's `types` (an empty type is let through); `invalid` with the reason when it isn't available. Read-only (F-322, UX-45; amends ADR 0043's API list). */
  migrationPreview(request: {
    readonly at: FormAddress;
    readonly types: readonly { readonly name: string; readonly type: string }[];
  }): Promise<MigrationPreview | EngineRefusal>;
  /** The meta.yml form's data for `path` (F-604, FI-20; amends ADR 0043's API list); `not-found` for a file that isn't there. Read-only. */
  moduleSpecView(
    path: string,
  ): Promise<{ revision: number; view: ModuleSpecView } | EngineRefusal>;
  /** The meta.yml as Update from process would write it, with the file as it is now (FI-21); refused with the reason when it can't. Read-only. */
  moduleSpecUpdatePreview(
    path: string,
  ): Promise<ModuleSpecUpdatePreview | EngineRefusal>;
  /** The files Add docs publishing would create or edit, and the docs files it keeps (F-606, FI-43; amends ADR 0043's API list). Paths only, no file text (AR-30). Read-only. */
  docsPublishingPreview(): Promise<DocsPublishingPreview | EngineRefusal>;
  /** The metro map as it is and as it would be generated, for the Regenerate dialog and the map view (F-607, FI-52; amends ADR 0043's API list). Read-only. */
  metroPreview(): Promise<MetroPreview | EngineRefusal>;
  /** What the metro map at `path` and the entry workflow disagree about (F-727, FI-52; amends ADR 0043's API list); null when there is no such file or no entry workflow. Read-only. */
  metroDifferences(
    path: string,
  ): Promise<
    (MetroDifferences & { readonly revision: number }) | null | EngineRefusal
  >;
  /**
   * Writes the SVG the app rendered from `mmd` to docs/images/metro_map.svg with a marker naming the `.mmd`'s hash
   * (F-607, FI-54; amends ADR 0043's API list). Like `setLayout` it keeps the revision and the history; the workspace
   * autosaves the file. Refused as `stale` when `mmd` is no longer the file's text.
   */
  setMetroSvg(write: MetroSvgWrite): Promise<MetroSvgChange | EngineRefusal>;
  /** The Configure form, choices and text of what `at` names; `not-found` or `invalid` with the reason when it has none (F-316). */
  formAt(at: FormAddress): Promise<DeclarationFormResult | EngineRefusal>;
  /** The form of the text a Code tab holds; `does-not-parse` with problems on the text's own lines when it isn't one typed process of the declaration's kind (F-304, UX-44). Read-only. */
  parseDeclaration(
    request: DeclarationCode,
  ): Promise<DeclarationCodeResult | EngineRefusal>;
  /** The text printed as `nextflow lint -format` lays it out, without a final newline (F-304, UX-43); refused as `parseDeclaration` is. Read-only. */
  formatDeclaration(
    request: DeclarationCode,
  ): Promise<
    { readonly revision: number; readonly text: string } | EngineRefusal
  >;
  /** The Code tab's text for a form: `UpdateDeclaration` applied to the declaration alone (to `base` text, or to the project's own when null) and its text read back; nothing changes (F-304, UX-44). */
  declarationText(request: {
    readonly at: FormAddress;
    readonly base: string | null;
    readonly form: DeclarationForm;
  }): Promise<
    { readonly revision: number; readonly text: string } | EngineRefusal
  >;
  /** The problems the Code tab's draft would cause, found in a what-if copy of the project: those inside the draft and those it adds to the calls of the declaration; refused as `parseDeclaration` is, and `refused` holds what Apply would refuse. Read-only (F-321, UX-43; ADR 0082 amends ADR 0043's API list). */
  draftDiagnostics(
    request: DraftDiagnosticsRequest,
  ): Promise<DraftDiagnosticsResult | EngineRefusal>;
  /** The catalogue help for the word at `offset` in an editor's text, or null when there is none or no project is open (F-317, UX-43; amends ADR 0043's API list). Read-only. */
  hover(request: HoverRequest): Promise<HoverResult | null>;
  /** The config editor's view of a config file: cards, rows, selector counts and the diagnostics in them (F-601). `not-found` for a path that isn't a config file. */
  configView(path: string): Promise<ConfigViewResult | EngineRefusal>;
  /** The Docs site page's preview: the descriptions nf-docs reads, and which of them the site shows (F-726, ADR 0140; amends ADR 0043's API list). */
  docsView(): Promise<DocsViewResult | EngineRefusal>;
  /** The schema builder's view of `nextflow_schema.json`: form, offers and diagnostics (F-602). `not-found` for any other path. */
  schemaView(path: string): Promise<SchemaViewResult | EngineRefusal>;
  /** The samplesheet schemas, linked and not, with the params and files a link can use (F-721, FI-13; amends ADR 0043's API list). */
  samplesheets(): Promise<SamplesheetsResult | EngineRefusal>;
  /** Whether `path` opens in the schema builder, and in which mode: `rows` for a samplesheet schema, linked to a param or not (F-603, F-721). */
  schemaKind(path: string): Promise<SchemaKindResult | EngineRefusal>;
  /** The config catalogue as a clone-safe tree, for descriptions and Add scope (F-601). Needs no open project; rejects for an unknown version. */
  configSchema(version: string): Promise<ConfigSchema>;
  /** The plugins declared in the root `nextflow.config`, in source order (F-505, IO-33; amends ADR 0043's API list). */
  plugins(): Promise<PluginsResult | EngineRefusal>;
  /** Gives the worker the config scopes of the declared plugins' specs, which the page read; replaces the last set. Cleared when a project opens or closes (F-505, FI-01). */
  setPluginScopes(
    scopes: readonly PluginScopes[],
  ): Promise<{ readonly pluginsKey: string }>;
  /** The declarations of one file, for the details pane of a file tab (F-605, FI-31, amends ADR 0043's API list). */
  outline(path: string): Promise<OutlineResult | EngineRefusal>;
  /**
   * The only writer of `.nf-builder/layout.json` (F-207). Merges or replaces one workflow's positions and returns the
   * sidecar's new text in `files` (empty when nothing changed or the file is newer than this build). It doesn't advance
   * the revision.
   */
  setLayout(write: LayoutWrite): Promise<LayoutChange | EngineRefusal>;
  /** Every file with its parse status, and the registry module folders, for the Files view (UX-16, F-210). */
  listFiles(): Promise<ProjectFiles | EngineRefusal>;
  /**
   * For a dragged output port, the status of every input port of the workflow: `ok`, `mismatch` (allowed, an error once
   * connected, LA-29) or `refused` (UX-25, F-302; amends ADR 0043's API list).
   */
  connectionTargets(
    request: ConnectionTargetsRequest,
  ): Promise<ConnectionTargetsResult | EngineRefusal>;
  /**
   * For an output port held over a call node, the commands that add a matching input or take there and connect it, or
   * a refusal saying why the node offers nothing (UX-25, UX-51, F-320; amends ADR 0043's API list).
   */
  portDropPlan(
    request: PortDropRequest,
  ): Promise<PortDropResult | EngineRefusal>;
  /** A name for a new process or workflow added from the palette, free in `caller`'s scope and directory (F-301). */
  freshName(request: FreshNameRequest): Promise<FreshName | EngineRefusal>;
  /**
   * The commands, placement and message of adding a palette item to a workflow tab (F-314, UX-15, ADR 0060; amends ADR
   * 0043's API list). It changes nothing; the page applies the commands as one group.
   */
  paletteAddPlan(
    request: PaletteAddRequest,
  ): Promise<PaletteAddPlanResult | EngineRefusal>;
  /**
   * Every registry folder with the checksum its `.module-info` recorded and the one its files add up to now, at the
   * current revision (F-506, UX-32, ADR 0091; amends ADR 0043's API list). Empty with no project.
   */
  registryModules(): Promise<readonly RegistryModuleInfo[]>;
  /**
   * Plans inserting a registry module into a workflow tab (F-504, IO-32, F-111, ADR 0088; amends ADR 0043's API list): the
   * folder the include rules look in, whether it is already there, the name the call gets, and the commands, whose first
   * needs the bundle when `needsBundle`. It changes nothing.
   */
  registryInsertPlan(
    request: RegistryInsertRequest,
  ): Promise<RegistryInsertPlanResult | EngineRefusal>;
  /** Which script of a pipeline repository is the entry, or the refusal saying why it can't be included (F-414, IO-23, ADR 0128). */
  pipelineEntry(
    request: PipelineEntryRequest,
  ): Promise<PipelineEntryResult | EngineRefusal>;
  /** The params, config files and params the configs read of a pipeline repository, for the import wizard (F-414). */
  pipelineReview(
    request: PipelineReviewRequest,
  ): Promise<PipelineReviewResult | EngineRefusal>;
  /** The commands that import a pipeline repository with the user's choices; it changes nothing (F-414, ADR 0128). */
  importPipelinePlan(
    request: ImportPipelineRequest,
  ): Promise<ImportPipelinePlanResult | EngineRefusal>;
  /** What the Include or Include pipeline dialog lists for `caller`, or a refusal saying why there is nothing (F-314). */
  includeCandidates(
    request: IncludeCandidatesRequest,
  ): Promise<IncludeCandidatesResult | EngineRefusal>;
  /** The definition a call node opens (aliases resolved), or a `not-found` refusal saying why it has no canvas (F-307, UX-50; amends ADR 0043's API list). */
  calleeWorkflow(request: CalleeRequest): Promise<WorkflowRef | EngineRefusal>;
  /** The shortest call path from the project's default workflow to `ref`, for the breadcrumb (F-307, UX-50). */
  callPath(ref: {
    readonly path: string;
    readonly workflow: string | null;
  }): Promise<CallPathResult | EngineRefusal>;
  /**
   * Puts the call nodes (processes and workflows) of a workflow, with their definitions and the connections between
   * them, on the engine's clipboard, replacing it (F-310, UX-26; amends ADR 0043's API list). The clipboard lives in the
   * worker, so it survives `close` and the next `open`; it holds file text the page never sees (AR-30).
   */
  copy(request: CopyRequest): Promise<Copied | EngineRefusal>;
  /** What the clipboard holds, or null; needs no open project. */
  clipboard(): Promise<ClipboardSummary | null>;
  /** The names a paste into `target` would give the callees that are already called or taken there (F-310, F-111). */
  planPaste(request: {
    target: WorkflowTarget;
  }): Promise<PastePlanned | EngineRefusal>;
  /**
   * Pastes the clipboard into `target` as one undo step labelled "Paste N nodes": files, includes, calls and
   * connections, then the positions. A refused part rolls the whole paste back (F-310, ADR 0060).
   */
  paste(
    request: PasteRequest,
    revision: number,
  ): Promise<Pasted | EngineRefusal>;
  /** The current text of a file, or null with no project or no such file. */
  readFile(path: string): Promise<string | null>;
  /** The bytes of a binary file as stored, or null with no project or no such binary file; text files are read with `readFile` (F-407, export). */
  readBytes(path: string): Promise<Uint8Array | null>;
  /** Drops the open project; later calls answer `no-project` until the next `open`. The revision counter keeps counting. */
  close(): Promise<void>;
}
