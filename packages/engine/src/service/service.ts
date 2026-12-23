// The engine service (F-113): one open project, a revision counter, a projector snapshot per revision and a serial
// call queue. Pure and DOM-free, so it runs in a worker or in Node; every result is plain data.

import type {
  Catalogue,
  CommandResult,
  ConfigRules,
  ConfigSourceFile,
  EditCommand,
  FileText,
  FormAddress,
  LegacyProcess,
  PackLints,
  ParseProblem,
  Projection,
  QuickFix,
  TextPatch,
  WorkflowRef,
  WorkflowTarget,
} from "@nf-builder/lang-core";
import { README_PATH } from "@nf-builder/lang-core";
import {
  buildFragment,
  type NodeFragment,
  summarise,
} from "../clipboard/fragment";
import {
  checkVersion,
  type PastePlan,
  pastedIds,
  planPaste,
  setupCommands,
} from "../clipboard/paste";
import { configSchema } from "../config/schema";
import type { ConfigSchema, ProcessUses } from "../config/types";
import { processUses } from "../config/uses";
import { configView } from "../config/view";
import { nodeDetails } from "../details/details";
import { fileOutline } from "../details/outline";
import { createDiagnoser, type Diagnoser } from "../diagnostics/diagnose";
import { draftLints } from "../diagnostics/draft";
import { loadLints } from "../diagnostics/lints";
import { SCHEMA_PATH } from "../diagnostics/schema";
import { applyTextEdits } from "../diagnostics/text-edits";
import { docsView } from "../docs-view/view";
import {
  applyCommand,
  commit,
  createEditState,
  type EditState,
  patchResult,
  patchSequence,
} from "../edit/apply";
import { docsPublishingPlan } from "../edit/commands/add-docs-publishing";
import { planMigration } from "../edit/commands/migrate-process";
import { connectionTargets } from "../edit/connection-targets";
import { freshDefinitionName } from "../edit/fresh-name";
import { definitionPath } from "../edit/names";
import { diffText, PatchError } from "../edit/patches";
import { portDropPlan } from "../edit/port-drop";
import { EditRefusal } from "../edit/refusal";
import { planRegistryInsert } from "../edit/registry-insert-plan";
import { registryFoldersOf } from "../files/registry";
import type { RegistryFolder } from "../files/types";
import {
  formatCodeText,
  parseCodeText,
  renderCodeText,
} from "../form/code-text";
import {
  DECLARATION_PATH,
  declarationSource,
  type ExpectedDeclaration,
  flagPrefix,
  parseDeclarationText,
  withPrefix,
} from "../form/declaration-text";
import { collectLabels } from "../form/labels";
import { migrationBlock, migrationInputs } from "../form/migrate";
import { popupTarget } from "../form/popup-target";
import { formAt } from "../form/read-form";
import { formChoices } from "../form/read-process";
import { EMPTY_HISTORY, History, type HistoryLimits } from "../history/history";
import { commandLabel } from "../history/labels";
import { hoverAt, lexicalHover } from "../hover/hover";
import {
  type CarryHints,
  carryHints,
  carryLayout,
  EMPTY_LAYOUT,
  formatLayout,
  LAYOUT_PATH,
  type LayoutChange,
  type LayoutDocument,
  type LayoutStatus,
  type LayoutWrite,
  type Point,
  parseLayout,
  RemovedPositions,
  trackedWorkflows,
  workflowKey,
  workflowPairs,
  workflowPositions,
  writePositions,
} from "../layout";
import { inRange } from "../layout/sidecar";
import { isHandEdited, readMetroHeader } from "../metro/format";
import { metroMap, metroMapText } from "../metro/generate";
import { METRO_MMD_PATH, METRO_SVG_PATH } from "../metro/paths";
import {
  overDrawnSvg,
  svgKind,
  svgSourceHash,
  withSourceMarker,
} from "../metro/svg";
import { manifestName } from "../metro/title";
import type { ConfigIncludeModel } from "../model/file-model";
import type { ModelEvent, ProjectModel } from "../model/project";
import type {
  ModuleSpecUpdatePreview,
  ModuleSpecView,
} from "../module-spec/types";
import { moduleSpecUpdatePreview, moduleSpecView } from "../module-spec/view";
import { calleeWorkflow, callPath, defaultWorkflowRef } from "../navigation";
import { installedPacks } from "../packs";
import { loadPalette } from "../palette";
import { includeCandidates, paletteAddPlan } from "../palette-add";
import {
  importPipelinePlan,
  type PipelineEntryResult,
  pipelineEntry,
  pipelineReview,
} from "../pipeline-import";
import {
  mergePluginScopes,
  type PluginScopes,
  pluginDocs,
  pluginsKey,
} from "../plugins/config-scopes";
import { declaredPlugins } from "../plugins/declared";
import { documentationTargets } from "../problems/doc-target";
import { createProjector, type Projector } from "../projection/project";
import {
  type RegistryModuleInfo,
  registryModuleInfo,
} from "../registry/status";
import { type ProjectReport, projectReport } from "../report/report";
import { readSchema } from "../schema/document";
import { samplesheetsView } from "../schema/samplesheets-view";
import { samplesheetView, schemaKindOf, schemaView } from "../schema/view";
import { createSourceFile } from "../source/source-file";
import { docsPublishingFor, templateList } from "../templates";
import type {
  ApplyOptions,
  ApplyOutcome,
  CallPathResult,
  ConfigViewResult,
  ConnectionTargetsResult,
  Copied,
  DeclarationCodeResult,
  DeclarationFormResult,
  DiagnosticsResult,
  DocsPublishingPreview,
  DocsViewResult,
  DraftDiagnosticsResult,
  EngineApi,
  EngineRefusal,
  EngineRefusalCode,
  FileSummary,
  HistoryOutcome,
  ImportPipelinePlanResult,
  IncludeCandidatesResult,
  LoadProgress,
  MetroPreview,
  MetroSvgChange,
  MigrationPreview,
  NodeDetailsResult,
  OutlineResult,
  PaletteAddPlanResult,
  Pasted,
  PastePlanned,
  PasteRequest,
  PipelineReviewResult,
  PluginsResult,
  PortDropResult,
  ProjectChange,
  ProjectionResult,
  ProjectSummary,
  RegistryInsertPlanResult,
  SamplesheetsResult,
  SchemaKindResult,
  SchemaViewResult,
} from "./types";

export interface EngineServiceOptions {
  /** Called for every parse and model computation, including those of later edits (tests count work with it). */
  readonly trace?: (event: ModelEvent) => void;
  /** Bounds of the undo history; tests inject small ones (F-209). */
  readonly historyLimits?: HistoryLimits;
}

interface Open {
  /** Which open this is: the clipboard remembers it to tell the project it came from (F-310). */
  readonly id: number;
  readonly version: string;
  /** Replaced (sharing the model) when the pack's docs-publishing data is loaded for `addDocsPublishing` (F-606). */
  state: EditState;
  readonly lints: PackLints;
  /** The pack's catalogue with the declared plugins' config scopes merged in (F-505); the pack's own until some are set. */
  catalogue: Catalogue;
  configRules: ConfigRules;
  /** The pack's, for rebuilding the two above when the plugin scopes change. */
  readonly base: {
    readonly catalogue: Catalogue;
    readonly configRules: ConfigRules;
  };
  readonly history: History;
  /** The revision this project was opened at, or last partly changed at; no fix diagnosed earlier applies (F-309). */
  openedAt: number;
  /** The revision at which each file last changed (F-309). */
  readonly changedAt: Map<string, number>;
  projector?: Projector;
  diagnoser?: Diagnoser;
  /** The processes the entry workflow reaches, for selector counts; dropped whenever the revision moves (F-601). */
  uses?: ProcessUses;
  /** The registry modules' checksums at the current revision (F-506); dropped whenever the revision moves. */
  registryInfo?: readonly RegistryModuleInfo[];
  /** Projections built at the current revision, by `path#workflow`; dropped whenever the revision moves (F-207). */
  memo: Map<string, Projection | null>;
  /** The sidecar's entries; empty when it is absent, invalid or newer. */
  layout: LayoutDocument;
  layoutStatus: LayoutStatus;
  /** Positions of nodes a change removed, for undo (session only). */
  removed: RemovedPositions;
}

/** Each file's language, parse status and whole-file problem count, sorted by path. */
function fileSummaries(model: ProjectModel): FileSummary[] {
  return model.allPaths().flatMap((path) => {
    const bytes = model.bytes(path);
    if (bytes)
      return [
        {
          path,
          language: "text" as const,
          status: "plain" as const,
          problems: 0,
          binary: true as const,
          size: bytes.byteLength,
        },
      ];
    const source = model.file(path)?.source;
    return source
      ? [
          {
            path,
            language: source.language,
            status: source.status,
            problems: source.problems.length,
          },
        ]
      : [];
  });
}

const ABSENT: LayoutStatus = { state: "absent", message: null };
const OK: LayoutStatus = { state: "ok", message: null };

const SIDECAR_REFUSAL =
  "nf-builder keeps .nf-builder/layout.json up to date itself. Move nodes on the canvas instead.";

function readLayout(text: string | null | undefined): {
  layout: LayoutDocument;
  layoutStatus: LayoutStatus;
} {
  if (text === null || text === undefined)
    return { layout: EMPTY_LAYOUT, layoutStatus: ABSENT };
  const parsed = parseLayout(text);
  if (!parsed.ok)
    return {
      layout: EMPTY_LAYOUT,
      layoutStatus: { state: parsed.state, message: parsed.message },
    };
  const { dropped } = parsed;
  return {
    layout: parsed.document,
    layoutStatus:
      dropped === 0
        ? OK
        : {
            state: "ok",
            message:
              dropped === 1
                ? "1 layout entry couldn't be read and was dropped."
                : `${dropped} layout entries couldn't be read and were dropped.`,
          },
  };
}

/** The state of the tracked workflows before a change, taken before `commit` because the projector reads the live model. */
interface BeforeCarry {
  readonly workflows: readonly WorkflowRef[];
  readonly projections: ReadonlyMap<string, Projection>;
  readonly changed: ReadonlySet<string>;
}

export function createEngineService(
  options: EngineServiceOptions = {},
): EngineApi {
  let current: Open | null = null;
  let revision = 0;
  let tail: Promise<unknown> = Promise.resolve();
  /** What the last copy took, and the project it came from: it outlives `close` (F-310, AR-30). */
  let clipboard: { fragment: NodeFragment; origin: number } | null = null;
  let opens = 0;
  let pastes = 0;

  /** Runs `fn` after every earlier call has settled. */
  const serial = <T>(fn: () => Promise<T> | T): Promise<T> => {
    const result = tail.then(fn);
    tail = result.catch(() => undefined);
    return result;
  };

  const refusal = (
    code: EngineRefusalCode,
    message: string,
  ): EngineRefusal => ({
    ok: false,
    revision: current ? revision : null,
    code,
    message,
    path: null,
    problems: [],
  });

  const projectorOf = (open: Open): Projector => {
    if (!open.projector) {
      const pack = installedPacks.find((p) => p.version === open.version);
      open.projector = createProjector(open.state.model, open.state.catalogue, {
        legacyOperators: pack?.legacyOperators,
      });
    }
    return open.projector;
  };

  /** What a form row can pick: the pack's directives and types, and the records and enums in scope of the process's file. */
  const choicesOf = (
    open: Open,
    model: NonNullable<ReturnType<ProjectModel["file"]>>,
  ) => {
    const local = [...model.scope].flatMap(([name, binding]) => {
      const d =
        binding.kind === "declaration"
          ? binding.declaration
          : binding.entry.declaration;
      return d?.kind === "Record" || d?.kind === "Enum" ? [name] : [];
    });
    open.uses ??= processUses(open.state.model);
    return formChoices(
      open.state.catalogue,
      open.configRules,
      local,
      installedPacks.find((p) => p.version === open.version)?.standardTypes,
      collectLabels(
        open.uses,
        open.state.model.paths().flatMap((path) => {
          const source = open.state.model.file(path)?.source;
          return source?.language === "config" ? [source.ast] : [];
        }),
      ),
    );
  };

  /** The file a form address is in. */
  const pathOf = (at: FormAddress): string =>
    at.kind === "statement" ? at.target.path : at.path;

  /** The form `at` names, read at the current revision, with its choices and text (F-303, F-316). */
  const formResult = (
    open: Open,
    at: FormAddress,
  ): DeclarationFormResult | EngineRefusal => {
    const read = formAt(open.state, at);
    if (read instanceof EditRefusal) return refusal(read.code, read.message);
    const model = open.state.model.file(pathOf(at));
    if (!model) return refusal("not-found", "That file isn't in the project.");
    // a legacy form is read from a legacy process
    const legacy =
      read.form.kind === "legacyProcess"
        ? (read.declaration as LegacyProcess)
        : null;
    return {
      revision,
      at,
      form: read.form,
      choices: choicesOf(open, model),
      text: read.source.text,
      span: { start: read.source.start, end: read.source.end },
      migration:
        legacy !== null &&
        read.form.kind === "legacyProcess" &&
        migrationBlock(
          open.state.model,
          pathOf(at),
          legacy,
          open.state.catalogue,
        ) === null
          ? { inputs: migrationInputs(read.form) }
          : null,
    };
  };

  /** What a Code tab text is for, with the flags it parses under; a refusal when there is none. */
  const codeTarget = (open: Open, request: { readonly at: FormAddress }) => {
    const found = formAt(open.state, request.at);
    if (found instanceof EditRefusal) return refusal(found.code, found.message);
    const model = open.state.model.file(pathOf(request.at));
    if (!model)
      return refusal("not-found", "That declaration isn't in the project.");
    return {
      model,
      found,
      prefix: flagPrefix(found.file, found.declaration),
    };
  };

  const unparsed = (
    message: string,
    problems: readonly ParseProblem[],
  ): EngineRefusal => ({
    ...refusal("does-not-parse", message),
    problems,
  });

  const registryOf = (open: Open): readonly RegistryFolder[] =>
    registryFoldersOf(open.state.model);

  const diagnoserOf = (open: Open): Diagnoser => {
    if (!open.diagnoser)
      open.diagnoser = createDiagnoser({
        model: open.state.model,
        projector: projectorOf(open),
        catalogue: open.catalogue,
        lints: open.lints,
        registry: registryOf(open),
      });
    return open.diagnoser;
  };

  const projectionOf = (
    open: Open,
    path: string,
    workflow: string | null,
  ): Projection | null => {
    const key = workflowKey({ path, name: workflow });
    const known = open.memo.get(key);
    if (known !== undefined) return known;
    const built = projectorOf(open).project(path, workflow);
    open.memo.set(key, built);
    return built;
  };

  /** Projects the workflows with stored entries in the files about to change. Never throws: a failure means no carry. */
  const prepareCarry = (
    open: Open,
    paths: readonly string[],
  ): BeforeCarry | null => {
    if (open.layoutStatus.state === "newer" || paths.includes(LAYOUT_PATH))
      return null;
    try {
      const changedPaths = new Set(paths);
      const tracked = trackedWorkflows(open.layout).filter((t) =>
        changedPaths.has(t.path),
      );
      if (tracked.length === 0) return null;
      const workflows = projectorOf(open).workflows();
      const projections = new Map<string, Projection>();
      for (const t of tracked) {
        const ref = workflows.find(
          (w) => w.path === t.path && w.name === t.workflow && w.modelled,
        );
        const projection = ref && projectionOf(open, t.path, t.workflow);
        if (projection)
          projections.set(
            workflowKey({ path: t.path, name: t.workflow }),
            projection,
          );
      }
      return { workflows, projections, changed: changedPaths };
    } catch {
      return null;
    }
  };

  /** Carries the stored keys across a committed change; returns the sidecar's new text when it changed. */
  const finishCarry = (
    open: Open,
    before: BeforeCarry | null,
    hints: CarryHints,
  ): FileText[] => {
    if (!before) return [];
    try {
      const pairs = workflowPairs(
        before,
        projectorOf(open).workflows(),
        (w) => projectionOf(open, w.path, w.name),
        before.changed,
        hints.renames ?? [],
        hints.moves ?? [],
      );
      const next = carryLayout(open.layout, pairs, hints, open.removed);
      const text = formatLayout(next);
      if (text === formatLayout(open.layout)) return [];
      open.state.model.setFile(LAYOUT_PATH, text);
      open.layout = next;
      return [{ path: LAYOUT_PATH, text }];
    } catch {
      // the worst case is that nodes are placed again
      return [];
    }
  };

  /** The model changed: the revision moves on and everything built from the old model is dropped. */
  const invalidate = (open: Open): void => {
    revision += 1;
    open.projector = undefined;
    open.diagnoser = undefined;
    open.uses = undefined;
    open.registryInfo = undefined;
    open.memo = new Map();
  };

  /** Reports a change already written; callers update the history first, so the change carries its new status. */
  const changed = (
    open: Open,
    files: readonly FileText[],
    remodelled: readonly string[],
    before: BeforeCarry | null,
    hints: CarryHints,
  ): ProjectChange => {
    invalidate(open);
    for (const file of files) open.changedAt.set(file.path, revision);
    const sidecar = finishCarry(open, before, hints);
    return {
      revision,
      files: sidecar.length > 0 ? [...files, ...sidecar] : files,
      remodelled:
        sidecar.length > 0 ? [...remodelled, LAYOUT_PATH].sort() : remodelled,
      workflows: projectorOf(open).workflows(),
      history: open.history.status(),
      ...(hints.moves?.length ? { moves: hints.moves } : {}),
    };
  };

  /** Loads the pack's docs-publishing data into the open project's state, once (F-606). */
  const loadDocsPublishing = (): Promise<void> =>
    serial(async () => {
      const open = current;
      if (!open || open.state.docsPublishing !== undefined) return;
      const docs = await docsPublishingFor(open.version);
      open.state = { ...open.state, docsPublishing: docs };
    });

  /**
   * Runs a call that needs the open project; any exception becomes an `internal` refusal. A call marks the point where
   * it starts changing the model; after that point a throw may leave the model partly changed, so the snapshot is
   * dropped and the revision moves on (a caller's older revision is then stale).
   */
  const guarded = <T>(
    fn: (open: Open, startedChanging: () => void) => T,
  ): Promise<T | EngineRefusal> =>
    serial(() => {
      if (!current) return refusal("no-project", "No project is open.");
      const open = current;
      let changing = false;
      try {
        return fn(open, () => {
          changing = true;
        });
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        if (!changing)
          return refusal(
            "internal",
            `The engine failed unexpectedly (${reason}). Nothing was changed.`,
          );
        invalidate(open);
        open.openedAt = revision;
        open.history.clear();
        return refusal(
          "internal",
          `The engine failed unexpectedly while changing the project (${reason}). The project may be partly changed; use the new revision and check its files.`,
        );
      }
    });

  const stale = (given: number): EngineRefusal | null =>
    given === revision
      ? null
      : refusal(
          "stale",
          `The project changed (revision ${revision}, not ${given}). Nothing was changed.`,
        );

  const sidecarRefusal = (): EngineRefusal => ({
    ...refusal("invalid", SIDECAR_REFUSAL),
    path: LAYOUT_PATH,
  });

  /**
   * Keeps assets/metro_map.mmd in step with the entry workflow after a change that didn't touch it (F-607, FI-52): when
   * the file carries the marker and wasn't edited by hand, a changed map is written as one more patch of the same step.
   * Never throws; the model already holds the change.
   */
  const metroFollowUp = (
    open: Open,
    paths: readonly string[],
  ): {
    readonly patches: readonly TextPatch[];
    readonly inverse: readonly TextPatch[];
    readonly files: readonly FileText[];
    readonly remodelled: readonly string[];
  } | null => {
    if (paths.includes(METRO_MMD_PATH)) return null;
    // the map reads the entry workflow and manifest.name only
    if (!paths.some((p) => p.endsWith(".nf") || p === "nextflow.config"))
      return null;
    const model = open.state.model;
    const text = model.file(METRO_MMD_PATH)?.source.text;
    if (text === undefined || readMetroHeader(text) === null) return null;
    if (isHandEdited(text)) return null;
    try {
      // the model changed: the projector and what hangs off it are rebuilt
      open.projector = undefined;
      open.memo = new Map();
      const next = metroMapText(open.state, projectorOf(open));
      const edit = next === null ? null : diffText(text, next);
      if (edit === null) return null;
      const result = patchResult(model, [
        { kind: "edit", path: METRO_MMD_PATH, edits: [edit] },
      ]);
      return {
        patches: result.patches,
        inverse: result.inverse,
        files: result.files,
        remodelled: commit(open.state, result),
      };
    } catch {
      return null;
    }
  };

  /** Writes an accepted result into the model, then the metro map's follow-up; returns what the history records. */
  const commitResult = (
    open: Open,
    result: Extract<CommandResult, { ok: true }>,
  ) => {
    const remodelled = commit(open.state, result);
    const follow = metroFollowUp(
      open,
      result.files.map((f) => f.path),
    );
    return {
      files: follow ? [...result.files, ...follow.files] : result.files,
      remodelled: follow
        ? [...new Set([...remodelled, ...follow.remodelled])].sort()
        : remodelled,
      patches: follow ? [...result.patches, ...follow.patches] : result.patches,
      inverse: follow ? [...result.inverse, ...follow.inverse] : result.inverse,
    };
  };

  const accept = (
    open: Open,
    committed: ReturnType<typeof commitResult>,
    before: BeforeCarry | null,
    hints: CarryHints,
  ): ApplyOutcome => ({
    ok: true,
    ...changed(open, committed.files, committed.remodelled, before, hints),
    patches: committed.patches,
    inverse: committed.inverse,
  });

  /** A fix is stale when its file changed after it was diagnosed, or the project was reopened or changed since (F-309). */
  const staleFix = (
    open: Open,
    fix: QuickFix,
    given: number,
  ): EngineRefusal | null => {
    if (given < open.openedAt || given > revision) return stale(given);
    const changedAt = open.changedAt.get(fix.path);
    if (changedAt === undefined || changedAt <= given) return null;
    return refusal(
      "stale",
      `${fix.path} changed after its problems were checked (revision ${given}). Nothing was changed.`,
    );
  };

  /** The undo step's label; only the project knows that a deleted path was a folder (F-313), or a group's title (F-726). */
  const labelOf = (
    open: Open,
    command: EditCommand,
    patches: readonly TextPatch[],
  ) => {
    if (
      command.kind === "deleteFile" &&
      patches.some((p) => p.path !== command.path)
    )
      return `Delete ${command.path}/`;
    if (command.kind === "editDocs" && command.target.kind === "group") {
      const { key } = command.target;
      const group = docsView(open.state).groups.find((g) => g.key === key);
      if (group) return `Describe ${group.heading}`;
    }
    return commandLabel(command);
  };

  /** The accept and record path that `apply` and `applyFix` share; the caller has checked the revision. */
  const run = (
    open: Open,
    command: EditCommand,
    startedChanging: () => void,
    options: ApplyOptions | undefined,
  ): ApplyOutcome => {
    const result = applyCommand(open.state, command);
    if (!result.ok) return { ...result, revision };
    if (result.files.some((f) => f.path === LAYOUT_PATH))
      return sidecarRefusal();
    const before = prepareCarry(
      open,
      result.files.map((f) => f.path),
    );
    startedChanging();
    const hints = carryHints(command, open.state);
    const committed = commitResult(open, result);
    open.history.record(
      {
        patches: committed.patches,
        inverse: committed.inverse,
        renames: hints.renames ?? [],
        moves: hints.moves ?? [],
        deleted: hints.deleted ?? [],
      },
      options?.label ?? labelOf(open, command, result.patches),
      options?.group ?? null,
    );
    return accept(open, committed, before, hints);
  };

  /** Undo and redo share everything but the stack they take from. */
  const move = (
    open: Open,
    given: number,
    startedChanging: () => void,
    direction: "undo" | "redo",
    discard = false,
  ): HistoryOutcome => {
    const old = stale(given);
    if (old) return old;
    const lists =
      direction === "undo"
        ? open.history.undoLists()
        : open.history.redoLists();
    if (!lists)
      return refusal("no-history", `There is nothing to ${direction}.`);
    let files: readonly FileText[];
    try {
      files = patchSequence(
        open.state.model,
        overDrawnSvg(lists, open.state.model.file(METRO_SVG_PATH)?.source.text),
      );
    } catch (error) {
      if (!(error instanceof PatchError)) throw error;
      open.history.clear();
      return refusal(
        "internal",
        `${direction === "undo" ? "Undo" : "Redo"} failed (${error.message}). Nothing was changed, and the undo history was cleared.`,
      );
    }
    const hints =
      direction === "undo"
        ? open.history.undoHints()
        : open.history.redoHints();
    const before = prepareCarry(
      open,
      files.map((f) => f.path),
    );
    startedChanging();
    const label =
      direction === "undo"
        ? open.history.undone(discard)
        : open.history.redone();
    return {
      ok: true,
      label,
      ...changed(open, files, commit(open.state, { files }), before, hints),
    };
  };

  /**
   * Merges `write` into the sidecar and the model; returns the sidecar's new text when it changed. Nothing is written
   * when the file is newer than this build or would stay as it is.
   */
  const writeSidecar = (
    open: Open,
    write: Omit<LayoutWrite, "revision">,
    startedChanging: () => void,
  ): FileText[] => {
    if (open.layoutStatus.state === "newer") return [];
    const next = writePositions(open.layout, write);
    const text = formatLayout(next);
    const present = open.state.model.file(LAYOUT_PATH)?.source.text;
    if (present === text) {
      open.layout = next;
      return [];
    }
    if (present === undefined && Object.keys(next.nodes).length === 0)
      return [];
    startedChanging();
    open.state.model.setFile(LAYOUT_PATH, text);
    open.layout = next;
    open.layoutStatus = OK;
    return [{ path: LAYOUT_PATH, text }];
  };

  /** Runs `fn`, turning an `EditRefusal` into a refusal; anything else is rethrown for `guarded`. */
  const refusing = <T>(fn: () => T): T | EngineRefusal => {
    try {
      return fn();
    } catch (error) {
      if (error instanceof EditRefusal)
        return refusal(error.code, error.message);
      throw error;
    }
  };

  /** Refuses with the message of an `EditRefusal`; anything else is rethrown for `guarded`. */
  const refused = (error: unknown): EngineRefusal => {
    if (error instanceof EditRefusal)
      return { ...refusal(error.code, error.message), path: error.path };
    throw error;
  };

  /** The nodes of the clipboard and how they are named in `target`; refuses what can't be pasted there. */
  const planFor = (
    open: Open,
    target: WorkflowTarget,
  ): { fragment: NodeFragment; plan: PastePlan } | EngineRefusal => {
    if (!clipboard) return refusal("invalid", "Nothing has been copied.");
    try {
      checkVersion(clipboard.fragment, open.version);
      return {
        fragment: clipboard.fragment,
        plan: planPaste(
          open.state,
          clipboard.fragment,
          target,
          clipboard.origin === open.id,
        ),
      };
    } catch (error) {
      return refused(error);
    }
  };

  /** Runs a paste's commands as one group; a refused part takes the recorded ones back and says so. */
  const pasteGroup = (
    open: Open,
    request: PasteRequest,
    fragment: NodeFragment,
    plan: PastePlan,
    startedChanging: () => void,
  ): Pasted | EngineRefusal => {
    const { target } = request;
    const withStatements = fragment.statements.length > 0;
    const count = summarise(fragment).nodes;
    pastes += 1;
    const options = {
      group: `paste-${pastes}`,
      label: `Paste ${count} node${count === 1 ? "" : "s"}`,
    };
    const files = new Map<string, FileText>();
    const remodelled = new Set<string>();
    let recorded = 0;
    const step = (command: EditCommand): EngineRefusal | null => {
      const result = run(open, command, startedChanging, options);
      if (!result.ok) return result;
      recorded += 1;
      for (const f of result.files) files.set(f.path, f);
      for (const p of result.remodelled) remodelled.add(p);
      return null;
    };
    const rollback = (why: EngineRefusal): EngineRefusal => {
      if (recorded > 0) {
        const undone = move(open, revision, startedChanging, "undo", true);
        if (!undone.ok)
          return refusal(
            "internal",
            `Couldn't paste: ${why.message} The partial paste couldn't be taken back (${undone.message}); check the project's files.`,
          );
      }
      return refusal(
        why.code,
        `Couldn't paste: ${why.message.replace(/ ?Nothing was changed\.$/, "")} Nothing was changed.`,
      );
    };
    // how many calls of each name there are before the paste, to tell the pasted ones apart
    const before = new Map<string, number>();
    for (const n of (
      projectionOf(open, target.path, target.workflow) as Projection
    ).nodes)
      if (n.kind === "call")
        before.set(n.callee.name, (before.get(n.callee.name) ?? 0) + 1);
    const idsNow = () =>
      pastedIds(
        projectionOf(open, target.path, target.workflow) as Projection,
        plan,
        before,
      );
    try {
      for (const command of [
        ...setupCommands(plan, target),
        ...(withStatements
          ? [
              {
                kind: "addStatements",
                target,
                text: plan.statements.join("\n"),
              } satisfies EditCommand,
            ]
          : plan.nodes.map(
              (n): EditCommand => ({
                kind: "addCall",
                target,
                callee: n.bound,
              }),
            )),
      ]) {
        const failed = step(command);
        if (failed) return rollback(failed);
      }
      for (const edge of withStatements ? [] : fragment.edges) {
        // ids change as connects name variables, so each edge reads them again
        const ids = idsNow();
        const from = ids.get(edge.from.node);
        const to = ids.get(edge.to.node);
        if (from === undefined || to === undefined)
          return rollback(refusal("internal", "A pasted node wasn't found."));
        const failed = step({
          kind: "connect",
          target,
          from: { node: from, port: edge.from.port },
          to: { node: to, port: edge.to.port },
        });
        if (failed) return rollback(failed);
      }
      // the pasted nodes and where each sits relative to the others, in the order they were copied
      let pasted: string[];
      let offsets: Point[];
      if (withStatements) {
        // the pasted statements are the last ones of the workflow
        const now = (
          projectionOf(open, target.path, target.workflow) as Projection
        ).statements.slice(-fragment.statements.length);
        const copied = fragment.statements;
        if (
          now.length !== copied.length ||
          now.some((st, i) => st.nodes.length !== copied[i]?.nodes.length)
        )
          return rollback(refusal("internal", "A pasted node wasn't found."));
        pasted = now.flatMap((st) => [...st.nodes]);
        offsets = copied.flatMap((st) => st.nodes.map((n) => n.offset));
      } else {
        const ids = idsNow();
        pasted = fragment.nodes.map((n) => ids.get(n.source) as string);
        offsets = fragment.nodes.map((n) => n.offset);
      }
      if (request.at !== null) {
        const xs = offsets.map((o) => o.x);
        const ys = offsets.map((o) => o.y);
        const x = request.at.x - (Math.max(...xs) + Math.min(...xs)) / 2;
        const y = request.at.y - (Math.max(...ys) + Math.min(...ys)) / 2;
        const sidecar = writeSidecar(
          open,
          {
            path: target.path,
            workflow: target.workflow,
            positions: Object.fromEntries(
              pasted.map((id, i) => [
                id,
                {
                  x: x + (offsets[i] as Point).x,
                  y: y + (offsets[i] as Point).y,
                },
              ]),
            ),
            replace: false,
          },
          startedChanging,
        );
        // positions go through the layout, not the history: undo drops the pasted keys by carry (ADR 0052)
        for (const f of sidecar) {
          files.set(f.path, f);
          remodelled.add(f.path);
        }
      }
      return {
        ok: true,
        revision,
        files: [...files.values()],
        remodelled: [...remodelled].sort(),
        workflows: projectorOf(open).workflows(),
        history: open.history.status(),
        pasted,
      };
    } catch (error) {
      // the model may be partly changed: take back what was recorded, then let `guarded` report the failure
      if (recorded > 0) move(open, revision, startedChanging, "undo", true);
      throw error;
    }
  };

  const schemas = new Map<string, ConfigSchema>();
  /** The declared plugins' config scopes the page last sent; none until it does, and none after open or close (F-505). */
  let pluginScopes: readonly PluginScopes[] = [];

  return {
    palette: (version) => serial(() => loadPalette(version)),
    templates: (version) => serial(() => templateList(version)),

    open: (request, onProgress) =>
      serial(async (): Promise<ProjectSummary> => {
        const total = request.files.length;
        let live = onProgress;
        const emit = (p: LoadProgress) => live?.(p);
        let parsed = 0;
        let modelling = false;
        emit({ phase: "loading", done: 0, total, path: null });
        const state = await createEditState(request.version, request.files, {
          trace: (event) => {
            options.trace?.(event);
            if (event.kind === "parse") {
              parsed += 1;
              emit({ phase: "parsing", done: parsed, total, path: event.path });
            } else if (!modelling) {
              modelling = true;
              emit({ phase: "modelling", done: total, total, path: null });
            }
          },
        });
        // progress is advisory and covers the open only; later edits trace through the same hook
        live = undefined;
        const lints = await loadLints(request.version);
        const pack = installedPacks.find((p) => p.version === request.version);
        const catalogue = await pack?.loadCatalogue();
        if (!catalogue || !pack)
          throw new Error(`No pack for ${request.version}`);
        const configRules = await pack.loadConfigRules();
        opens += 1;
        const open: Open = {
          id: opens,
          version: request.version,
          state,
          lints,
          catalogue,
          configRules,
          base: { catalogue, configRules },
          history: new History(options.historyLimits),
          openedAt: revision + 1,
          changedAt: new Map(),
          memo: new Map(),
          removed: new RemovedPositions(),
          ...readLayout(state.model.file(LAYOUT_PATH)?.source.text),
        };
        current = open;
        pluginScopes = [];
        revision += 1;
        return {
          revision,
          version: request.version,
          files: fileSummaries(state.model),
          workflows: projectorOf(open).workflows(),
          layout: open.layoutStatus,
        };
      }),

    writeFiles: (files) =>
      guarded((open, startedChanging) => {
        const imported = files.filter((f) => f.path === LAYOUT_PATH).at(-1);
        const before = prepareCarry(
          open,
          files.map((f) => f.path),
        );
        startedChanging();
        open.history.clear();
        const touched = new Set<string>();
        for (const file of files) {
          const model = open.state.model;
          // a write replaces what is there, so a path that changes between text and binary is removed first
          if (file.text === null || file.bytes || model.isBinary(file.path))
            for (const p of model.deleteFile(file.path).remodelled)
              touched.add(p);
          const change = file.bytes
            ? model.setBinary(file.path, file.bytes)
            : file.text === null
              ? { remodelled: [] }
              : model.setFile(file.path, file.text);
          for (const p of change.remodelled) touched.add(p);
        }
        if (imported) {
          // a written sidecar replaces the layout; its keys are not carried
          Object.assign(open, readLayout(imported.text));
          open.removed = new RemovedPositions();
        }
        const follow = metroFollowUp(
          open,
          files.map((f) => f.path),
        );
        if (follow) for (const p of follow.remodelled) touched.add(p);
        return changed(
          open,
          follow ? [...files, ...follow.files] : files,
          [...touched].sort(),
          before,
          {},
        );
      }),

    apply: async (command, given, applyOptions) => {
      if (command.kind === "addDocsPublishing") await loadDocsPublishing();
      return guarded((open, startedChanging): ApplyOutcome => {
        const old = stale(given);
        if (old) return old;
        return run(open, command, startedChanging, applyOptions);
      });
    },

    docsPublishingPreview: async () => {
      await loadDocsPublishing();
      return serial((): DocsPublishingPreview | EngineRefusal => {
        const docs = current?.state.docsPublishing;
        if (!current || docs === undefined)
          return refusal("no-project", "No project is open.");
        const plan = docsPublishingPlan(current.state, docs);
        return {
          revision,
          creates: plan.creates.map((f) => f.path),
          readme:
            plan.readme !== null ||
            plan.creates.some((f) => f.path === README_PATH),
          kept: plan.kept,
        };
      });
    },

    applyFix: (fix, given, applyOptions) =>
      guarded((open, startedChanging): ApplyOutcome => {
        const old = staleFix(open, fix, given);
        if (old) return old;
        const text = open.state.model.file(fix.path)?.source.text;
        if (text === undefined)
          return refusal("not-found", `No file ${fix.path} to fix.`);
        let fixed: string;
        try {
          fixed = applyTextEdits(text, fix.edits);
        } catch (error) {
          if (error instanceof RangeError)
            return refusal("invalid", `${error.message}. Nothing was changed.`);
          throw error;
        }
        return run(
          open,
          { kind: "replaceFileText", path: fix.path, text: fixed },
          startedChanging,
          { ...applyOptions, label: applyOptions?.label ?? fix.title },
        );
      }),

    undo: (given, options) =>
      guarded((open, startedChanging) =>
        move(open, given, startedChanging, "undo", options?.discard === true),
      ),

    redo: (given) =>
      guarded((open, startedChanging) =>
        move(open, given, startedChanging, "redo"),
      ),

    history: () =>
      serial(() => (current ? current.history.status() : EMPTY_HISTORY)),

    applyPatches: (patches, given) =>
      guarded((open, startedChanging): ApplyOutcome => {
        const old = stale(given);
        if (old) return old;
        if (patches.some((p: TextPatch) => p.path === LAYOUT_PATH))
          return sidecarRefusal();
        let result: Extract<CommandResult, { ok: true }>;
        try {
          result = patchResult(open.state.model, patches);
        } catch (error) {
          if (error instanceof PatchError)
            return refusal("invalid", error.message);
          throw error;
        }
        const before = prepareCarry(
          open,
          result.files.map((f) => f.path),
        );
        startedChanging();
        open.history.clear();
        return accept(open, commitResult(open, result), before, {});
      }),

    project: (path, workflow) =>
      guarded((open): ProjectionResult => {
        const projection = projectionOf(open, path, workflow);
        return {
          revision,
          projection,
          positions: projection
            ? workflowPositions(
                open.layout,
                path,
                workflow,
                projection.nodes.map((n) => n.id),
              )
            : {},
        };
      }),

    metroPreview: () =>
      guarded((open): MetroPreview => {
        const current = open.state.model.file(METRO_MMD_PATH)?.source.text;
        const generated = metroMap(open.state, projectorOf(open));
        return {
          revision,
          current: current ?? null,
          generated: generated?.text ?? null,
          stations: generated?.stations ?? 0,
          title: manifestName(open.state),
          handEdited: current !== undefined && isHandEdited(current),
          svg: svgKind(open.state.model),
        };
      }),

    setMetroSvg: (write) =>
      guarded((open, startedChanging): MetroSvgChange | EngineRefusal => {
        const model = open.state.model;
        if (model.file(METRO_MMD_PATH)?.source.text !== write.mmd)
          return refusal(
            "stale",
            `${METRO_MMD_PATH} changed after the map was drawn. Nothing was saved.`,
          );
        // an imported map is drawn in the page only, never beside the files (F-724)
        if (readMetroHeader(write.mmd) === null)
          return refusal(
            "invalid",
            `${METRO_MMD_PATH} wasn't made by nf-builder, so its drawing isn't saved. Nothing was saved.`,
          );
        const existing = model.file(METRO_SVG_PATH)?.source.text;
        // an SVG without our marker is the user's own: it isn't overwritten
        if (svgKind(model) === "foreign")
          return refusal(
            "invalid",
            `${METRO_SVG_PATH} wasn't drawn by NF Builder, so it was left alone. Nothing was saved.`,
          );
        const text = withSourceMarker(write.svg, write.mmd);
        if (existing === text) return { files: [] };
        startedChanging();
        model.setFile(METRO_SVG_PATH, text);
        return { files: [{ path: METRO_SVG_PATH, text }] };
      }),

    setLayout: (write) =>
      guarded((open, startedChanging): LayoutChange | EngineRefusal => {
        // positions computed before a change may name keys the carry has since moved
        const refused = stale(write.revision);
        if (refused) return refused;
        const projection = projectionOf(open, write.path, write.workflow);
        if (!projection)
          return refusal(
            "not-found",
            `There is no workflow to lay out at ${write.path}.`,
          );
        const ids = new Set(projection.nodes.map((n) => n.id));
        for (const [id, p] of Object.entries(write.positions)) {
          if (!ids.has(id))
            return refusal(
              "invalid",
              `${id} isn't a node of that workflow. Nothing was saved.`,
            );
          if (!inRange(p.x) || !inRange(p.y))
            return refusal(
              "invalid",
              `The position of ${id} isn't a usable number. Nothing was saved.`,
            );
        }
        const files = writeSidecar(open, write, startedChanging);
        return {
          revision,
          files,
          layout: files.length > 0 ? OK : open.layoutStatus,
        };
      }),

    diagnostics: () =>
      guarded((open): DiagnosticsResult => {
        const diagnostics = diagnoserOf(open).all();
        return {
          revision,
          diagnostics,
          registry: registryOf(open),
          pluginsKey: pluginsKey(pluginScopes),
          documentation: documentationTargets(diagnostics, open.state.model),
        };
      }),

    report: () =>
      guarded(
        (open): ProjectReport => ({
          revision,
          ...projectReport(
            open.state.model,
            projectorOf(open).workflows(),
            diagnoserOf(open).all(),
          ),
        }),
      ),

    details: (path, workflow, node) =>
      guarded((open): NodeDetailsResult => {
        const projection = projectorOf(open).project(path, workflow);
        if (projection === null) return { revision, details: null };
        const diagnoser = diagnoserOf(open);
        return {
          revision,
          details: nodeDetails(
            {
              model: open.state.model,
              catalogue: open.catalogue.script,
              projection,
              diagnostics: (p) => diagnoser.file(p),
            },
            node,
          ),
        };
      }),

    declarationForm: (path, workflow, node) =>
      guarded((open): DeclarationFormResult | EngineRefusal => {
        const projection = projectorOf(open).project(path, workflow);
        const found = projection?.nodes.find((n) => n.id === node);
        if (!found) return refusal("not-found", `There is no node ${node}.`);
        const target = popupTarget(found);
        if (target.kind === "unavailable")
          return refusal("invalid", target.reason);
        return formResult(open, target.at);
      }),

    formAt: (at) => guarded((open) => formResult(open, at)),

    migrationPreview: (request) =>
      guarded((open): MigrationPreview | EngineRefusal => {
        const { at } = request;
        if (at.kind !== "declaration")
          return refusal("invalid", "Only a process can be migrated.");
        const read = formAt(open.state, at);
        if (read instanceof EditRefusal)
          return refusal(read.code, read.message);
        try {
          const plan = planMigration(
            open.state,
            {
              kind: "migrateProcess",
              path: at.path,
              name: at.name,
              types: request.types,
            },
            true,
          );
          return {
            revision,
            legacy: read.source.text,
            typed: plan.typed,
            files: plan.files,
          };
        } catch (error) {
          if (error instanceof EditRefusal)
            return refusal(error.code, error.message);
          throw error;
        }
      }),

    moduleSpecView: (path) =>
      guarded(
        (open): { revision: number; view: ModuleSpecView } | EngineRefusal => {
          try {
            return { revision, view: moduleSpecView(open.state, path) };
          } catch (error) {
            if (error instanceof EditRefusal)
              return refusal(error.code, error.message);
            throw error;
          }
        },
      ),

    moduleSpecUpdatePreview: (path) =>
      guarded((open): ModuleSpecUpdatePreview | EngineRefusal => {
        return refusing(() =>
          moduleSpecUpdatePreview(open.state, path, revision),
        );
      }),

    parseDeclaration: (request) =>
      guarded((open): DeclarationCodeResult | EngineRefusal => {
        const target = codeTarget(open, request);
        if ("ok" in target) return target;
        const parsed = parseCodeText(
          open.state,
          target.found,
          target.prefix,
          request.text,
        );
        if (!parsed.ok) return unparsed(parsed.message, parsed.problems);
        return {
          revision,
          name: parsed.name,
          form: parsed.form,
          choices: choicesOf(open, target.model),
        };
      }),

    draftDiagnostics: (request) =>
      guarded((open): DraftDiagnosticsResult | EngineRefusal => {
        const target = codeTarget(open, request);
        if ("ok" in target) return target;
        const parsed = parseCodeText(
          open.state,
          target.found,
          target.prefix,
          request.text,
        );
        if (!parsed.ok) return unparsed(parsed.message, parsed.problems);
        return {
          revision,
          ...draftLints({
            state: open.state,
            catalogue: open.catalogue,
            lints: open.lints,
            registry: registryOf(open),
            legacyOperators: installedPacks.find(
              (p) => p.version === open.version,
            )?.legacyOperators,
            baseline: diagnoserOf(open),
            at: request.at,
            name: parsed.name,
            text: request.text,
          }),
        };
      }),

    formatDeclaration: (request) =>
      guarded((open) => {
        const target = codeTarget(open, request);
        if ("ok" in target) return target;
        const formatted = formatCodeText(
          open.state,
          target.found,
          target.prefix,
          request.text,
        );
        return formatted.ok
          ? { revision, text: formatted.text }
          : unparsed(formatted.message, formatted.problems);
      }),

    declarationText: (request) =>
      serial(async () => {
        const open = current;
        if (!open) return refusal("no-project", "No project is open.");
        try {
          const target = codeTarget(open, request);
          if ("ok" in target) return target;
          const { found, prefix } = target;
          // a block or a statement: the form is applied to a copy of its script
          if (request.at.kind !== "declaration") {
            const rendered = await renderCodeText(
              open.state,
              open.version,
              found,
              prefix,
              request.base,
              request.form,
              request.at,
            );
            return rendered.ok
              ? { revision, text: rendered.text }
              : "problems" in rendered && rendered.problems.length > 0
                ? unparsed(rendered.message, rendered.problems)
                : refusal("invalid", rendered.message);
          }
          const { expected } = found;
          let name = request.at.name;
          let text = found.source.text;
          if (request.base !== null) {
            const parsed = parseDeclarationText(
              open.state.parser,
              prefix,
              request.base,
              expected as ExpectedDeclaration & {
                readonly kind: "Process" | "Workflow";
              },
            );
            if (!parsed.ok) return unparsed(parsed.message, parsed.problems);
            name = parsed.item.name?.name ?? "";
            text = request.base;
          }
          // the declaration alone, so no call site can refuse the form and nothing else is touched
          const scratch = await createEditState(open.version, [
            { path: DECLARATION_PATH, text: withPrefix(prefix, text) },
          ]);
          const applied = applyCommand(scratch, {
            kind: "updateDeclaration",
            path: DECLARATION_PATH,
            name,
            form: request.form,
          });
          if (!applied.ok)
            return {
              ...refusal(applied.code, applied.message),
              problems: applied.problems,
              ...(applied.fields ? { fields: applied.fields } : {}),
            };
          // an unchanged form writes nothing: the text stays as it was
          if (applied.files.length === 0) return { revision, text };
          commit(scratch, applied);
          const file = scratch.model.file(DECLARATION_PATH);
          const declaration = file?.declarations.get(name)?.declaration;
          if (
            file?.source.language !== "nextflow" ||
            (declaration?.kind !== "Process" &&
              declaration?.kind !== "Workflow" &&
              declaration?.kind !== "Record" &&
              declaration?.kind !== "Function")
          )
            return refusal("internal", "The form's code wasn't found.");
          return {
            revision,
            text: declarationSource(file.source, declaration).text,
          };
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error);
          return refusal(
            "internal",
            `The engine failed unexpectedly (${reason}). Nothing was changed.`,
          );
        }
      }),

    configView: (path) =>
      guarded((open): ConfigViewResult | EngineRefusal => {
        const file = open.state.model.file(path);
        if (!file || file.source.language !== "config")
          return {
            ...refusal("not-found", `${path} isn't a config file.`),
            path,
          };
        open.uses ??= processUses(open.state.model);
        return {
          revision,
          pluginsKey: pluginsKey(pluginScopes),
          view: configView({
            file: file.source as ConfigSourceFile,
            rules: open.configRules,
            uses: open.uses,
            diagnostics: diagnoserOf(open).file(path),
            includes: file.includes.filter(
              (i): i is ConfigIncludeModel => i.kind === "config",
            ),
          }),
        };
      }),

    docsView: () =>
      guarded(
        (open): DocsViewResult => ({
          revision,
          view: docsView(open.state),
        }),
      ),

    schemaView: (path) =>
      guarded((open): SchemaViewResult | EngineRefusal => {
        const diagnoser = diagnoserOf(open);
        const sheets = diagnoser.samplesheets();
        const file = open.state.model.file(path)?.source;
        if (path !== SCHEMA_PATH) {
          if (file?.language !== "json" || !sheets.paths.includes(path))
            return {
              ...refusal("not-found", `${path} has no schema form.`),
              path,
            };
          const link = sheets.links.find((l) => l.schemaPath === path);
          return {
            revision,
            view: samplesheetView({
              text: file.text,
              link: link
                ? {
                    param: link.param,
                    record: link.record?.name ?? null,
                    recordPath: link.record?.path ?? null,
                  }
                : null,
              offers: sheets.offers.get(path) ?? [],
              diagnostics: diagnoser.file(path),
              usedBy: link ? [SCHEMA_PATH] : [],
            }),
          };
        }
        return {
          revision,
          view: schemaView({
            text: file?.language === "json" ? file.text : null,
            offers: diagnoser.offers(),
            diagnostics: diagnoser.file(path),
            samplesheets: Object.fromEntries(
              sheets.links.map((l) => [l.param, l.schemaPath]),
            ),
            usedBy: [
              defaultWorkflowRef(projectorOf(open).workflows())?.path ??
                "main.nf",
            ],
          }),
        };
      }),

    samplesheets: () =>
      guarded((open): SamplesheetsResult => {
        const file = open.state.model.file(SCHEMA_PATH)?.source;
        return {
          revision,
          view: samplesheetsView({
            model: open.state.model,
            entryPath:
              defaultWorkflowRef(projectorOf(open).workflows())?.path ??
              "main.nf",
            schema: file?.language === "json" ? readSchema(file.text) : null,
            info: diagnoserOf(open).samplesheets(),
          }),
        };
      }),

    schemaKind: (path) =>
      guarded(
        (open): SchemaKindResult => ({
          revision,
          kind: schemaKindOf(path, diagnoserOf(open).samplesheets().paths),
        }),
      ),

    configSchema: (version) =>
      serial(async () => {
        const pack = installedPacks.find((p) => p.version === version);
        if (!pack) throw new Error(`No language pack for ${version}`);
        // with plugin scopes set for the open project, its schema is the merged one and isn't kept (F-505)
        if (current?.version === version && pluginScopes.length > 0)
          return configSchema(
            version,
            current.catalogue.config,
            current.configRules,
            pluginsKey(pluginScopes),
            pluginDocs(current.base.catalogue.config, pluginScopes),
          );
        const known = schemas.get(version);
        if (known) return known;
        const [catalogue, rules] = await Promise.all([
          pack.loadCatalogue(),
          pack.loadConfigRules(),
        ]);
        const schema = configSchema(version, catalogue.config, rules);
        schemas.set(version, schema);
        return schema;
      }),

    plugins: () =>
      guarded((open): PluginsResult => {
        const file = open.state.model.file("nextflow.config")?.source;
        return {
          revision,
          plugins:
            file?.language === "config"
              ? declaredPlugins(file as ConfigSourceFile)
              : [],
        };
      }),

    setPluginScopes: (scopes) =>
      serial(async () => {
        pluginScopes = scopes;
        const open = current;
        if (open) {
          const pack = installedPacks.find((p) => p.version === open.version);
          const config = mergePluginScopes(open.base.catalogue.config, scopes);
          open.catalogue =
            scopes.length === 0
              ? open.base.catalogue
              : { ...open.base.catalogue, config };
          open.configRules =
            scopes.length === 0 || !pack
              ? open.base.configRules
              : await pack.loadConfigRules(config);
          // the diagnoser holds the catalogue it was made with
          open.diagnoser = undefined;
        }
        return { pluginsKey: pluginsKey(scopes) };
      }),

    hover: (request) =>
      serial(() => {
        const open = current;
        if (!open) return null;
        try {
          const script = open.state.catalogue;
          const known = open.state.model.file(request.path);
          const head =
            request.scope === "declaration" &&
            known?.source.language === "nextflow"
              ? withPrefix(flagPrefix(known.source), "")
              : "";
          const file = createSourceFile(
            request.scope === "declaration" ? DECLARATION_PATH : request.path,
            head + request.text,
            open.state.parser,
          );
          if (file.language !== "nextflow") return null;
          const found = hoverAt(file, script, head.length + request.offset);
          if (found && found.start >= head.length)
            return {
              ...found,
              start: found.start - head.length,
              end: found.end - head.length,
            };
          return file.problems.length > 0
            ? lexicalHover(request.text, script, request.offset)
            : null;
        } catch {
          return null;
        }
      }),

    outline: (path) =>
      guarded((open): OutlineResult | EngineRefusal => {
        const file = open.state.model.file(path);
        if (file === undefined)
          return { ...refusal("not-found", `No file ${path}.`), path };
        return { revision, items: fileOutline(file.source) ?? [] };
      }),

    listFiles: () =>
      guarded((open) => {
        return {
          revision,
          files: fileSummaries(open.state.model),
          registry: registryOf(open),
        };
      }),

    connectionTargets: (request) =>
      guarded((open): ConnectionTargetsResult | EngineRefusal => {
        return refusing(() => ({
          revision,
          from: request.from,
          targets: connectionTargets(
            open.state,
            open.lints,
            { path: request.path, workflow: request.workflow },
            request.from,
          ),
        }));
      }),

    portDropPlan: (request) =>
      guarded((open): PortDropResult | EngineRefusal => {
        return refusing(() => ({
          revision,
          ...portDropPlan(open.state, request),
        }));
      }),

    freshName: (request) =>
      guarded((open) => {
        if (!open.state.model.file(request.caller))
          return refusal("not-found", `There is no file ${request.caller}.`);
        const name = freshDefinitionName(
          open.state.model,
          open.state.catalogue,
          request,
        );
        return { revision, name, path: definitionPath(request.kind, name) };
      }),

    paletteAddPlan: (request) =>
      guarded((open): PaletteAddPlanResult | EngineRefusal => {
        return refusing(() => ({
          revision,
          ...paletteAddPlan(open.state, request),
        }));
      }),

    registryModules: () =>
      serial(() => {
        if (!current) return [];
        current.registryInfo ??= registryModuleInfo(
          registryOf(current),
          current.state.model,
        );
        return current.registryInfo;
      }),

    registryInsertPlan: (request) =>
      guarded((open): RegistryInsertPlanResult | EngineRefusal => {
        return refusing(() => ({
          revision,
          ...planRegistryInsert(open.state, request),
        }));
      }),

    pipelineEntry: (request) =>
      guarded((open): PipelineEntryResult | EngineRefusal => {
        return refusing(() => pipelineEntry(open.state, request));
      }),

    pipelineReview: (request) =>
      guarded((open): PipelineReviewResult | EngineRefusal => {
        return refusing(() => ({
          revision,
          ...pipelineReview(open.state, request),
        }));
      }),

    importPipelinePlan: (request) =>
      guarded((open): ImportPipelinePlanResult | EngineRefusal => {
        return refusing(() => ({
          revision,
          ...importPipelinePlan(open.state, request),
        }));
      }),

    includeCandidates: (request) =>
      guarded((open): IncludeCandidatesResult | EngineRefusal => {
        return refusing(() => ({
          revision,
          candidates: includeCandidates(open.state, request),
        }));
      }),

    calleeWorkflow: (request) =>
      guarded((open): WorkflowRef | EngineRefusal => {
        const projection = projectionOf(open, request.path, request.workflow);
        if (projection === null)
          return refusal("not-found", "There is no workflow to open from.");
        if (!projection.nodes.some((n) => n.id === request.node))
          return refusal("not-found", `There is no node ${request.node}.`);
        const result = calleeWorkflow(
          open.state.model,
          projection,
          request.node,
          projectorOf(open).workflows(),
        );
        return "ok" in result ? refusal("not-found", result.message) : result;
      }),

    callPath: (ref) =>
      guarded((open): CallPathResult | EngineRefusal => {
        const workflows = projectorOf(open).workflows();
        const to = workflows.find(
          (w) => w.path === ref.path && w.name === ref.workflow,
        );
        if (!to)
          return refusal("not-found", `There is no workflow in ${ref.path}.`);
        const from = defaultWorkflowRef(workflows);
        const trail =
          from &&
          callPath(
            open.state.model,
            (w) => projectionOf(open, w.path, w.name),
            workflows,
            from,
            to,
          );
        return { revision, trail: trail ?? [] };
      }),

    copy: (request) =>
      guarded((open): Copied | EngineRefusal => {
        try {
          const fragment = buildFragment(open.state, request, open.version);
          clipboard = { fragment, origin: open.id };
          return { revision, summary: summarise(fragment) };
        } catch (error) {
          return refused(error);
        }
      }),

    clipboard: () =>
      serial(() => (clipboard ? summarise(clipboard.fragment) : null)),

    planPaste: (request) =>
      guarded((open): PastePlanned | EngineRefusal => {
        const planned = planFor(open, request.target);
        return "ok" in planned
          ? planned
          : {
              revision,
              aliases: planned.plan.aliases,
              renames: planned.plan.renames,
            };
      }),

    paste: (request, given) =>
      guarded((open, startedChanging): Pasted | EngineRefusal => {
        const old = stale(given);
        if (old) return old;
        const planned = planFor(open, request.target);
        if ("ok" in planned) return planned;
        const missing = planned.plan.aliases.filter(
          (a) =>
            !request.aliases.some(
              (r) => r.name === a.name && r.alias === a.alias,
            ),
        );
        if (missing.length > 0)
          return refusal(
            "invalid",
            `These nodes need new names in this workflow (${missing.map((a) => `${a.name} as ${a.alias}`).join(", ")}). Confirm them first. Nothing was changed.`,
          );
        return pasteGroup(
          open,
          request,
          planned.fragment,
          planned.plan,
          startedChanging,
        );
      }),

    readFile: (path) =>
      serial(() => current?.state.model.file(path)?.source.text ?? null),

    readBytes: (path) => serial(() => current?.state.model.bytes(path) ?? null),

    close: () =>
      serial(() => {
        current = null;
        pluginScopes = [];
      }),
  };
}
