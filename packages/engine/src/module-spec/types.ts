import type { Range, SpecPointer } from "@nf-builder/lang-core";

/** One input, output or topic entry of a meta.yml, or a tuple of them (`components` set, every other field null). */
export interface SpecParam {
  readonly name: string | null;
  readonly type: string | null;
  readonly description: string | null;
  readonly pattern: string | null;
  /** Where the entry is in the document, for `Document.getIn` and the form commands. */
  readonly pointer: SpecPointer;
  readonly components: readonly SpecParam[] | null;
}

/** A `tools:` entry: `- wc: {description: ..., licence: [...]}`. Only string and string-list fields are kept. */
export interface SpecToolRow {
  readonly name: string;
  readonly pointer: SpecPointer;
  readonly fields: Readonly<Record<string, string | readonly string[]>>;
}

/** A meta.yml as module spec's `fromYaml` reads it (FI-20): the v1 form and the nf-core form. */
export interface ParsedSpec {
  readonly kind: "Process" | "Workflow" | null;
  readonly name: string | null;
  readonly description: string | null;
  readonly keywords: readonly string[];
  readonly authors: readonly string[];
  readonly maintainers: readonly string[];
  readonly tools: readonly SpecToolRow[];
  readonly inputs: readonly SpecParam[];
  readonly outputs: readonly SpecParam[];
  readonly topics: readonly SpecParam[];
}

/** The YAML does not parse, or its root is not a map. */
export interface SpecProblem {
  readonly problem: { readonly message: string; readonly range: Range };
}

export interface ModuleSpecView {
  readonly path: string;
  readonly kind: "Process" | "Workflow" | null;
  readonly name: string | null;
  readonly description: string | null;
  readonly keywords: readonly string[];
  readonly authors: readonly string[];
  readonly maintainers: readonly string[];
  readonly tools: readonly SpecToolRow[];
  readonly inputs: readonly SpecParam[];
  readonly outputs: readonly SpecParam[];
  readonly topics: readonly SpecParam[];
  readonly editable: true | { readonly reason: string };
  readonly update:
    | {
        readonly available: true;
        readonly definition: string;
        /** The meta.yml's inputs and outputs differ from what the process declares (F-716). */
        readonly differs: boolean;
      }
    | { readonly available: false; readonly reason: string };
}

export interface ModuleSpecUpdatePreview {
  readonly revision: number;
  readonly before: string;
  readonly after: string;
  readonly changed: boolean;
  readonly definition: string;
}
