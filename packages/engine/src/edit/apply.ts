// Applying one command to a project model (AR-20, AR-23, AR-24, LA-13, F-111). Pure: it reads the model and returns text
// patches, their inverse and the new text of each changed file; `commit` writes a result into the model.
import type {
  CommandResult,
  DocsPublishing,
  EditCommand,
  FileText,
  PaletteDefinition,
  Scaffold,
  ScriptCatalogue,
  SourceParser,
  TextPatch,
} from "@nf-builder/lang-core";
import {
  openProject,
  type ProjectFile,
  type ProjectModel,
  type ProjectModelOptions,
} from "../model/project";
import { installedPacks } from "../packs";
import { loadParser } from "../source/parser";
import { addCall } from "./commands/add-call";
import { addDocsPublishing } from "./commands/add-docs-publishing";
import { addFactory } from "./commands/add-factory";
import { addInclude } from "./commands/add-include";
import { addIncludeConfig } from "./commands/add-include-config";
import { addStatements } from "./commands/add-statements";
import {
  addConfigBlock,
  addConfigPlugin,
  removeConfigOption,
  removeConfigPlugin,
  setConfigOption,
} from "./commands/config";
import { connect, disconnect } from "./commands/connect";
import {
  createAgent,
  createProcess,
  createWorkflow,
} from "./commands/create-definition";
import { createFile } from "./commands/create-file";
import { createFunction, createRecord } from "./commands/declarations";
import { deleteFile } from "./commands/delete-file";
import { deleteNode } from "./commands/delete-node";
import { deleteNodes } from "./commands/delete-nodes";
import { editDocs } from "./commands/edit-docs";
import { importFolder } from "./commands/import-folder";
import { insertOperator } from "./commands/insert-operator";
import { insertRegistryModule } from "./commands/insert-registry-module";
import { makeLocalCopy } from "./commands/make-local-copy";
import {
  addMetroMap,
  regenerateMetroMap,
  updateMetroMap,
} from "./commands/metro-map";
import { planMigration } from "./commands/migrate-process";
import { updateModuleSpec } from "./commands/module-spec";
import { setModuleSpecField } from "./commands/module-spec-field";
import { moveFile } from "./commands/move-file";
import { updateOutputs, updateParams } from "./commands/params-outputs";
import { renameDeclaration } from "./commands/rename";
import { replaceDeclaration } from "./commands/replace-declaration";
import { replaceFileText } from "./commands/replace-file-text";
import {
  createSamplesheet,
  linkSamplesheet,
  unlinkSamplesheet,
} from "./commands/samplesheets";
import { addEmit, addTake, withoutRow } from "./commands/take-emit";
import { updateDeclaration } from "./commands/update-declaration";
import { updateInclude } from "./commands/update-include";
import { updateRegistryModule } from "./commands/update-registry-module";
import { updateSamplesheetSchema } from "./commands/update-samplesheet-schema";
import { updateSchema } from "./commands/update-schema";
import { updateStatement } from "./commands/update-statement";
import { checkResult, registryGuard } from "./guards";
import { applyPatches, type FileContent } from "./patches";
import { EditRefusal } from "./refusal";

export interface EditState {
  readonly model: ProjectModel;
  readonly parser: SourceParser;
  readonly catalogue: ScriptCatalogue;
  readonly scaffold: Scaffold;
  readonly palette: PaletteDefinition;
  /** The pack's docs-publishing data, loaded by the service before `addDocsPublishing` is applied (F-606). */
  readonly docsPublishing?: DocsPublishing;
}

/** Opens the project with the installed pack for `version`; `trace` is passed to `openProject` (F-113). */
export async function createEditState(
  version: string,
  files: Iterable<ProjectFile>,
  options: Pick<ProjectModelOptions, "trace"> = {},
): Promise<EditState> {
  const pack = installedPacks.find((p) => p.version === version);
  if (!pack) throw new Error(`No language pack for ${version}`);
  const [model, parser, catalogue] = await Promise.all([
    openProject(version, files, options),
    loadParser(version),
    pack.loadCatalogue(),
  ]);
  return {
    model,
    parser,
    catalogue: catalogue.script,
    scaffold: pack.scaffold,
    palette: pack.palette,
  };
}

const build = (state: EditState, command: EditCommand): TextPatch[] => {
  switch (command.kind) {
    case "createProcess":
      return createProcess(state, command);
    case "createWorkflow":
      return createWorkflow(state, command);
    case "addTake":
      return addTake(state, command);
    case "addEmit":
      return addEmit(state, command);
    case "removeTake":
    case "removeEmit":
      return withoutRow(state, command);
    case "addCall":
      return addCall(state, command);
    case "addStatements":
      return addStatements(state, command);
    case "replaceFileText":
      return replaceFileText(state, command);
    case "renameDeclaration":
      return renameDeclaration(state, command);
    case "connect":
      return connect(state, command);
    case "disconnect":
      return disconnect(state, command);
    case "deleteNode":
      return deleteNode(state, command);
    case "deleteNodes":
      return deleteNodes(state, command);
    case "setConfigOption":
      return setConfigOption(state, command);
    case "removeConfigOption":
      return removeConfigOption(state, command);
    case "addConfigBlock":
      return addConfigBlock(state, command);
    case "addConfigPlugin":
      return addConfigPlugin(state, command);
    case "removeConfigPlugin":
      return removeConfigPlugin(state, command);
    case "createFile":
      return createFile(state, command);
    case "addInclude":
      return addInclude(state, command);
    case "updateDeclaration":
      return updateDeclaration(state, command);
    case "replaceDeclaration":
      return replaceDeclaration(state, command);
    case "moveFile":
      return moveFile(state, command);
    case "addFactory":
      return addFactory(state, command);
    case "createRecord":
      return createRecord(state, command);
    case "createFunction":
      return createFunction(state, command);
    case "createAgent":
      return createAgent(state, command);
    case "updateParams":
      return updateParams(state, command);
    case "updateSchema":
      return updateSchema(state, command);
    case "updateSamplesheetSchema":
      return updateSamplesheetSchema(state, command);
    case "createSamplesheet":
      return createSamplesheet(state, command);
    case "linkSamplesheet":
      return linkSamplesheet(state, command);
    case "unlinkSamplesheet":
      return unlinkSamplesheet(state, command);
    case "updateOutputs":
      return updateOutputs(state, command);
    case "deleteFile":
      return deleteFile(state, command);
    case "insertOperator":
      return insertOperator(state, command);
    case "updateStatement":
      return updateStatement(state, command);
    case "updateInclude":
      return updateInclude(state, command);
    case "migrateProcess":
      return planMigration(state, command).patches;
    case "insertRegistryModule":
      return insertRegistryModule(state, command);
    case "makeLocalCopy":
      return makeLocalCopy(state, command);
    case "setModuleSpecField":
      return setModuleSpecField(state, command);
    case "updateModuleSpec":
      return updateModuleSpec(state, command);
    case "updateRegistryModule":
      return updateRegistryModule(state, command);
    case "addDocsPublishing":
      return addDocsPublishing(state, command);
    case "addMetroMap":
      return addMetroMap(state, command);
    case "regenerateMetroMap":
      return regenerateMetroMap(state, command);
    case "updateMetroMap":
      return updateMetroMap(state, command);
    case "importFolder":
      return importFolder(state, command);
    case "addIncludeConfig":
      return addIncludeConfig(state, command);
    case "editDocs":
      return editDocs(state, command);
    default:
      throw new EditRefusal(
        "invalid",
        `Unknown command ${JSON.stringify((command as { kind?: unknown }).kind)}.`,
      );
  }
};

/** Commands that may name a binary file: they move or delete it whole. */
const WHOLE_FILE = new Set(["moveFile", "deleteFile"]);

/** Text commands refuse a path that holds a binary file (F-407, ADR 0089). */
function refuseBinary(state: EditState, command: EditCommand): void {
  if (WHOLE_FILE.has(command.kind)) return;
  const { path } = command as { path?: unknown };
  if (typeof path === "string" && state.model.isBinary(path))
    throw new EditRefusal("invalid", `${path} is a binary file.`, path);
}

/**
 * Never throws: a refusal, or an error inside a command, comes back as `ok: false`. Registry folders are read-only
 * (FI-22, ADR 0091); `registryReadOnly: false` is for the corpus tests that run the form writers over every vendored
 * module's text.
 */
export function applyCommand(
  state: EditState,
  command: EditCommand,
  options: { readonly registryReadOnly?: boolean } = {},
): CommandResult {
  try {
    refuseBinary(state, command);
    const patches = build(state, command);
    if (options.registryReadOnly !== false)
      registryGuard(state.model, patches, command);
    const result = patchResult(state.model, patches);
    // vendored bundle files are text like a raw write: they are not held to AR-24 (F-504, ADR 0088); a local copy
    // holds the same text as before (F-506)
    // (F-507: an update's edits write the new release's text over the old, so they are exempt too)
    const update = command.kind === "updateRegistryModule";
    const vendored =
      update ||
      command.kind === "insertRegistryModule" ||
      command.kind === "importFolder" ||
      command.kind === "makeLocalCopy"
        ? new Set(
            result.patches.flatMap((p) =>
              p.kind === "create" || (update && p.kind === "edit")
                ? [p.path]
                : [],
            ),
          )
        : undefined;
    checkResult(
      (p) => state.model.file(p)?.source,
      result.files,
      state.parser,
      vendored,
    );
    return result;
  } catch (error) {
    if (error instanceof EditRefusal)
      return {
        ok: false,
        code: error.code,
        message: error.message,
        path: error.path,
        problems: error.problems,
        ...(error.fields ? { fields: error.fields } : {}),
      };
    return {
      ok: false,
      code: "internal",
      message: `The edit failed unexpectedly (${error instanceof Error ? error.message : String(error)}). Nothing was changed.`,
      path: null,
      problems: [],
    };
  }
}

/** The `FileText` of a file's content: text, or bytes with a null text (F-407). */
const fileText = (path: string, content: FileContent): FileText =>
  typeof content === "string"
    ? { path, text: content }
    : { path, text: null, bytes: content };

/** Applies `patches` to the model's current texts without writing them; throws `PatchError` when they don't apply. */
export function patchResult(
  model: ProjectModel,
  patches: readonly TextPatch[],
): Extract<CommandResult, { ok: true }> {
  const current = new Map<string, FileContent>();
  for (const { path } of patches) {
    const content = model.file(path)?.source.text ?? model.bytes(path);
    if (content !== undefined) current.set(path, content);
  }
  const applied = applyPatches(current, patches);
  const files: FileText[] = patches.map((p) =>
    p.kind === "delete"
      ? { path: p.path, text: null }
      : fileText(p.path, applied.files.get(p.path) as FileContent),
  );
  return { ok: true, patches, inverse: applied.inverse, files };
}

/** Writes an accepted result into the model; returns the files the model recomputed, sorted. */
export function commit(
  state: EditState,
  result: { readonly files: readonly FileText[] },
): readonly string[] {
  const touched = new Set<string>();
  for (const file of result.files) {
    if (file.text === null && !file.bytes) continue;
    const change =
      file.text === null
        ? state.model.setBinary(file.path, file.bytes as Uint8Array)
        : state.model.setFile(file.path, file.text);
    for (const p of change.remodelled) touched.add(p);
  }
  for (const file of result.files) {
    if (file.text !== null || file.bytes) continue;
    for (const p of state.model.deleteFile(file.path).remodelled)
      touched.add(p);
  }
  return [...touched].sort();
}

/**
 * Applies patch lists in order to copies of the model's current texts, without writing them (F-209). Returns the final
 * text of each touched path, null when deleted; a path absent before and after is omitted. Throws `PatchError` before
 * anything is written. A step of several commands is a sequence because one list may patch a path only once.
 */
export function patchSequence(
  model: ProjectModel,
  lists: readonly (readonly TextPatch[])[],
): readonly FileText[] {
  const working = new Map<string, FileContent | null>();
  const contentOf = (path: string): FileContent | null | undefined =>
    working.has(path)
      ? working.get(path)
      : (model.file(path)?.source.text ?? model.bytes(path));
  for (const list of lists) {
    const current = new Map<string, FileContent>();
    for (const { path } of list) {
      const content = contentOf(path);
      if (content !== null && content !== undefined) current.set(path, content);
    }
    const applied = applyPatches(current, list);
    for (const { path } of list)
      working.set(path, applied.files.get(path) ?? null);
  }
  const files: FileText[] = [];
  for (const [path, content] of working)
    if (content !== null) files.push(fileText(path, content));
    else if (model.file(path) !== undefined || model.isBinary(path))
      files.push({ path, text: null });
  return files;
}
