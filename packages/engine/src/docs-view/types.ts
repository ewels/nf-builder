// What the Docs site page's preview shows (F-726, UX-80 to UX-83, ADR 0140): the descriptions nf-docs reads, where each
// comes from, and which of them the site leaves out. Plain data; whole files are read by the mounted editor.
import type { DocsTarget } from "@nf-builder/lang-core";

/** Where a field's text is written, for the code beside the preview (UX-85). */
export interface DocsSpan {
  readonly path: string;
  /** The offsets `revealCode` takes. */
  readonly range: { readonly start: number; readonly end: number };
}

export interface DocsField {
  readonly target: DocsTarget;
  readonly text: string;
  /** Its own lines or key; while it has none, the doc comment, the declaration's first line or the schema member. */
  readonly place: DocsSpan;
  readonly onSite: boolean;
  /** Why it can't be edited; null when it can. */
  readonly locked: string | null;
}

export interface DocsRow {
  readonly name: string;
  /** "" when unknown. */
  readonly type: string;
  /** Null: no tag can name this row. */
  readonly field: DocsField | null;
}

export interface DocsPlace extends DocsSpan {
  readonly line: number;
}

export interface DocsDeclaration {
  readonly kind: "process" | "workflow" | "function";
  readonly name: string | null;
  readonly place: DocsPlace;
  readonly registry: boolean;
  /** Another file declares the same kind and name: the site shows only one. */
  readonly duplicate: boolean;
  readonly meta: {
    readonly path: string;
    readonly description: string;
  } | null;
  readonly description: DocsField;
  /** Inputs, takes, function params. */
  readonly inputs: readonly DocsRow[];
  /** Outputs, emits, the function's return. */
  readonly outputs: readonly DocsRow[];
}

export interface DocsParam {
  readonly name: string;
  readonly type: string;
  readonly default: string | null;
  readonly pattern: string | null;
  readonly required: boolean;
  readonly hidden: boolean;
  readonly place: DocsPlace;
  readonly description: DocsField;
  readonly helpText: DocsField;
}

export interface DocsGroup {
  /** Null: top-level properties, "Other". */
  readonly key: string | null;
  readonly heading: string;
  readonly title: DocsField | null;
  readonly description: DocsField | null;
  readonly params: readonly DocsParam[];
}

export interface DocsView {
  readonly heading: string;
  /** Null: no readable schema. */
  readonly title: DocsField | null;
  readonly description: DocsField | null;
  /** The path nf-docs reads. */
  readonly readme: string | null;
  readonly schema: "missing" | "unreadable" | "ok";
  readonly groups: readonly DocsGroup[];
  readonly workflows: readonly DocsDeclaration[];
  readonly processes: readonly DocsDeclaration[];
  readonly functions: readonly DocsDeclaration[];
}
