// The Configure form of the edit popup (F-303, UX-41): plain, clone-safe data the engine reads from a declaration and
// writes back through `UpdateDeclaration`. Rows carry `origin`, the index of the AST item they came from (null for a
// new row), so the engine keeps an untouched row's node and comments and knows how inputs moved.
import type { ConfigValueKind } from "./config.ts";
import type { WorkflowTarget } from "./edit.ts";

export type FormSection =
  | "name"
  | "description"
  | "inputs"
  | "stage"
  | "outputs"
  | "takes"
  | "emits"
  | "topics"
  | "directives"
  | "script"
  | "stub"
  | "params"
  | "steps"
  | "arguments"
  | "factory"
  | "fields"
  | "parameters"
  | "returnType"
  | "body"
  | "source"
  | "entries";

/**
 * What a form edits (F-316, UX-41): a named declaration, the params block, the output block, an include or a workflow
 * statement. Declarations, the params and output blocks and the chain and factory statements have forms.
 */
export type FormAddress =
  | {
      readonly kind: "declaration";
      readonly path: string;
      readonly name: string;
    }
  | { readonly kind: "params" | "outputs"; readonly path: string }
  | {
      readonly kind: "include";
      readonly path: string;
      readonly index: number;
    }
  | {
      readonly kind: "statement";
      readonly target: WorkflowTarget;
      readonly node: string;
    };

/** A place in the form: the section, the row in it (null for the section itself) and the part of the row. */
export interface FormField {
  readonly section: FormSection;
  readonly row: number | null;
  readonly part: string | null;
}

export interface FieldProblem {
  readonly field: FormField;
  readonly message: string;
}

/** A row the form can't model: kept as written, shown read-only ("Edit it in the Code tab"). */
export interface CodeRow {
  readonly origin: number;
  readonly kind: "code";
  readonly text: string;
}

/** One field of a record input, `name: Type` (`Type?` when nullable). */
export interface RecordInputField {
  /** The field's index in the record as read; null (or absent) for a field added in the form. */
  readonly origin?: number | null;
  readonly name: string;
  readonly type: string;
  readonly nullable: boolean;
  /** The field's `@param` tag text (F-311); absent is empty. */
  readonly description?: string;
}

/** One field of a record output, `name: value`. */
export interface RecordOutputField {
  readonly name: string;
  readonly mode: ValueMode;
  readonly value: string;
}

export type InputRow =
  | {
      readonly origin: number | null;
      /** A destructured record, `record(id: String, reads: Path)`. */
      readonly kind: "record";
      readonly fields: readonly RecordInputField[];
      readonly description: string;
    }
  | {
      readonly origin: number | null;
      readonly kind: "named";
      readonly name: string;
      /** The type without its `?`. */
      readonly type: string;
      readonly nullable: boolean;
      /** The doc comment's `@param` text for this input (UX-46, LA-50); empty for none. */
      readonly description: string;
    }
  | CodeRow;

/**
 * How a value is written (F-318, UX-41). In every mode but `expression` the row's text is the unquoted content:
 * `string` is `'text'`, `file` is `file('text')`, `files` is `files('text')`.
 */
export type ValueMode = "string" | "file" | "files" | "expression";

export interface StageRow {
  readonly origin: number | null;
  readonly directive: string;
  readonly args: string;
}

export interface OutputRow {
  readonly origin: number | null;
  /** Empty only for a sole unnamed output. */
  readonly name: string;
  /** Empty when the output has no type. */
  readonly type: string;
  readonly mode: ValueMode;
  readonly value: string;
  /** The doc comment's `@return` text for this output (UX-46, LA-50); empty for none. */
  readonly description: string;
  /** Set when the value is `record(name: value, ...)`, which the form edits field by field; `mode` and `value` are then unused. */
  readonly fields?: readonly RecordOutputField[];
}

export type TopicRow =
  | {
      readonly origin: number | null;
      readonly kind: "emit";
      readonly mode: "string" | "expression";
      readonly value: string;
      readonly topic: string;
    }
  | CodeRow;

export type DirectiveRow =
  | {
      readonly origin: number | null;
      readonly kind: "named";
      readonly name: string;
      readonly mode: "string" | "expression";
      readonly args: string;
      readonly deprecated: boolean;
      readonly known: boolean;
    }
  | CodeRow;

export interface TypedProcessForm {
  readonly kind: "typedProcess";
  readonly name: string;
  /** The doc comment's Markdown text before its first tag or `Inputs:` / `Outputs:` line. */
  readonly description: string;
  /**
   * The doc comment's tags the form has no row for, as written (a tag may span lines, joined by a newline): unknown
   * tags, tags naming no input or output, and the tags of record and tuple inputs (ADR 0072).
   */
  readonly docKept: readonly string[];
  readonly inputs: readonly InputRow[];
  readonly stage: readonly StageRow[];
  readonly outputs: readonly OutputRow[];
  readonly topics: readonly TopicRow[];
  readonly directives: readonly DirectiveRow[];
  readonly script: {
    readonly label: "script" | "exec" | "shell";
    readonly text: string;
  };
  /** Null when the process has no stub. */
  readonly stub: string | null;
  /** What the form keeps as written without a row ("when: section"). */
  readonly kept: readonly string[];
}

/** A take of a workflow: `name: Type` (typed) or `name` (legacy, `type` empty). */
export interface TakeRow {
  readonly origin: number | null;
  readonly name: string;
  /** The type as written; empty for a legacy workflow. */
  readonly type: string;
  /** The doc comment's `@param` text for this take (UX-46, LA-50); empty for none. */
  readonly description: string;
}

/** An emit of a workflow; `value` is the expression it emits, shown read-only (it is connected on the canvas). */
export type EmitRow =
  | {
      readonly origin: number | null;
      readonly kind: "named";
      readonly name: string;
      /** The type as written; empty for a legacy workflow. */
      readonly type: string;
      /** The emitted expression as written; `null` for a new emit, which is written `= null`. */
      readonly value: string | null;
      /** The doc comment's `@return` text for this emit (UX-46, LA-50); empty for none. */
      readonly description: string;
    }
  | CodeRow;

/** The Configure form of a named workflow (F-316, UX-41, UX-46, UX-51). */
export interface WorkflowForm {
  readonly kind: "workflow";
  readonly name: string;
  /** The doc comment's Markdown text before its first tag. */
  readonly description: string;
  /** The doc comment's tags the form has no row for, as written (ADR 0072). */
  readonly docKept: readonly string[];
  readonly typed: boolean;
  readonly takes: readonly TakeRow[];
  readonly emits: readonly EmitRow[];
}

/**
 * One qualifier call of a legacy process: `val(meta)`, `path(reads, stageAs: 'r*')` (F-306, UX-41). `arg` is the
 * positional argument as written (an identifier, a quoted or GString pattern, or for `each` the inner qualifier);
 * `options` the named arguments as written, joined by a comma.
 */
export interface QualifiedItem {
  readonly qualifier: string;
  readonly arg: string;
  readonly options: string;
}

/** An `input:` line of a legacy process: a qualifier with an argument, or a `tuple` of components. */
export type LegacyInputRow =
  | {
      readonly origin: number | null;
      readonly kind: "qualified";
      readonly qualifier: string;
      /** Empty for a `tuple`, whose components are in `components`, and for `stdin`. */
      readonly arg: string;
      /** The named arguments of the line as written, such as `stageAs: 'x'`. */
      readonly options: string;
      readonly components: readonly QualifiedItem[];
      /** The doc comment's `@param` text; only a line that declares one identifier has one (UX-46, LA-50). */
      readonly description: string;
    }
  | CodeRow;

/** An `output:` line of a legacy process; the named options `emit`, `optional` and `topic` have fields of their own. */
export type LegacyOutputRow =
  | {
      readonly origin: number | null;
      readonly kind: "qualified";
      readonly qualifier: string;
      readonly arg: string;
      readonly options: string;
      readonly components: readonly QualifiedItem[];
      /** The `emit:` name; empty for none (the port is `out` or its index, LA-21). */
      readonly emit: string;
      readonly optional: boolean;
      /** The `topic:` name as written; empty for none. */
      readonly topic: string;
      /** The doc comment's `@return` text for this output (UX-46, LA-50). */
      readonly description: string;
    }
  | CodeRow;

/**
 * The Configure form of a legacy process (F-306, UX-41, LA-10, LA-21): qualifier-based inputs and outputs, directives,
 * script and stub. Editing it never changes the process's style (UX-45).
 */
export interface LegacyProcessForm {
  readonly kind: "legacyProcess";
  readonly name: string;
  readonly description: string;
  /** The doc comment's tags the form has no row for, as written (ADR 0072). */
  readonly docKept: readonly string[];
  readonly inputs: readonly LegacyInputRow[];
  readonly outputs: readonly LegacyOutputRow[];
  readonly directives: readonly DirectiveRow[];
  readonly script: {
    readonly label: "script" | "exec" | "shell";
    readonly text: string;
  };
  readonly stub: string | null;
  /** What the form keeps as written without a row ("when: section"). */
  readonly kept: readonly string[];
}

/**
 * A row of the params block's form (F-305, UX-41, LA-26). `origin` is the name of the param it was read as, null for a
 * new row. In `string` mode `value` is the unquoted text; `null` is no default.
 */
export interface ParamFormRow {
  readonly origin: string | null;
  readonly name: string;
  /** The type as written, with its `?` when nullable. */
  readonly type: string;
  readonly mode: "string" | "expression";
  readonly value: string | null;
}

/** The Configure form of the typed `params` block (F-305): rows to add, edit, reorder and remove. */
export interface ParamsForm {
  readonly kind: "params";
  readonly params: readonly ParamFormRow[];
}

/** A declaration of the `output` block (F-305, LA-26). */
export interface OutputFormRow {
  readonly origin: string | null;
  readonly name: string;
  /** The type as written; empty when the output has none. */
  readonly type: string;
  /** The published path of a body that is one `path '...'` directive; empty for any other body. */
  readonly path: string;
  /** The body is something else than one `path '...'`: kept as written, so `path` is not applied. */
  readonly custom: boolean;
  /** What the entry workflow's `publish:` gives it, as written; read-only (it is connected on the canvas). Null when nothing publishes it. */
  readonly source: string | null;
}

/** The Configure form of the `output` block (F-305): rename, retype, change a path or remove; a new output is added from the palette (F-314). */
export interface OutputsForm {
  readonly kind: "outputs";
  readonly outputs: readonly OutputFormRow[];
}

/** One operator call of a chain (F-305, LA-24): `.map { it * 2 }`, `.filter(x)`. */
export type ChainStepRow =
  | {
      readonly origin: number | null;
      readonly kind: "step";
      readonly operator: string;
      /** The arguments between the parentheses as written, joined by a comma; empty for none. */
      readonly args: string;
      /** The closure written after the parentheses, without its braces; null for none. */
      readonly closure: string | null;
    }
  | CodeRow;

/** The Configure form of an operator chain (F-305, LA-24): the receiver is connected on the canvas, so it is shown read-only. */
export interface ChainForm {
  readonly kind: "chain";
  readonly receiver: string;
  readonly steps: readonly ChainStepRow[];
}

/** An argument of a channel factory (F-305, LA-25): in `string` mode `value` is the unquoted text. */
export interface FactoryArgRow {
  readonly origin: number | null;
  /** The name of a named argument; empty for a positional one. */
  readonly name: string;
  readonly mode: "string" | "expression";
  readonly value: string;
}

/** The Configure form of a channel factory call (F-305, LA-25); the namespace (`channel`) is read-only. */
export interface FactoryForm {
  readonly kind: "factory";
  readonly namespace: string;
  readonly factory: string;
  readonly args: readonly FactoryArgRow[];
}

/** A record field: `name: Type`, the type with its `?`. A field with no type reads with type "" (refused on Apply). */
export interface RecordFieldRow {
  readonly origin: number | null;
  readonly name: string;
  readonly type: string;
}

/** The Configure form of a record (F-323, UX-41, AR-21): fields to add, rename, retype, reorder and remove. */
export interface RecordForm {
  readonly kind: "record";
  readonly name: string;
  readonly fields: readonly RecordFieldRow[];
}

/** A parameter `name` or `name: Type` (type with `?`, "" for untyped); `def`, legacy-typed or defaulted parameters are code rows. */
export type FunctionParamRow =
  | {
      readonly origin: number | null;
      readonly kind: "named";
      readonly name: string;
      readonly type: string;
    }
  | CodeRow;

/** The Configure form of a function (F-323, UX-41, AR-21). */
export interface FunctionForm {
  readonly kind: "function";
  readonly name: string;
  readonly params: readonly FunctionParamRow[];
  /** The `-> Type` text, "" for none. Read-only when the function has a legacy return type (`String f()`). */
  readonly returnType: string;
  readonly legacyReturn: boolean;
  /** The body between the braces, dedented as the process script is. */
  readonly body: string;
}

export interface IncludeEntryRow {
  readonly origin: number | null;
  readonly name: string;
  /** "" for none. */
  readonly alias: string;
}

/** The Configure form of an include statement (F-323, UX-41, AR-21). */
export interface IncludeForm {
  readonly kind: "include";
  readonly source: string;
  /** A registry module reference or a `plugin/` source: the source is shown, not edited. */
  readonly sourceReadOnly: boolean;
  /** A plugin's entries can't be checked against anything, so they are shown, not edited. */
  readonly entriesReadOnly: boolean;
  readonly entries: readonly IncludeEntryRow[];
}

export type DeclarationForm =
  | TypedProcessForm
  | LegacyProcessForm
  | WorkflowForm
  | ParamsForm
  | OutputsForm
  | ChainForm
  | FactoryForm
  | RecordForm
  | FunctionForm
  | IncludeForm;

/** The name a form gives its declaration; empty for the blocks, statements and includes, which have none. */
export const formName = (form: DeclarationForm): string =>
  form.kind === "typedProcess" ||
  form.kind === "legacyProcess" ||
  form.kind === "workflow" ||
  form.kind === "record" ||
  form.kind === "function"
    ? form.name
    : "";

export interface DirectiveChoice {
  readonly name: string;
  readonly summary: string;
  readonly kind: ConfigValueKind;
  /** How a new row starts: `string` for string directives, else `expression`. */
  readonly mode: "string" | "expression";
  /** What a new row starts with; empty when the user has to enter a value. */
  readonly defaultArgs: string;
}

export interface StageChoice {
  readonly name: string;
  readonly hint: string;
}

export interface FormChoices {
  /** The operators a chain step can use: the catalogue's, minus the deprecated ones (F-305). */
  readonly operators?: readonly string[];
  /** The channel factories: the catalogue's, minus the deprecated ones (F-305). */
  readonly factories?: readonly string[];
  readonly directives: readonly DirectiveChoice[];
  /** The labels the project's processes and `withLabel:` selectors use, for a `label` directive (F-711). */
  readonly labels?: readonly string[];
  readonly stage: readonly StageChoice[];
  /** Type names to suggest for an input. */
  readonly types: readonly string[];
  /** The qualifiers a legacy process's input and output lines can use: the catalogue's, minus the deprecated ones (F-306). */
  readonly qualifiers?: {
    readonly inputs: readonly string[];
    readonly outputs: readonly string[];
  };
}
