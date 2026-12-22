// The entry script's typed params block against nextflow_schema.json (F-602, FI-11): four warnings, each with the quick
// fix that makes the other side agree. Only the entry script's params block is compared (ADR 0092): a project that
// declares params with `params.x =` or in config only gets none of these.
import type {
  Diagnostic,
  Param,
  ParamRow,
  ParamsBlock,
  SchemaForm,
  SchemaOffer,
  SchemaParamRow,
  SchemaScalar,
  ScriptSourceFile,
  TextEdit,
} from "@nf-builder/lang-core";
import { addParamEdit } from "../edit/commands/params-outputs";
import type { ProjectModel } from "../model/project";
import { formOf, type SchemaDocument } from "./document";
import {
  isChannelType,
  nextflowLiteralOf,
  nextflowTypeOf,
  schemaDefaultOf,
  schemaTypeOf,
  typesAgree,
  valueFitsType,
} from "./types";
import { rangeIn } from "./validate";
import { schemaEdits } from "./write";

export interface SyncResult {
  readonly byPath: Map<string, Diagnostic[]>;
  readonly offers: SchemaOffer[];
}

const slice = (file: ScriptSourceFile, r: { start: number; end: number }) =>
  file.text.slice(r.start, r.end);

/**
 * Whether Nextflow refuses to start without the param (ADR 0132): no default, no `?` type, and not a Boolean, which is
 * false when no value is given.
 */
function isRequiredParam(typeText: string, hasDefault: boolean): boolean {
  const type = typeText.trim();
  return !hasDefault && !type.endsWith("?") && type !== "Boolean";
}

/** The schema row a params-block param would get. */
export function rowForParam(
  file: ScriptSourceFile,
  param: Param,
): SchemaParamRow {
  const typeText = param.type ? slice(file, param.type.range) : "";
  const mapped = schemaTypeOf(typeText);
  const dflt = param.defaultValue
    ? schemaDefaultOf(param.defaultValue)
    : undefined;
  const type = mapped?.type ?? "string";
  const usable =
    dflt !== undefined &&
    type !== "object" &&
    type !== "array" &&
    valueFitsType(type, dflt);
  return {
    origin: null,
    name: param.name.name,
    type,
    default: usable ? (dflt as SchemaScalar) : null,
    description: "",
    helpText: "",
    enum: null,
    pattern: "",
    format: mapped?.format ?? "",
    required: isRequiredParam(typeText, param.defaultValue !== null),
    hidden: false,
    editable: true,
  };
}

/** The form with `row` added to the first group, or to the ungrouped params when there is no group. */
export function withRow(form: SchemaForm, row: SchemaParamRow): SchemaForm {
  if (form.groups.length === 0)
    return { ...form, ungrouped: [...form.ungrouped, row] };
  return {
    ...form,
    groups: form.groups.map((g, i) =>
      i === 0 ? { ...g, params: [...g.params, row] } : g,
    ),
  };
}

const sameDefault = (a: SchemaScalar, b: SchemaScalar) => a === b;

/** Whether the literal `value` can be the default of a param of `type` (an Integer converts under Float). */
function fits(type: string, value: SchemaScalar): boolean {
  switch (type) {
    case "Boolean":
      return typeof value === "boolean";
    case "Integer":
      return typeof value === "number" && Number.isInteger(value);
    case "Float":
      return typeof value === "number";
    default:
      return typeof value === "string";
  }
}

export function schemaSync(input: {
  model: ProjectModel;
  entryPath: string;
  schema: SchemaDocument | null;
  schemaPath: string;
}): SyncResult {
  const { model, entryPath, schema, schemaPath } = input;
  const byPath = new Map<string, Diagnostic[]>();
  const offers: SchemaOffer[] = [];
  const empty = { byPath, offers };
  const file = model.file(entryPath)?.source;
  if (file?.language !== "nextflow" || file.ast === null) return empty;
  const block = file.ast.body.find(
    (i): i is ParamsBlock => i.kind === "ParamsBlock",
  );
  if (block === undefined) return empty;
  if (schema === null) {
    // no schema file: every param is an offer, and the builder can create the file from them
    for (const param of block.params)
      offers.push({
        name: param.name.name,
        entry: rowForParam(file, param),
        range: param.name.range,
      });
    return empty;
  }
  if (schema.status !== "ok" || schema.form === null) return empty;
  const push = (path: string, d: Diagnostic) => {
    const list = byPath.get(path) ?? [];
    list.push(d);
    byPath.set(path, list);
  };
  const form = formOf(schema);
  const inSchema = new Map(schema.params.map((p) => [p.name, p] as const));
  const declared = new Set(block.params.map((p) => p.name.name));

  for (const param of block.params) {
    const name = param.name.name;
    const loc = inSchema.get(name);
    if (loc === undefined) {
      const entry = rowForParam(file, param);
      offers.push({ name, entry, range: param.name.range });
      push(entryPath, {
        path: entryPath,
        range: param.name.range,
        severity: "warning",
        code: "schema-missing-param",
        message: `Parameter \`${name}\` isn't in ${schemaPath} -- add it so nf-schema validates and documents it`,
        fix: {
          title: `Add \`${name}\` to ${schemaPath}`,
          path: schemaPath,
          edits: schemaEdits(schema, withRow(form, entry)),
        },
      });
      continue;
    }
    const row = loc.row;
    const typeText = param.type ? slice(file, param.type.range) : "";
    if (param.type && !typesAgree(typeText, row)) {
      // a Channel<E> param is a samplesheet path: there is no typed form to change it to (F-603)
      const target = isChannelType(typeText) ? null : nextflowTypeOf(row);
      const optional = typeText.trim().endsWith("?") ? "?" : "";
      const literal = param.defaultValue
        ? schemaDefaultOf(param.defaultValue)
        : undefined;
      const defaultOk =
        param.defaultValue === null ||
        (target !== null && literal !== undefined && fits(target, literal));
      const base = `\`${name}\` is ${typeText} in the params block but ${schemaTypeLabel(row)} in ${schemaPath}`;
      push(entryPath, {
        path: entryPath,
        range: param.type.range,
        severity: "warning",
        code: "schema-param-type",
        message:
          target !== null && defaultOk
            ? base
            : `${base} -- change one of them in the Code view${target === null ? "" : " (its default doesn't fit the schema's type)"}`,
        ...(target !== null && defaultOk
          ? {
              fix: {
                title: `Change \`${name}\` to ${target}`,
                path: entryPath,
                edits: [{ ...param.type.range, text: target + optional }],
              },
            }
          : {}),
      });
    }
    if (row.default !== null && param.defaultValue) {
      const literal = schemaDefaultOf(param.defaultValue);
      if (literal !== undefined && !sameDefault(literal, row.default)) {
        const target = typeText.replace(/\?$/, "").trim();
        const shown = nextflowLiteralOf(row.default);
        push(entryPath, {
          path: entryPath,
          range: param.defaultValue.range,
          severity: "warning",
          code: "schema-param-default",
          message: `The default of \`${name}\` is ${slice(file, param.defaultValue.range)} in the params block but ${shown} in ${schemaPath}`,
          ...(target === "" || fits(target, row.default)
            ? {
                fix: {
                  title: `Set \`${name}\`'s default to ${shown}`,
                  path: entryPath,
                  edits: [{ ...param.defaultValue.range, text: shown }],
                },
              }
            : {}),
        });
      }
    }
  }

  // schema entries the params block doesn't declare
  const extra = new Set<string>();
  for (const loc of schema.params) {
    if (declared.has(loc.name) || extra.has(loc.name)) continue;
    extra.add(loc.name);
    const type = nextflowTypeOf(loc.row);
    const row: ParamRow | null =
      type === null
        ? null
        : {
            origin: null,
            name: loc.name,
            type,
            value:
              loc.row.default === null
                ? null
                : nextflowLiteralOf(loc.row.default),
          };
    const edit: TextEdit | null = row ? addParamEdit(file, row) : null;
    push(schemaPath, {
      path: schemaPath,
      range: rangeIn(schema.text, loc.member.keyRange),
      severity: "warning",
      code: "schema-extra-param",
      message: `\`${loc.name}\` is in ${schemaPath} but the params block of ${entryPath} doesn't declare it${row ? "" : " -- add it in the Code view (arrays and objects have no typed form here)"}`,
      ...(edit
        ? {
            fix: {
              title: `Add \`${loc.name}\` to the params block`,
              path: entryPath,
              edits: [edit],
            },
          }
        : {}),
    });
  }
  return { byPath, offers };
}

function schemaTypeLabel(row: SchemaParamRow): string {
  return row.type === "string" && row.format !== ""
    ? `a ${row.type} (${row.format})`
    : `${/^[aeiou]/.test(row.type) ? "an" : "a"} ${row.type}`;
}
