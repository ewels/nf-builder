// Edit commands (AR-20, AR-21, F-111): plain, clone-safe data. The engine applies them to a project model and returns
// text patches plus their inverse (AR-23). Nothing here depends on a language pack version.
import type { ParseProblem } from "./ast/parse-result.ts";
import type {
  DeclarationForm,
  FieldProblem,
  FormAddress,
  IncludeForm,
} from "./declaration-form.ts";
import type { PortRef } from "./projection.ts";
import type { SnapshotFile } from "./registry-snapshot.ts";
import type { SamplesheetForm, SchemaForm } from "./schema-form.ts";

/** A workflow to edit: `workflow` is its name, or null for the unnamed entry workflow. */
export interface WorkflowTarget {
  readonly path: string;
  readonly workflow: string | null;
}

/** Create `modules/local/<name>/main.nf` with a typed process and include it from `caller` (LA-12). */
export interface CreateProcess {
  readonly kind: "createProcess";
  readonly name: string;
  readonly caller: string;
  /** `exec` writes a process with an `exec:` section and no script (F-314); absent or `script` is the usual one. */
  readonly variant?: "script" | "exec";
}

/** Create `subworkflows/local/<name>/main.nf` with a named workflow and include it from `caller` (LA-12). */
export interface CreateWorkflow {
  readonly kind: "createWorkflow";
  readonly name: string;
  readonly caller: string;
}

/**
 * Append a take to a named workflow (F-307, UX-51). `type` is the type text of a typed workflow (`Channel<Path>`) and
 * null for a legacy one. Call sites are not edited: the projection gives each call the new, unfed input port.
 */
export interface AddTake {
  readonly kind: "addTake";
  readonly target: WorkflowTarget;
  readonly name: string;
  readonly type: string | null;
}

/**
 * Append an emit to a named workflow (F-307, UX-51), with `null` as its value until it is connected. `type` is as in
 * `AddTake`.
 */
export interface AddEmit {
  readonly kind: "addEmit";
  readonly target: WorkflowTarget;
  readonly name: string;
  readonly type: string | null;
}

/**
 * Remove a take of a named workflow (F-316, UX-51), dropping the matching argument at every call site. Refused when the
 * workflow still reads it, or a call is piped. The same edit as removing the row in the Configure form.
 */
export interface RemoveTake {
  readonly kind: "removeTake";
  readonly target: WorkflowTarget;
  readonly name: string;
}

/**
 * Remove an emit of a named workflow (F-316, UX-51). Refused when a caller reads it by name; a workflow left with one
 * emit is then read directly, so typed readers of the one that stays are rewritten (ADR 0068).
 */
export interface RemoveEmit {
  readonly kind: "removeEmit";
  readonly target: WorkflowTarget;
  readonly name: string;
}

/** Append a bare call of `callee` to the target workflow's `main`. */
export interface AddCall {
  readonly kind: "addCall";
  readonly target: WorkflowTarget;
  readonly callee: string;
  /** The text between the call's parentheses (F-314); it must parse under the file's feature flags. Absent: none. */
  readonly arguments?: string;
}

/**
 * Append statements, as source text, to the target workflow's `main` (F-315, AR-21). The text must parse as the `main:`
 * statements of a workflow under the file's feature flags; the command resolves no names.
 */
export interface AddStatements {
  readonly kind: "addStatements";
  readonly target: WorkflowTarget;
  readonly text: string;
}

/** Feed the `from` output port into the `to` input port (UX-25). Both are projection ports of the target workflow. */
export interface Connect {
  readonly kind: "connect";
  readonly target: WorkflowTarget;
  readonly from: PortRef;
  readonly to: PortRef;
}

/** Remove the argument that feeds an input port. */
export interface Disconnect {
  readonly kind: "disconnect";
  readonly target: WorkflowTarget;
  readonly port: PortRef;
}

/** Remove a node's statement, or clear the argument a nested node is. */
export interface DeleteNode {
  readonly kind: "deleteNode";
  readonly target: WorkflowTarget;
  /** A projection node id. */
  readonly node: string;
}

/**
 * Remove the statements of several nodes in one command (F-310, UX-26, AR-23), clearing the arguments they fed and
 * turning an assignment nothing reads any more into a bare call.
 */
export interface DeleteNodes {
  readonly kind: "deleteNodes";
  readonly target: WorkflowTarget;
  /** Projection node ids of the target workflow. */
  readonly nodes: readonly string[];
}

/** Rename a declaration, its references and the include entries that name it. */
export interface RenameDeclaration {
  readonly kind: "renameDeclaration";
  readonly path: string;
  readonly name: string;
  readonly newName: string;
}

/**
 * Replace a declaration's parts with the Configure form's rows (F-303, F-323, UX-44). The declaration is a process, a
 * named workflow, a record or a function. Rows whose fields are unchanged keep their text and comments; the form's `name`
 * is not applied (a rename is `RenameDeclaration`, in the same group).
 */
export interface UpdateDeclaration {
  readonly kind: "updateDeclaration";
  readonly path: string;
  /** The declaration as it is now named. */
  readonly name: string;
  readonly form: DeclarationForm;
}

/** Rewrite the include at `index` (among the file's includes) from its form (F-323, AR-21). */
export interface UpdateInclude {
  readonly kind: "updateInclude";
  readonly path: string;
  readonly index: number;
  readonly form: IncludeForm;
}

/**
 * Replace one declaration's text, doc comment included, with text the user wrote in the popup's Code tab (F-304, UX-43,
 * UX-44). The text is applied as written, not reprinted; it must parse alone as one declaration of the same name and kind.
 */
export interface ReplaceDeclaration {
  readonly kind: "replaceDeclaration";
  /** What the text replaces; a declaration is addressed by the name it has now (F-316). */
  readonly at: FormAddress;
  readonly text: string;
}

/** Replace a file's whole text (the Code tab). */
export interface ReplaceFileText {
  readonly kind: "replaceFileText";
  readonly path: string;
  readonly text: string;
}

/**
 * Rewrite the root `nextflow_schema.json` to match `form` (F-602, FI-10, FI-11): entries are matched by `origin`, and
 * only what changed is spliced, so unchanged entries and keys the builder doesn't know keep their bytes. A missing file
 * is created. Renaming an entry whose origin is a param of the entry script's params block also renames that param, its
 * reads and its config assignments.
 */
export interface UpdateSchema {
  readonly kind: "updateSchema";
  readonly path: string;
  readonly form: SchemaForm;
}

/**
 * Rewrite the samplesheet schema at `path` (F-603, FI-13) to match `form`, the columns of `items.properties`. Only what
 * changed is spliced; `items.required` follows each column's `required`; keys the form doesn't know (`meta`, `unique`
 * and the like) keep their bytes. Renaming a column leaves the record that matches the schema alone.
 */
export interface UpdateSamplesheetSchema {
  readonly kind: "updateSamplesheetSchema";
  readonly path: string;
  readonly form: SamplesheetForm;
}

/** Writes a new samplesheet schema at `path` (from the param's record, or blank) and links it to `param`, creating `nextflow_schema.json` when there is none; a param that already names the missing `path` only gets the file (F-721, FI-13). */
export interface CreateSamplesheet {
  readonly kind: "createSamplesheet";
  readonly param: string;
  readonly path: string;
  readonly columns: "record" | "blank";
}

/** Sets the `schema` key of `param`'s entry to the file at `path`; no other byte of the entry changes (F-721, FI-13). */
export interface LinkSamplesheet {
  readonly kind: "linkSamplesheet";
  readonly param: string;
  readonly path: string;
  /** The param that links `path` now: its `schema` key is removed in the same step. */
  readonly from?: string;
}

/** Removes the `schema` key of `param`'s entry; the file stays (F-721, FI-13). */
export interface UnlinkSamplesheet {
  readonly kind: "unlinkSamplesheet";
  readonly param: string;
}

/** Adds the docs files a project lacks and the Settings → Pages section to README.md; never overwrites (F-606, FI-43). */
export interface AddDocsPublishing {
  readonly kind: "addDocsPublishing";
}

/** Writes assets/metro_map.mmd from the entry workflow, sets `manifest.diagram` (and `manifest.name` for a new `title`) and embeds the SVG in README.md unless `readme` is false; refused when the map exists (F-607, FI-50, FI-53). */
export interface AddMetroMap {
  readonly kind: "addMetroMap";
  /** The map's title; when it differs from `manifest.name` (or there is none), `manifest.name` is set to it too, in the same step (F-712, FI-50). */
  readonly title?: string;
  /** False leaves README.md alone; true or not given embeds the SVG as before (F-712, FI-54). */
  readonly readme?: boolean;
}

/** Replaces assets/metro_map.mmd with the map generated from the entry workflow, discarding a hand edit (F-607, FI-52). */
export interface RegenerateMetroMap {
  readonly kind: "regenerateMetroMap";
  /** Also removes a docs/images/metro_map.svg that nf-builder didn't draw, so that it can draw there (F-724, FI-52). */
  readonly replaceSvg?: boolean;
}

export type MetroStyle = "nfcore" | "seqera";
export type MetroLegend =
  | "bottom"
  | "bl"
  | "br"
  | "tl"
  | "tr"
  | "right"
  | "none";

/** Change the settings of the metro map the builder made (F-723, FI-50); they survive regeneration. */
export interface UpdateMetroMap {
  readonly kind: "updateMetroMap";
  /** Written to `manifest.name`. */
  readonly title?: string;
  readonly style?: MetroStyle;
  readonly legend?: MetroLegend;
  /** A null or empty name restores the automatic one. */
  readonly line?: {
    readonly id: string;
    readonly name?: string | null;
    readonly colour?: string;
  };
}

/** A process selector as the form addresses it (F-601, FI-06): `withLabel: big_mem`. */
export interface ConfigSelectorRef {
  readonly kind: "withName" | "withLabel";
  readonly pattern: string;
}

/** Where in a config file an option lives: the top level or a profile, and the process selector inside it (F-601). */
export interface ConfigContext {
  readonly profile: string | null;
  readonly selector: ConfigSelectorRef | null;
}

export type MemoryUnitName =
  | "B"
  | "KB"
  | "MB"
  | "GB"
  | "TB"
  | "PB"
  | "EB"
  | "ZB";
export type DurationUnitName = "ms" | "s" | "min" | "h" | "d";

/** A config value a form can write (F-601, FI-02), as the kinds of the plan's 2.4 table. */
export type ConfigValue =
  | { readonly kind: "string"; readonly value: string }
  | { readonly kind: "boolean"; readonly value: boolean }
  | { readonly kind: "integer"; readonly value: number }
  | { readonly kind: "decimal"; readonly text: string }
  | {
      readonly kind: "memory";
      readonly amount: number;
      readonly unit: MemoryUnitName;
    }
  | {
      readonly kind: "duration";
      readonly amount: number;
      readonly unit: DurationUnitName;
    }
  | { readonly kind: "stringList"; readonly values: readonly string[] }
  | {
      readonly kind: "map";
      readonly entries: readonly {
        readonly key: string;
        readonly value: ConfigValue;
      }[];
    };

/** Set a config option (F-601, FI-02): replaces its value where it is set, else places a new statement (plan 2.6). `option` is the full option path as the validator names it, also inside a selector. */
export interface SetConfigOption {
  readonly kind: "setConfigOption";
  readonly path: string;
  readonly context: ConfigContext;
  readonly option: readonly string[];
  readonly value: ConfigValue;
}

/** Remove every statement that sets an option in a context, with the comments attached to them. */
export interface RemoveConfigOption {
  readonly kind: "removeConfigOption";
  readonly path: string;
  readonly context: ConfigContext;
  readonly option: readonly string[];
}

/** Ensures the blocks exist: `scope` within the context, or the profile or selector block itself when `scope` is empty. */
export interface AddConfigBlock {
  readonly kind: "addConfigBlock";
  readonly path: string;
  readonly context: ConfigContext;
  readonly scope: readonly string[];
}

/** Add `id '<id>'` to the `plugins` block, which is created when there is none. */
export interface AddConfigPlugin {
  readonly kind: "addConfigPlugin";
  readonly path: string;
  readonly id: string;
}

export interface RemoveConfigPlugin {
  readonly kind: "removeConfigPlugin";
  readonly path: string;
  readonly id: string;
}

/** Create a file (UX-16): empty unless `text` is given (F-310, a pasted module); a new folder is its `.gitkeep`. */
export interface CreateFile {
  readonly kind: "createFile";
  readonly path: string;
  readonly text?: string;
}

/**
 * Add `include { name as alias } from 'source'` to the script `caller` (F-310, AR-21). `source` is as written in the
 * include, relative to `caller`; `alias` is null to include the name as it is.
 */
export interface AddInclude {
  readonly kind: "addInclude";
  readonly caller: string;
  readonly name: string;
  readonly alias: string | null;
  readonly source: string;
  /** With `name: "workflow"`: also include the pipeline's params block under this alias (F-414, ADR 0128). */
  readonly paramsAlias?: string;
}

/**
 * Append `includeConfig '<source>'` to the config file `path` as a top-level statement, after the last one (F-414, AR-21,
 * ADR 0128). `source` is relative to `path`'s folder and must name a config file of the project. Refused when `path`
 * already includes that file.
 */
export interface AddIncludeConfig {
  readonly kind: "addIncludeConfig";
  readonly path: string;
  readonly source: string;
}

/** One file of an imported folder: text, or bytes for a binary file (F-414, ADR 0128). */
export type ImportedFolderFile =
  | {
      readonly path: string;
      readonly text: string;
      readonly bytes?: undefined;
    }
  | {
      readonly path: string;
      readonly text?: undefined;
      readonly bytes: Uint8Array;
    };

/** Create every file of an imported folder at once (F-414, IO-23, ADR 0128); exempt from AR-24 and LA-13; the inverse deletes them. */
export interface ImportFolder {
  readonly kind: "importFolder";
  readonly folder: string;
  readonly files: readonly ImportedFolderFile[];
}

/** A registry bundle's text files for `InsertRegistryModule`, with the bundles it requires (F-504, IO-32). */
export interface BundleFiles {
  readonly name: string;
  readonly version: string;
  readonly files: readonly SnapshotFile[];
  readonly requires: readonly BundleFiles[];
}

/**
 * Vendor a registry module into the project and include it in the script `caller` (F-504, IO-32, AR-21): the bundle's
 * files go to `modules/<module>/` (under the caller's own directory when it lies in a `modules/` directory), each
 * required bundle nested under `modules/<name>/` of that folder, and `include { component } from '<module>'` is added,
 * as `component as alias` when `alias` is set. `bundle` is null when the folder is already present: it is reused, never
 * overwritten, and only the include is added. It adds no call.
 */
export interface InsertRegistryModule {
  readonly kind: "insertRegistryModule";
  readonly caller: string;
  readonly module: string;
  readonly component: string;
  readonly alias: string | null;
  readonly bundle: BundleFiles | null;
}

/**
 * Make a local copy of a registry module folder (F-506, FI-22, ADR 0091): every file moves to the matching folder under
 * `local` (`modules/local/<name>`, or `subworkflows/local/<name>`), apart from the top `.module-info`; includes that
 * named the folder, by registry reference or by path, now name the copy; nested required modules keep resolving.
 */
export interface MakeLocalCopy {
  readonly kind: "makeLocalCopy";
  /** The registry folder, such as `modules/nf-core/fastqc`. */
  readonly folder: string;
}

/**
 * Replace an unmodified, tracked registry folder with a fresh install of `bundle` (F-507, UX-32, IO-32, ADR 0094):
 * files in both releases are edited, files only in the old folder deleted and new ones created, nested required
 * modules and every `.module-info` included. Nothing outside the folder changes. Refused for a folder that is modified,
 * untracked, nested in another registry folder, already at `bundle`'s release, or whose new `main.nf` no longer defines
 * a name another file includes from it.
 */
export interface UpdateRegistryModule {
  readonly kind: "updateRegistryModule";
  /** The registry folder, such as `modules/nf-core/fastqc`. */
  readonly folder: string;
  /** The release to install, pinned requires resolved (the page fetches it from the snapshot). */
  readonly bundle: BundleFiles;
}

/**
 * Move a file, or every file under a folder, to `newPath` (F-303, LA-12). Include sources that name a moved script are
 * rewritten in the includers and in the moved scripts themselves.
 */
export interface MoveFile {
  readonly kind: "moveFile";
  readonly path: string;
  readonly newPath: string;
}

/**
 * Append a bare `channel.<factory>(<insert>)` statement to the target workflow's `main` (F-314, UX-15). `factory` names a
 * palette factory of the pack, which supplies the argument text.
 */
export interface AddFactory {
  readonly kind: "addFactory";
  readonly target: WorkflowTarget;
  readonly factory: string;
}

/** Add a record with one field, or an enum with one constant, to the script `path` (F-314, UX-12). */
export interface CreateRecord {
  readonly kind: "createRecord";
  readonly path: string;
  readonly name: string;
  readonly type: "record" | "enum";
}

/** Add a function with an empty body to the script `path` (F-314, UX-12). */
export interface CreateFunction {
  readonly kind: "createFunction";
  readonly path: string;
  readonly name: string;
}

/** One row of a script's `params` block. `origin` is the name of the param it was read as, null for a new row. */
export interface ParamRow {
  readonly origin: string | null;
  readonly name: string;
  readonly type: string;
  /** The default as source text; null for none. */
  readonly value: string | null;
}

/**
 * Replace the `params` block of the script `path` with these rows (F-314, F-305, UX-12, UX-41), creating the block after
 * the includes when there is none. A row with an `origin` that is unchanged keeps its bytes and comments; a changed one
 * is rewritten in place, a renamed one also renames the `params.<name>` reads in every script, a row that is missing is
 * removed (refused while a script still reads it), and the order is the rows' order. No rows removes the block. The
 * schema and config files are left alone (ADR 0084).
 */
export interface UpdateParams {
  readonly kind: "updateParams";
  readonly path: string;
  readonly params: readonly ParamRow[];
}

/** One declaration of a script's `output` block. `origin` is the name it was read as, null for a new row. */
export interface OutputDeclRow {
  readonly origin: string | null;
  readonly name: string;
  readonly type: string | null;
  /** The published path (`path '...'`). */
  readonly path: string;
}

/**
 * Replace the `output` block of the script `path` with these rows (F-314, F-305, UX-12, UX-41, LA-40) and publish each new
 * one from the entry workflow, creating the block after the entry workflow and the `publish:` section when missing. An
 * entry workflow with no `main:` statements gets `<name> = channel.empty()` in `main:` and publishes it, because
 * Nextflow needs a statement before `publish:`; otherwise a new output publishes `null`. An existing row may be
 * renamed (its `publish:` entry follows), retyped, given another path or removed (its entry goes; removing the last
 * output removes the block and `publish:` together).
 */
export interface UpdateOutputs {
  readonly kind: "updateOutputs";
  readonly path: string;
  readonly outputs: readonly OutputDeclRow[];
}

/**
 * Replace what the Configure form of a workflow statement edits (F-305, UX-41, LA-24, LA-25): the operator steps of a
 * chain node or the factory and arguments of a factory node. `node` is a projection node id of the target workflow.
 * Steps and arguments that are unchanged keep their text; the receiver and the assigned variable are not edited.
 */
export interface UpdateStatement {
  readonly kind: "updateStatement";
  readonly target: WorkflowTarget;
  readonly node: string;
  readonly form: DeclarationForm;
}

/**
 * Migrate the legacy process `name` of `path` to typed (F-322, UX-45, LA-14): its `input:` and `output:` lines become typed
 * ones with the given type of each declared input name, the file gains `nextflow.enable.types = true`, and the readers of
 * its outputs follow. Refused unless the migration is available (see `migrationBlock` in the engine).
 */
export interface MigrateProcess {
  readonly kind: "migrateProcess";
  readonly path: string;
  readonly name: string;
  readonly types: readonly {
    readonly name: string;
    readonly type: string;
  }[];
}

/** Create `modules/local/<name>/main.nf` with an agent and include it from `caller` (F-314, LA-12). It adds no call. */
export interface CreateAgent {
  readonly kind: "createAgent";
  readonly name: string;
  readonly caller: string;
}

/**
 * Delete a file, or every file under a folder (F-313, UX-16). Includes that point at a deleted file are left as they
 * are: they report `include-target`. The inverse recreates the files byte for byte.
 */
export interface DeleteFile {
  readonly kind: "deleteFile";
  readonly path: string;
}

/**
 * Insert an operator into the edge that feeds the input port `to` (F-308, UX-15, ADR 0008): the argument `E` that port
 * reads becomes `E.<operator><text>`, so an edge into a chain's receiver prepends and an edge out of an inline chain
 * appends, and the chain stays one node. `operator` is a palette operator, which supplies the text, or a name the script
 * includes from a plugin, which is written with no arguments. Assignments are not touched.
 */
export interface InsertOperator {
  readonly kind: "insertOperator";
  readonly target: WorkflowTarget;
  readonly to: PortRef;
  readonly operator: string;
}

/** A position in a parsed meta.yml: mapping keys and sequence indexes from the root. */
export type SpecPointer = readonly (string | number)[];
/** A JSON value, what a meta.yml field holds. */
export type SpecJson =
  | string
  | number
  | boolean
  | null
  | readonly SpecJson[]
  | { readonly [key: string]: SpecJson };

/** Set (or with `value` undefined, remove) one form-editable field of a module's meta.yml (FI-20). */
export interface SetModuleSpecField {
  readonly kind: "setModuleSpecField";
  readonly path: string;
  readonly field: SpecPointer;
  readonly value: SpecJson | undefined;
}

/** Regenerate `input`, `output` and `topics` of a meta.yml from the sibling main.nf, leaving every other byte (FI-21). */
export interface UpdateModuleSpec {
  readonly kind: "updateModuleSpec";
  readonly path: string;
}

/** What a description edited in the Docs site page belongs to (F-726, FI-45). */
export type DocsTarget =
  | { readonly kind: "schema"; readonly field: "title" | "description" }
  | {
      readonly kind: "group";
      readonly key: string;
      readonly field: "title" | "description";
    }
  | {
      readonly kind: "param";
      readonly group: string | null;
      readonly name: string;
      readonly field: "description" | "helpText";
    }
  | {
      readonly kind: "declaration";
      readonly path: string;
      readonly declaration: "process" | "workflow" | "function";
      /** Null: the entry workflow. */
      readonly name: string | null;
      readonly field:
        | { readonly kind: "description" }
        | { readonly kind: "param"; readonly name: string }
        | { readonly kind: "return"; readonly name: string | null };
    };

/** Sets one description in the schema or in a doc comment (F-726, AR-21, ADR 0139). */
export interface EditDocs {
  readonly kind: "editDocs";
  readonly target: DocsTarget;
  readonly text: string;
}

export type EditCommand =
  | CreateProcess
  | AddCall
  | AddStatements
  | Connect
  | Disconnect
  | DeleteNode
  | DeleteNodes
  | RenameDeclaration
  | ReplaceFileText
  | SetConfigOption
  | RemoveConfigOption
  | AddConfigBlock
  | AddConfigPlugin
  | RemoveConfigPlugin
  | CreateFile
  | CreateWorkflow
  | AddInclude
  | UpdateDeclaration
  | ReplaceDeclaration
  | MoveFile
  | AddTake
  | AddEmit
  | AddFactory
  | CreateRecord
  | CreateFunction
  | UpdateParams
  | UpdateSchema
  | UpdateSamplesheetSchema
  | CreateSamplesheet
  | LinkSamplesheet
  | UnlinkSamplesheet
  | UpdateOutputs
  | CreateAgent
  | DeleteFile
  | RemoveTake
  | RemoveEmit
  | InsertOperator
  | UpdateStatement
  | UpdateInclude
  | MigrateProcess
  | SetModuleSpecField
  | UpdateModuleSpec
  | InsertRegistryModule
  | MakeLocalCopy
  | UpdateRegistryModule
  | AddDocsPublishing
  | AddMetroMap
  | RegenerateMetroMap
  | UpdateMetroMap
  | ImportFolder
  | AddIncludeConfig
  | EditDocs;

export const EDIT_COMMAND_KINDS = [
  "createProcess",
  "addCall",
  "addStatements",
  "connect",
  "disconnect",
  "deleteNode",
  "deleteNodes",
  "renameDeclaration",
  "replaceFileText",
  "setConfigOption",
  "removeConfigOption",
  "addConfigBlock",
  "addConfigPlugin",
  "removeConfigPlugin",
  "createFile",
  "createWorkflow",
  "addInclude",
  "updateDeclaration",
  "replaceDeclaration",
  "moveFile",
  "addTake",
  "addEmit",
  "addFactory",
  "createRecord",
  "createFunction",
  "updateParams",
  "updateSchema",
  "updateSamplesheetSchema",
  "createSamplesheet",
  "linkSamplesheet",
  "unlinkSamplesheet",
  "updateOutputs",
  "createAgent",
  "deleteFile",
  "removeTake",
  "removeEmit",
  "insertOperator",
  "updateStatement",
  "updateInclude",
  "migrateProcess",
  "setModuleSpecField",
  "updateModuleSpec",
  "insertRegistryModule",
  "makeLocalCopy",
  "updateRegistryModule",
  "addDocsPublishing",
  "addMetroMap",
  "regenerateMetroMap",
  "updateMetroMap",
  "importFolder",
  "addIncludeConfig",
  "editDocs",
] as const satisfies readonly EditCommand["kind"][];

/** Replace `text.slice(start, end)`: UTF-16 offsets into the file as it was before the patch. */
export interface TextEdit {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

/** One change to one file; a list holds at most one patch per path. `edit`s are sorted and do not overlap. */
export type TextPatch =
  | {
      readonly kind: "edit";
      readonly path: string;
      readonly edits: readonly TextEdit[];
    }
  | {
      readonly kind: "create";
      readonly path: string;
      readonly text: string;
      readonly bytes?: undefined;
    }
  /** Creates a binary file, such as the undo of deleting one (F-407, ADR 0089). */
  | {
      readonly kind: "create";
      readonly path: string;
      readonly text?: undefined;
      readonly bytes: Uint8Array;
    }
  | { readonly kind: "delete"; readonly path: string };

/**
 * A file's text after a command; null when the command deletes it. A binary file that a command or an undo writes
 * has `bytes` and a null `text` (F-407, ADR 0089): null `text` without `bytes` or `binary` is a delete.
 */
export interface FileText {
  readonly path: string;
  readonly text: string | null;
  readonly bytes?: Uint8Array;
  /** Set instead of `bytes` on results that cross to the page: the file is binary and its bytes stay in the worker. */
  readonly binary?: true;
}

export type RefusalCode =
  | "not-found"
  | "invalid"
  | "does-not-parse"
  | "mixed-definitions"
  | "registry-read-only"
  | "internal";

export type CommandResult =
  | {
      readonly ok: true;
      readonly patches: readonly TextPatch[];
      /** Applying these restores the exact previous bytes (AR-23). */
      readonly inverse: readonly TextPatch[];
      /** The changed and created files' new text, and deleted ones with null. */
      readonly files: readonly FileText[];
    }
  | {
      readonly ok: false;
      readonly code: RefusalCode;
      /** What was refused and what to do about it. */
      readonly message: string;
      readonly path: string | null;
      /** The new parse problems, for `does-not-parse` and `mixed-definitions`. */
      readonly problems: readonly ParseProblem[];
      /** The form fields a refused `UpdateDeclaration` is about, for the popup to mark. */
      readonly fields?: readonly FieldProblem[];
    };

/** Version-specific text a pack provides for new files (LA-02). */
export interface Scaffold {
  /** A new typed process in its own script (LA-12). `name` is a valid identifier. */
  process(name: string): string;
  /** A new named workflow in its own script (LA-12). `name` is a valid identifier. */
  workflow(name: string): string;
  /** A new typed process with an `exec:` section, in its own script (F-314, LA-12). */
  execProcess(name: string): string;
  /** A new agent in its own script (F-314, LA-12). */
  agent(name: string): string;
  /** A record type with one field, as a declaration to insert into a script (F-314). */
  record(name: string): string;
  /** An enum type with one constant, as a declaration to insert into a script (F-314). */
  enumType(name: string): string;
  /** A function with an empty body, as a declaration to insert into a script (F-314). */
  func(name: string): string;
}
