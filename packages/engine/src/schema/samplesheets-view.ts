// What the Samplesheets page lists (F-721, FI-13): the schemas params name, the ones none does, and the params and files a
// link can be made from.
import type {
  SamplesheetParamView,
  SamplesheetRow,
  SamplesheetsView,
} from "@nf-builder/lang-core";
import type { SamplesheetInfo } from "../diagnostics/diagnose";
import { SCHEMA_PATH } from "../diagnostics/schema";
import { isManagedPath } from "../files/paths";
import type { ProjectModel } from "../model/project";
import type { SchemaDocument } from "./document";
import { schemaKeyOf } from "./link-edits";
import {
  entryParams,
  recordForType,
  samplesheetDocumentOf,
} from "./samplesheet-links";
import { canNameFile } from "./types";

export function samplesheetsView(input: {
  model: ProjectModel;
  entryPath: string;
  /** nextflow_schema.json as read; null when it isn't a text file. */
  schema: SchemaDocument | null;
  info: SamplesheetInfo;
}): SamplesheetsView {
  const { model, entryPath, schema, info } = input;
  const status =
    schema?.status === "ok"
      ? "ok"
      : schema === null && !model.isBinary(SCHEMA_PATH)
        ? "missing"
        : "unreadable";

  const linked = info.refs.map((ref): SamplesheetRow => {
    const path = ref.schemaPath;
    const doc = path === null ? undefined : info.docs.get(path);
    const exists =
      path !== null && (model.file(path) !== undefined || model.isBinary(path));
    const counts = info.differences.get(ref.param);
    return {
      param: ref.param,
      value: ref.value,
      path,
      status:
        path === null
          ? "outside"
          : !exists
            ? "missing"
            : doc?.status === "ok"
              ? "ok"
              : "invalid",
      columns: doc?.status === "ok" ? doc.columns.length : null,
      record: ref.record
        ? { name: ref.record.name, path: ref.record.path }
        : null,
      warnings: counts?.warnings ?? 0,
      suggestions: counts?.suggestions ?? 0,
    };
  });

  const block = entryParams(model, entryPath);
  const written = new Map(
    (block?.params ?? []).map((p) => [
      p.name.name,
      p.type && block
        ? block.file.text.slice(p.type.range.start, p.type.range.end)
        : "",
    ]),
  );
  for (const p of schema?.params ?? [])
    if (!written.has(p.name)) written.set(p.name, "");
  const params = [...written].flatMap(
    ([name, type]): SamplesheetParamView[] => {
      const value = schema ? schemaKeyOf(schema, name) : null;
      // a param that names a file now is listed whatever its type, so its row can show it
      if (value === null && !canNameFile(type)) return [];
      const record = recordForType(model, entryPath, type);
      return [
        {
          name,
          type,
          record: record && {
            name: record.name,
            path: record.path,
            columns: record.def.fields.filter((f) => f.type !== null).length,
          },
          linked: value,
        },
      ];
    },
  );

  const files = model.paths().flatMap((path) => {
    const source = model.file(path)?.source;
    return source?.language === "json" &&
      path !== SCHEMA_PATH &&
      !isManagedPath(path)
      ? [{ path, accepted: samplesheetDocumentOf(source).status === "ok" }]
      : [];
  });

  return {
    script: entryPath,
    schema: status,
    linked,
    unlinked: info.unlinked.map((u) => ({
      path: u.path,
      columns: u.doc.columns.length,
    })),
    params,
    files,
  };
}
