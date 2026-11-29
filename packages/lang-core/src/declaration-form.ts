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
  | "takes"
  | "emits";

/**
 * What a form edits (F-316, UX-41): a named declaration, the params block, the output block, an include or a workflow
 * statement. Only declarations have forms so far.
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

export type InputRow =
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

/** F-305 extends this union. */
export type DeclarationForm =
  | TypedProcessForm
  | LegacyProcessForm
  | WorkflowForm;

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
  readonly directives: readonly DirectiveChoice[];
  readonly stage: readonly StageChoice[];
  /** Type names to suggest for an input. */
  readonly types: readonly string[];
  /** The qualifiers a legacy process's input and output lines can use: the catalogue's, minus the deprecated ones (F-306). */
  readonly qualifiers?: {
    readonly inputs: readonly string[];
    readonly outputs: readonly string[];
  };
}
