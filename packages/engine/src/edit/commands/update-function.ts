// UpdateDeclaration for a function (F-323, UX-41, AR-21): the form's parameters, return type and body become the
// function's. Unchanged rows keep their nodes and comments; code rows (`def`, legacy-typed or defaulted parameters)
// are kept as written. The doc comment is left as written. Calls follow a changed parameter list as they do for a
// process (ADR 0039): arguments move or go, a new parameter gets `null`. A change the calls can't follow is refused.
import {
  type AstNode,
  type FieldProblem,
  type FormalParameter,
  type FunctionDef,
  type FunctionForm,
  type FunctionParamRow,
  NO_RANGE,
  type ScriptSourceFile,
  type TextPatch,
  type TypeRef,
} from "@nf-builder/lang-core";
import { flagPrefix } from "../../form/declaration-text";
import { formChanged } from "../../form/form-diff";
import { functionForm } from "../../form/read-declarations";
import type { EditState } from "../apply";
import { declarationCalls } from "../call-sites";
import { isIdentifier } from "../names";
import { identifier } from "../nodes";
import { EditRefusal } from "../refusal";
import { reprintDeclaration } from "../splice";
import { parseType } from "./take-emit";
import {
  callSiteEdits,
  carry,
  detach,
  invalidName,
  mergePatches,
  problem,
  refuse,
  refuseParseProblems,
  renameUses,
} from "./update-common";

/** The placeholder name of the synthetic function the body is parsed in. */
const FORM_FUNCTION = "__NF_BUILDER_FORM__";

type Named = Extract<FunctionParamRow, { kind: "named" }>;

const sameParam = (row: Named, was: FunctionParamRow | undefined): boolean =>
  was?.kind === "named" && was.name === row.name && was.type === row.type;

/** The name a code row declares: the identifier before its `=` or at its end (`def a`, `String b`, `c = 1`). */
const codeName = (text: string): string | null =>
  /([A-Za-z_][A-Za-z0-9_]*)\s*(=[\s\S]*)?$/.exec(text.trim())?.[1] ?? null;

function checkForm(
  state: EditState,
  original: FunctionForm,
  form: FunctionForm,
): FieldProblem[] {
  const out: FieldProblem[] = [];
  const seen = new Set<string>();
  form.params.forEach((row, i) => {
    if (row.kind === "code") {
      const name = codeName(row.text);
      if (name !== null) seen.add(name);
      return;
    }
    const was = original.params.find((p) => p.origin === row.origin);
    if (row.origin !== null && sameParam(row, was)) {
      seen.add(row.name);
      return;
    }
    if (!isIdentifier(row.name))
      out.push(problem("parameters", i, "name", invalidName(row.name)));
    else if (seen.has(row.name))
      out.push(
        problem(
          "parameters",
          i,
          "name",
          `Another parameter is already called ${row.name}.`,
        ),
      );
    seen.add(row.name);
    const type = row.type.trim();
    if (
      type !== "" &&
      (was?.kind !== "named" || was.type !== row.type) &&
      parseType(state, type) === null
    )
      out.push(
        problem(
          "parameters",
          i,
          "type",
          `"${row.type}" isn't a type Nextflow accepts here.`,
        ),
      );
  });
  const returnType = form.returnType.trim();
  if (original.legacyReturn) {
    if (form.returnType !== original.returnType)
      out.push(
        problem(
          "returnType",
          null,
          null,
          `The return type ${original.returnType} is written before the name; change it in the Code tab.`,
        ),
      );
  } else if (
    returnType !== "" &&
    form.returnType !== original.returnType &&
    parseType(state, returnType) === null
  )
    out.push(
      problem(
        "returnType",
        null,
        null,
        `"${form.returnType}" isn't a type Nextflow accepts here.`,
      ),
    );
  return out;
}

/** The function's block parsed from `body`, under the file's flags; refuses when the text doesn't parse as a body alone. */
function parseBody(
  state: EditState,
  file: ScriptSourceFile,
  d: FunctionDef,
  body: string,
  path: string,
): FunctionDef["body"] {
  const prefix = flagPrefix(file, d);
  const head = `${prefix === "" ? "" : `${prefix}\n\n`}def ${FORM_FUNCTION}() {\n`;
  const first = head.split("\n").length;
  const text = `${head}${body
    .split("\n")
    .map((l) => (l === "" ? l : `    ${l}`))
    .join("\n")}\n}\n`;
  const lines = new Map<number, { section: "body"; row: null; part: null }>();
  const count = text.split("\n").length;
  for (let n = first; n < count; n++)
    lines.set(n, { section: "body", row: null, part: null });
  const parse = state.parser.parseScript(text);
  refuseParseProblems(parse.problems, lines, () => null, path);
  const items = (parse.ast?.body ?? []).filter((i) => i.kind !== "FeatureFlag");
  const only = items[0];
  if (
    items.length !== 1 ||
    only?.kind !== "Function" ||
    only.name.name !== FORM_FUNCTION
  )
    refuse(
      [
        problem(
          "body",
          null,
          null,
          "The body has to be the statements of the function, with balanced braces.",
        ),
      ],
      path,
    );
  return (only as FunctionDef).body;
}

/** The refusals for a changed parameter list that the calls can't follow. */
function checkCalls(
  state: EditState,
  path: string,
  file: ScriptSourceFile,
  d: FunctionDef,
): void {
  const name = d.name.name;
  const defined = (file.ast?.body ?? []).filter(
    (i) => i.kind === "Function" && i.name.name === name,
  ).length;
  if (defined > 1)
    throw new EditRefusal(
      "invalid",
      `${name} has more than one definition in ${path}; edit it in the Code tab. Nothing was changed.`,
      path,
    );
  const sites = declarationCalls(state.model, path, name);
  if (sites.some((s) => s.item === d))
    throw new EditRefusal(
      "invalid",
      `${name} calls itself; change its parameters in the Code tab. Nothing was changed.`,
      path,
    );
  const closure = sites.find(
    (s) => s.call !== null && s.call.closures.length > 0,
  );
  if (closure)
    throw new EditRefusal(
      "invalid",
      `${name} is called with a closure in ${closure.path}; change its parameters in the Code tab. Nothing was changed.`,
      closure.path,
    );
}

export function updateFunction(
  state: EditState,
  path: string,
  file: ScriptSourceFile,
  d: FunctionDef,
  form: FunctionForm,
): TextPatch[] {
  const name = d.name.name;
  const original = functionForm(file, d);
  // the name is not applied here: a rename is its own command (RenameDeclaration)
  const wanted: FunctionForm = {
    ...form,
    name,
    legacyReturn: original.legacyReturn,
  };
  if (!formChanged(original, wanted)) return [];
  const checked = checkForm(state, original, wanted);
  if (checked.length > 0) refuse(checked, path);

  const origins = wanted.params.map((p) => p.origin);
  const reordered = !(
    origins.length === d.params.length && origins.every((o, i) => o === i)
  );
  if (reordered) checkCalls(state, path, file, d);

  const removed: AstNode[] = [];
  const renames = new Map<string, string>();
  const params = wanted.params.map((row): FormalParameter => {
    const item = row.origin === null ? undefined : d.params[row.origin];
    if (row.kind === "code") {
      if (!item)
        throw new EditRefusal("internal", "A code row has no parameter.", path);
      return item;
    }
    const was = original.params.find((p) => p.origin === row.origin);
    if (item && sameParam(row, was)) return item;
    if (was?.kind === "named" && was.name !== row.name)
      renames.set(was.name, row.name);
    const type: TypeRef | null =
      row.type.trim() === "" ? null : parseType(state, row.type);
    const next: FormalParameter = {
      kind: "Parameter",
      name: identifier(row.name),
      def: false,
      type,
      legacyType: null,
      defaultValue: null,
      range: NO_RANGE,
    };
    return item ? carry(detach(next), item) : next;
  });
  const kept = new Set(origins);
  d.params.forEach((p, i) => {
    if (!kept.has(i)) removed.push(p);
  });

  let body = d.body;
  if (wanted.body !== original.body) {
    removed.push(d.body);
    body = detach(parseBody(state, file, d, wanted.body, path));
  } else if (renames.size > 0) body = renameUses(d.body, renames);

  const returnType =
    wanted.returnType === original.returnType || original.legacyReturn
      ? d.returnType
      : wanted.returnType.trim() === ""
        ? null
        : parseType(state, wanted.returnType);
  if (returnType !== d.returnType && d.returnType) removed.push(d.returnType);

  const edit = reprintDeclaration(
    file,
    d,
    { ...d, params, returnType, body },
    state.parser.printer,
    removed,
  );
  return mergePatches([
    { path, edit },
    ...callSiteEdits(state, path, name, {
      origins,
      inputCount: d.params.length,
      outputs: new Map(),
      fix: "change its parameters in the Code tab",
    }),
  ]);
}
