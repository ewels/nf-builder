// What-if diagnostics of the Code tab's unapplied draft (F-321, UX-43, UX-44, ADR 0082). The draft is applied to a fork
// of the project model, as Apply would apply it (a rename to the text's name, then ReplaceDeclaration), and the fork is
// diagnosed with the pack's lints. Read-only: the live model, revision and history are never touched.
import type {
  Catalogue,
  Diagnostic,
  DiagnosticSeverity,
  FormAddress,
  PackLints,
  TextPatch,
} from "@nf-builder/lang-core";
import { applyCommand, commit, type EditState } from "../edit/apply";
import { declarationCalls } from "../edit/call-sites";
import { EditRefusal } from "../edit/refusal";
import type { RegistryFolder } from "../files/types";
import { formAt } from "../form/read-form";
import { createProjector, type ProjectorOptions } from "../projection/project";
import { createDiagnoser, type Diagnoser } from "./diagnose";
import { positionAt } from "./ranges";

export interface DraftCallProblem {
  readonly path: string;
  /** 1-based, in the file as the draft would leave it. */
  readonly line: number;
  readonly column: number;
  readonly severity: DiagnosticSeverity;
  readonly code: string;
  readonly message: string;
}

export interface DraftLints {
  /** The diagnostics inside the draft, ranges relative to the draft text; hints included. */
  readonly draft: readonly Diagnostic[];
  /** Errors and warnings the draft would add to top-level items that call the declaration. */
  readonly calls: readonly DraftCallProblem[];
  /** Why Apply would refuse the draft; null when it would apply. */
  readonly refused: string | null;
}

export interface DraftLintsOptions {
  /** The live state; it is not changed. */
  readonly state: EditState;
  readonly catalogue: Catalogue;
  readonly lints: PackLints;
  readonly registry: readonly RegistryFolder[];
  readonly legacyOperators?: ProjectorOptions["legacyOperators"];
  /** The live diagnoser, to tell problems the draft adds from those the project had. */
  readonly baseline: Diagnoser;
  readonly at: FormAddress;
  /** The name the text gives its declaration; "" for a statement or a block. */
  readonly name: string;
  readonly text: string;
}

const NONE: DraftLints = { draft: [], calls: [], refused: null };

const pathOf = (at: FormAddress): string =>
  at.kind === "statement" ? at.target.path : at.path;

export function draftLints(options: DraftLintsOptions): DraftLints {
  const { state, at, name, text } = options;
  const path = pathOf(at);
  const model = state.model.fork();
  const scratch: EditState = { ...state, model };

  let target = at;
  const oldName = at.kind === "declaration" ? at.name : "";
  const renamed = at.kind === "declaration" && name !== "" && name !== oldName;
  if (at.kind === "declaration" && renamed) {
    const rename = applyCommand(scratch, {
      kind: "renameDeclaration",
      path,
      name: oldName,
      newName: name,
    });
    if (!rename.ok) return { ...NONE, refused: rename.message };
    commit(scratch, rename);
    target = { kind: "declaration", path, name };
  }
  const found = formAt(scratch, target);
  if (found instanceof EditRefusal) return { ...NONE, refused: found.message };
  const before = found.source;
  const replace = applyCommand(scratch, {
    kind: "replaceDeclaration",
    at: target,
    text,
  });
  if (!replace.ok) return { ...NONE, refused: replace.message };
  const span = newSpan(replace.patches, path, before.start);
  // the same text: nothing changes and there is nothing to check
  if (span === null && !renamed) return NONE;
  commit(scratch, replace);

  const projector = createProjector(model, state.catalogue, {
    legacyOperators: options.legacyOperators,
  });
  const diagnoser = createDiagnoser({
    model,
    projector,
    catalogue: options.catalogue,
    lints: options.lints,
    registry: options.registry,
  });

  const fileText = model.file(path)?.source.text ?? "";
  const inside = span ?? { start: before.start, end: before.end };
  const draftText = fileText.slice(inside.start, inside.end);
  const draft = diagnoser
    .file(path)
    .filter((d) => d.range.start >= inside.start && d.range.end <= inside.end)
    .map((d) => rebase(d, draftText, inside.start));

  const calls = at.kind === "declaration" ? callProblems() : [];
  return { draft, calls, refused: null };

  function callProblems(): DraftCallProblem[] {
    // item index per file: a replacement keeps the file's items, so indexes match the live files
    const items = new Map<string, Set<number>>();
    for (const site of declarationCalls(model, path, name || oldName)) {
      const body = model.file(site.path)?.source;
      const index =
        body?.language === "nextflow" && body.ast
          ? body.ast.body.indexOf(site.item as never)
          : -1;
      if (index < 0) continue;
      const set = items.get(site.path) ?? new Set<number>();
      set.add(index);
      items.set(site.path, set);
    }
    const out: DraftCallProblem[] = [];
    for (const [file, indexes] of [...items].sort(([a], [b]) =>
      a < b ? -1 : 1,
    )) {
      const after = itemsOf(model.file(file)?.source);
      const live = itemsOf(state.model.file(file)?.source);
      const known = new Map<string, number>();
      for (const index of indexes) {
        const was = live[index];
        if (was)
          for (const d of options.baseline.file(file))
            if (within(d, was)) bump(known, key(d, name, oldName));
      }
      for (const index of [...indexes].sort((a, b) => a - b)) {
        const now = after[index];
        if (!now) continue;
        for (const d of diagnoser.file(file)) {
          if (!within(d, now) || d.severity === "suggestion") continue;
          const k = key(d, oldName, name);
          const left = known.get(k) ?? 0;
          if (left > 0) known.set(k, left - 1);
          else
            out.push({
              path: file,
              line: d.range.line,
              column: d.range.column,
              severity: d.severity,
              code: d.code,
              message: d.message,
            });
        }
      }
    }
    return out;
  }
}

type Span = { readonly start: number; readonly end: number };

const itemsOf = (
  source: { language: string; ast?: unknown } | undefined,
): Span[] =>
  source?.language === "nextflow"
    ? (
        (source.ast as { body: { range: Span }[] } | null | undefined)?.body ??
        []
      ).map((i) => i.range)
    : [];

const within = (d: Diagnostic, span: Span): boolean =>
  d.range.start >= span.start && d.range.end <= span.end;

/** Messages compared across a rename: the new name counts as the old one. */
const key = (d: Diagnostic, from: string, to: string): string =>
  `${d.code}\n${from === "" || from === to ? d.message : d.message.split(from).join(to)}`;

const bump = (map: Map<string, number>, k: string) =>
  map.set(k, (map.get(k) ?? 0) + 1);

/** Where the replacement starting at `start` (before the other edits of the file) ends up, or null when nothing was written there. */
function newSpan(
  patches: readonly TextPatch[],
  path: string,
  start: number,
): Span | null {
  let shift = 0;
  for (const patch of patches) {
    if (patch.kind !== "edit" || patch.path !== path) continue;
    for (const edit of patch.edits) {
      if (edit.start === start) {
        const at = edit.start + shift;
        return { start: at, end: at + edit.text.length };
      }
      if (edit.end <= start)
        shift += edit.text.length - (edit.end - edit.start);
    }
  }
  return null;
}

function rebase(d: Diagnostic, draftText: string, origin: number): Diagnostic {
  const start = d.range.start - origin;
  const end = d.range.end - origin;
  const from = positionAt(draftText, start);
  const to = positionAt(draftText, end);
  return {
    ...d,
    range: {
      start,
      end,
      line: from.line,
      column: from.column,
      endLine: to.line,
      endColumn: to.column,
    },
  };
}
