// Importing a typed pipeline from a GitHub repository into the open project (F-414, IO-23, ADR 0128): which script is the
// entry, the review the config wizard shows (params, config files with default ticks and warnings, params the configs
// read), and the plan that writes the folder, includes and calls the pipeline and adds the ticked `includeConfig` lines.
// The page does the downloading; the worker decodes and calls these, so nothing here touches the network.
import {
  type AstNode,
  type ConfigAst,
  type ConfigStatement,
  type EditCommand,
  type ImportedFolderFile,
  type ParamRow,
  type ScriptSourceFile,
  type SourceParser,
  type WorkflowTarget,
  walk,
} from "@nf-builder/lang-core";
import type { EditState } from "./edit/apply";
import { isParamsRead } from "./edit/commands/params-follow";
import { paramRows } from "./edit/commands/params-outputs";
import { EditRefusal } from "./edit/refusal";
import { joinFolder } from "./files/paths";
import type { ProjectFile, ProjectModel } from "./model/project";
import type { PaletteAddPlan } from "./palette-add";
import {
  type NestedParam,
  nestedParams,
  type PipelineNames,
  pipelineCallCommands,
  pipelineNames,
} from "./pipeline-call";
import { formatNodeKey } from "./projection/keys";
import { createSourceFile } from "./source/source-file";

const ROOT_CONFIG = "nextflow.config";
const ENTRY = "main.nf";

export interface PipelineEntryRequest {
  readonly paths: readonly string[];
  readonly files: readonly ProjectFile[];
  /** `owner/name`, for the refusals; "This repository" when absent. */
  readonly label?: string;
}
export type PipelineEntryResult =
  | { readonly kind: "entry"; readonly path: string }
  | { readonly kind: "needs"; readonly path: string };

const refusal = (why: string, path: string) =>
  new EditRefusal("invalid", `${why} Nothing was changed.`, path);

const textOf = (files: readonly ProjectFile[], path: string) =>
  files.find((f) => f.path === path)?.text;

/** The `manifest.mainScript` of a config text, as a plain relative path; null when there is none or it isn't a literal. */
export function manifestMainScript(
  state: Pick<EditState, "parser">,
  configText: string,
): string | null {
  const ast = configAst(state.parser, configText);
  if (ast === null) return null;
  let found: string | null = null;
  const take = (value: AstNode) => {
    if (value.kind === "String")
      found = (value as unknown as { value: string }).value.replace(
        /^(\.\/)+/,
        "",
      );
  };
  for (const item of ast.statements as readonly AstNode[]) {
    const s = item as ConfigStatement;
    if (s.kind === "ConfigAssign" && s.path.length === 2) {
      if (s.path[0]?.name === "manifest" && s.path[1]?.name === "mainScript")
        take(s.value);
    } else if (s.kind === "ConfigBlock" && s.name.name === "manifest")
      for (const inner of s.statements)
        if (
          inner.kind === "ConfigAssign" &&
          inner.path.length === 1 &&
          inner.path[0]?.name === "mainScript"
        )
          take(inner.value);
  }
  return found;
}

function configAst(parser: SourceParser, text: string): ConfigAst | null {
  const file = createSourceFile("nextflow.config", text, parser);
  return file.language === "config" ? file.ast : null;
}

/**
 * Which script is the pipeline's entry (the root `manifest.mainScript`, else `main.nf`), and whether it can be included.
 * `needs` asks the page to download that script first. Throws an EditRefusal (4.11 wording) for a repository that isn't a
 * typed pipeline; changes nothing.
 */
export function pipelineEntry(
  state: Pick<EditState, "parser">,
  request: PipelineEntryRequest,
): PipelineEntryResult {
  const label = request.label ?? "This repository";
  const { paths, files } = request;
  const config = textOf(files, ROOT_CONFIG);
  const named = config === undefined ? null : manifestMainScript(state, config);
  const path = named ?? ENTRY;
  if (!paths.includes(path))
    throw refusal(
      named === null
        ? `${label} has no main.nf.`
        : `nextflow.config names ${named} as the main script, but ${label} doesn't have it.`,
      path,
    );
  const text = textOf(files, path);
  if (text === undefined) return { kind: "needs", path };
  const script = createSourceFile(path, text, state.parser);
  if (script.language !== "nextflow" || script.ast === null)
    throw refusal(`${path} in ${label} can't be read as a script.`, path);
  if (text.startsWith("\uFEFF"))
    throw refusal(
      `${path} in ${label} starts with a byte order mark, which Nextflow can't parse.`,
      path,
    );
  if (!script.ast.typesEnabled)
    throw refusal(
      `${label} can't be included: an included pipeline must enable static typing (set \`nextflow.enable.types = true\` in ${path}). Most pipelines on GitHub, nf-core's included, aren't typed yet.`,
      path,
    );
  if (!script.ast.body.some((i) => i.kind === "Workflow" && i.name === null))
    throw refusal(
      `${path} in ${label} has no entry workflow, so it isn't a pipeline.`,
      path,
    );
  return { kind: "entry", path };
}

/** `pipelines/<repo>`: the repository name with characters other than letters, digits, `_` and `-` as `_`, then `_2`, `_3`, ... when taken, compared ignoring case. */
export function pipelineFolder(model: ProjectModel, repoName: string): string {
  const base = repoName.replace(/[^A-Za-z0-9_-]/g, "_") || "pipeline";
  const lower = model.paths().map((p) => p.toLowerCase());
  const taken = (folder: string) => {
    const f = folder.toLowerCase();
    return lower.some((p) => p === f || p.startsWith(`${f}/`));
  };
  for (let n = 1; ; n++) {
    const folder = `pipelines/${base}${n === 1 ? "" : `_${n}`}`;
    if (!taken(folder)) return folder;
  }
}

/** The config files the review lists: every `*.config` in `paths`, minus those under a `tests/` folder (4.19), in path order. */
export function reviewedConfigs(paths: readonly string[]): readonly string[] {
  return paths
    .filter(
      (p) =>
        p.endsWith(".config") &&
        !p.startsWith("tests/") &&
        !p.includes("/tests/"),
    )
    .sort();
}

export interface PipelineReviewRequest {
  readonly target: WorkflowTarget;
  /** The repository name. */
  readonly name: string;
  /** Every path the import writes, repository-relative. */
  readonly paths: readonly string[];
  /** The entry script, the root nextflow.config and every reviewed config. */
  readonly files: readonly ProjectFile[];
  readonly label?: string;
}
export interface ConfigChoice {
  /** Repository-relative. */
  readonly path: string;
  /** The default. */
  readonly ticked: boolean;
  readonly warnings: readonly string[];
}
export interface ConfigParamRead {
  readonly name: string;
  /** The reviewed configs that read `params.<name>`. */
  readonly configs: readonly string[];
  /** declare: offered as a ticked checkbox; nested: a pipeline param, warn; declared: the caller has it, nothing to do. */
  readonly kind: "declare" | "nested" | "declared";
  /** For `declare`: the row it adds (4.15). */
  readonly row: ParamRow | null;
}
export interface PipelineReview {
  /** Repository-relative. */
  readonly entry: string;
  readonly folder: string;
  readonly names: PipelineNames;
  readonly params: readonly NestedParam[];
  readonly configs: readonly ConfigChoice[];
  readonly reads: readonly ConfigParamRead[];
  /** Why no param declarations are offered (a named-workflow target with no typed entry script to declare them in), else null. */
  readonly declarationsNote: string | null;
}

/**
 * Where declared params go: the target's script for an entry workflow; for a named workflow, which can't declare params, the
 * project's entry script (the root config's `manifest.mainScript`, else `main.nf`) when it is typed and has an entry workflow.
 */
function paramsScript(
  state: EditState,
  target: WorkflowTarget,
): ScriptSourceFile | null {
  if (target.workflow === null) {
    const own = state.model.file(target.path)?.source;
    return own?.language === "nextflow" ? own : null;
  }
  const config = state.model.file(ROOT_CONFIG)?.source;
  const named =
    config === undefined ? null : manifestMainScript(state, config.text);
  const source = state.model.file(named ?? ENTRY)?.source;
  if (
    source?.language === "nextflow" &&
    source.ast?.typesEnabled === true &&
    source.ast.body.some((i) => i.kind === "Workflow" && i.name === null)
  )
    return source;
  return null;
}

interface ConfigScan {
  readonly empty: boolean;
  readonly processOnly: boolean;
  readonly plugins: boolean;
  readonly manifest: boolean;
  readonly profiles: boolean;
  readonly dynamicInclude: boolean;
  readonly reads: ReadonlySet<string>;
  readonly selectors: readonly string[];
}

const UNREADABLE: ConfigScan = {
  empty: false,
  processOnly: false,
  plugins: false,
  manifest: false,
  profiles: false,
  dynamicInclude: true,
  reads: new Set(),
  selectors: [],
};

/** What the review needs to know about one config file. */
function scanConfig(parser: SourceParser, text: string): ConfigScan {
  const ast = configAst(parser, text);
  if (ast === null) return UNREADABLE;
  let processOnly = true;
  let plugins = false;
  let manifest = false;
  let profiles = false;
  let dynamicInclude = false;
  const reads = new Set<string>();
  const selectors: string[] = [];
  for (const item of ast.statements as readonly AstNode[]) {
    const s = item as ConfigStatement;
    const head =
      s.kind === "ConfigAssign"
        ? s.path[0]?.name
        : s.kind === "ConfigBlock" || s.kind === "ConfigApplyBlock"
          ? s.name.name
          : undefined;
    if (s.kind === "ConfigApplyBlock" && head === "plugins") plugins = true;
    if (head === "manifest") manifest = true;
    if (head === "profiles") profiles = true;
    if (s.kind === "ConfigInclude") {
      const source = s.source as unknown as { kind: string; value?: string };
      if (
        source.kind !== "String" ||
        source.value === undefined ||
        /:\/\/|\$/.test(source.value) ||
        source.value.startsWith("/")
      )
        dynamicInclude = true;
    }
    if (head !== "process" || s.kind === "ConfigApplyBlock")
      processOnly = false;
    if (s.kind === "ConfigInclude") processOnly = false;
    if (item.kind === "Unparsed") processOnly = false;
  }
  const visit = (statements: readonly AstNode[]) => {
    for (const node of statements) {
      const s = node as ConfigStatement;
      if (s.kind === "ConfigSelector") {
        if (s.selector.name === "withName") selectors.push(s.target.name);
        visit(s.statements);
      } else if (s.kind === "ConfigBlock") visit(s.statements);
    }
  };
  visit(ast.statements as readonly AstNode[]);
  walk(ast as AstNode, (n) => {
    if (isParamsRead(n))
      reads.add((n.property as unknown as { name: string }).name);
    return undefined;
  });
  return {
    empty: ast.statements.length === 0,
    processOnly,
    plugins,
    manifest,
    profiles,
    dynamicInclude,
    reads,
    selectors,
  };
}

/** The type and default a declared param gets from the root nextflow.config literal (4.15), else `String?`. */
function declaredRow(
  parser: SourceParser,
  rootText: string | undefined,
  name: string,
): ParamRow {
  const fallback: ParamRow = {
    origin: null,
    name,
    type: "String?",
    value: null,
  };
  if (rootText === undefined) return fallback;
  const file = createSourceFile(ROOT_CONFIG, rootText, parser);
  if (file.language !== "config" || file.ast === null) return fallback;
  let value: AstNode | null = null;
  for (const item of file.ast.statements as readonly AstNode[]) {
    const s = item as ConfigStatement;
    if (
      s.kind === "ConfigAssign" &&
      s.path.length === 2 &&
      s.path[0]?.name === "params" &&
      s.path[1]?.name === name
    )
      value = s.value;
    else if (s.kind === "ConfigBlock" && s.name.name === "params")
      for (const inner of s.statements)
        if (
          inner.kind === "ConfigAssign" &&
          inner.path.length === 1 &&
          inner.path[0]?.name === name
        )
          value = inner.value;
  }
  if (value === null) return fallback;
  const text = rootText.slice(value.range.start, value.range.end);
  switch (value.kind) {
    case "String":
      return { ...fallback, type: "String", value: text };
    case "Number":
      return {
        ...fallback,
        type: (value as unknown as { integer: boolean }).integer
          ? "Integer"
          : "Float",
        value: text,
      };
    case "Boolean":
      return { ...fallback, type: "Boolean", value: text };
    default:
      return fallback;
  }
}

const TEST_OR_GENOMES = /^(test|igenomes)/;

function configChoice(
  path: string,
  scan: ConfigScan,
  workflows: readonly string[],
  names: PipelineNames,
): ConfigChoice {
  const warnings: string[] = [];
  const base = path.split("/").at(-1) ?? path;
  if (path === ROOT_CONFIG)
    warnings.push(
      "Brings its manifest, params, profiles and plugins, which override this project's.",
    );
  else if (TEST_OR_GENOMES.test(base))
    warnings.push("Test profiles' params don't reach an included pipeline.");
  if (scan.plugins)
    warnings.push("Declares plugins, which this project would download.");
  if (scan.manifest)
    warnings.push("Sets a manifest, which replaces this project's.");
  if (scan.profiles) warnings.push("Adds profiles to this project's.");
  if (scan.dynamicInclude)
    warnings.push("Includes a config nf-builder can't check.");
  if (/["'`$\\\r\n]/.test(path))
    warnings.push("Its path can't be written in includeConfig.");
  if (warnings.length === 0 && !scan.processOnly)
    warnings.push("Sets more than process settings.");
  // selector warnings below are shown, but don't untick a file that is otherwise fine
  const ticked =
    warnings.length === 0 && path.startsWith("conf/") && !scan.empty;
  const prefix = `${names.workflow}:`;
  for (const pattern of scan.selectors) {
    if (pattern.startsWith(prefix)) continue;
    if (workflows.some((w) => pattern === w || pattern.startsWith(`${w}:`)))
      warnings.push(
        `withName '${pattern}' won't match once included: process names start with ${names.workflow}:.`,
      );
  }
  return { path, ticked, warnings };
}

interface Reviewed {
  readonly review: PipelineReview;
  /** The script that gets the declared params, null when there is none. */
  readonly paramsPath: string | null;
  readonly entrySource: Extract<
    ReturnType<typeof createSourceFile>,
    { language: "nextflow" }
  >;
}

function reviewOf(state: EditState, request: PipelineReviewRequest): Reviewed {
  const { target, name, paths, files } = request;
  const caller = state.model.file(target.path)?.source;
  if (caller?.language !== "nextflow")
    throw new EditRefusal(
      "not-found",
      `There is no script ${target.path}.`,
      target.path,
    );
  if (!caller.ast?.typesEnabled)
    throw new EditRefusal(
      "invalid",
      `${target.path} isn't typed, and a pipeline can only be included from typed code (nextflow.enable.types = true).`,
      target.path,
    );
  const found = pipelineEntry(state, {
    paths,
    files,
    ...(request.label === undefined ? {} : { label: request.label }),
  });
  if (found.kind === "needs")
    throw refusal(`${found.path} wasn't downloaded.`, found.path);
  const entrySource = createSourceFile(
    found.path,
    textOf(files, found.path) as string,
    state.parser,
  );
  if (entrySource.language !== "nextflow")
    throw refusal(`${found.path} isn't a script.`, found.path);
  const hasParams =
    entrySource.ast?.body.some((i) => i.kind === "ParamsBlock") === true;
  const nested = nestedParams(entrySource);
  const declaring = paramsScript(state, target);
  const callerRows = new Set(
    declaring === null ? [] : paramRows(declaring).map((r) => r.name),
  );
  const nestedNames = new Set(nested.map((p) => p.name));
  const rootText = textOf(files, ROOT_CONFIG);
  const workflows = (entrySource.ast?.body ?? []).flatMap((i) =>
    i.kind === "Workflow" && i.name !== null ? [i.name.name] : [],
  );
  const configPaths = reviewedConfigs(paths);
  const scans = new Map<string, ConfigScan>(
    configPaths.map((p) => {
      const text = textOf(files, p);
      return [
        p,
        text === undefined ? UNREADABLE : scanConfig(state.parser, text),
      ];
    }),
  );
  const readers = new Map<string, string[]>();
  for (const [path, scan] of scans)
    for (const read of scan.reads) {
      const list = readers.get(read) ?? [];
      list.push(path);
      readers.set(read, list);
    }
  const reads: ConfigParamRead[] = [...readers]
    .filter(([param]) => declaring !== null || nestedNames.has(param))
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([param, configs]) => {
      if (nestedNames.has(param))
        return { name: param, configs, kind: "nested", row: null };
      if (callerRows.has(param))
        return { name: param, configs, kind: "declared", row: null };
      return {
        name: param,
        configs,
        kind: "declare",
        row: declaredRow(state.parser, rootText, param),
      };
    });
  const taken = new Set(
    reads.filter((r) => r.kind === "declare").map((r) => r.name),
  );
  const names = pipelineNames(
    state,
    target,
    name.replace(/[^A-Za-z0-9_-]/g, "_") || "pipeline",
    hasParams,
    taken,
  );
  const configs = configPaths.map((p) =>
    configChoice(p, scans.get(p) as ConfigScan, workflows, names),
  );
  return {
    entrySource,
    paramsPath: declaring?.path ?? null,
    review: {
      entry: found.path,
      folder: pipelineFolder(state.model, name),
      names,
      params: nested,
      configs,
      reads,
      declarationsNote:
        declaring === null
          ? `No params are declared for the config files: ${target.workflow} is a named workflow, and this project has no typed entry script (main.nf or the manifest's mainScript) to declare them in.`
          : null,
    },
  };
}

/** Throws an EditRefusal like `pipelineEntry`, and for a legacy caller; changes nothing. */
export function pipelineReview(
  state: EditState,
  request: PipelineReviewRequest,
): PipelineReview {
  return reviewOf(state, request).review;
}

export interface PipelineChoices {
  /** Ticked, repository-relative; each must be among the review's configs. */
  readonly configs: readonly string[];
  /** Param names; each must be a `declare` read of a ticked config. */
  readonly declare: readonly string[];
}
export interface ImportPipelineRequest {
  readonly target: WorkflowTarget;
  readonly name: string;
  /** owner/name, for the summary. */
  readonly label: string;
  /** Every file, repository-relative. */
  readonly files: readonly ProjectFile[];
  readonly choices: PipelineChoices;
}
export interface ImportPipelinePlan extends PaletteAddPlan {
  readonly folder: string;
  readonly entry: string;
  readonly files: number;
  readonly binary: number;
  /** Project paths included. */
  readonly configs: readonly string[];
  readonly declared: readonly string[];
}

/**
 * Commands: `[importFolder, ...pipelineCallCommands (AddInclude, UpdateParams with the folder param and the declared rows,
 * AddCall), createFile nextflow.config when missing and a config is ticked, addIncludeConfig per ticked config in path
 * order]`. Recomputes the review and refuses choices it doesn't offer.
 */
export function importPipelinePlan(
  state: EditState,
  request: ImportPipelineRequest,
): ImportPipelinePlan {
  const { target, name, label, files, choices } = request;
  const { review, entrySource, paramsPath } = reviewOf(state, {
    target,
    name,
    paths: files.map((f) => f.path),
    files,
    label,
  });
  const offered = new Set(review.configs.map((c) => c.path));
  for (const path of choices.configs)
    if (!offered.has(path))
      throw refusal(`${path} isn't a config file this import offers.`, path);
  const ticked = [...new Set(choices.configs)].sort();
  const declare = [...new Set(choices.declare)];
  for (const param of declare) {
    const read = review.reads.find((r) => r.name === param);
    if (
      read?.kind !== "declare" ||
      !read.configs.some((c) => ticked.includes(c))
    )
      throw refusal(
        `Declaring ${param} isn't offered for the config files you ticked.`,
        target.path,
      );
  }
  const extra = declare.map((p) => {
    const row = review.reads.find((r) => r.name === p)?.row;
    return row as ParamRow;
  });
  const imported: ImportedFolderFile[] = files.map((f) =>
    f.bytes !== undefined
      ? { path: f.path, bytes: f.bytes }
      : { path: f.path, text: f.text as string },
  );
  const call = pipelineCallCommands(state, {
    target,
    source: `./${joinFolder(review.folder, review.entry)}`,
    entry: entrySource,
    names: review.names,
    extra,
    ...(paramsPath === null ? {} : { paramsPath }),
  });
  const commands: EditCommand[] = [
    { kind: "importFolder", folder: review.folder, files: imported },
    ...call.commands,
  ];
  if (ticked.length > 0 && !state.model.file(ROOT_CONFIG))
    commands.push({ kind: "createFile", path: ROOT_CONFIG });
  for (const path of ticked)
    commands.push({
      kind: "addIncludeConfig",
      path: ROOT_CONFIG,
      source: joinFolder(review.folder, path),
    });
  const binary = files.filter((f) => f.bytes !== undefined).length;
  const count = `${files.length} file${files.length === 1 ? "" : "s"}`;
  let summary = `Included pipeline ${review.names.workflow} from ${label} in ${review.folder} (${count}) and added a call to ${call.where}.${call.hint}`;
  if (ticked.length === 0) summary += " None of its config files is included.";
  else {
    summary += ` Included ${ticked.length} config file${ticked.length === 1 ? "" : "s"}`;
    summary +=
      declare.length > 0
        ? ` and declared ${declare.join(", ")} in this project's params.`
        : ".";
  }
  return {
    label: `Include pipeline ${review.names.workflow}`,
    name: review.names.workflow,
    path: review.folder,
    commands,
    node: {
      key: formatNodeKey({
        path: target.path,
        workflow: target.workflow,
        local: {
          kind: "unassigned",
          callee: review.names.workflow,
          occurrence: 1,
        },
      }),
    },
    open: null,
    summary,
    folder: review.folder,
    entry: review.entry,
    files: files.length,
    binary,
    configs: ticked.map((p) => joinFolder(review.folder, p)),
    declared: declare,
  };
}
