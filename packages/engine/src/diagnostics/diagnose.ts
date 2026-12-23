// The diagnoser (AR-05, F-112): parse problems, model diagnostics and the pack's rules, per file, sorted. It never throws.
import type {
  Catalogue,
  Diagnostic,
  LintContext,
  PackLints,
  SchemaOffer,
} from "@nf-builder/lang-core";
import type { RegistryFolder } from "../files/types";
import { metroDiagnostics } from "../metro/diagnose";
import { METRO_MMD_PATH } from "../metro/paths";
import type { ProjectModel } from "../model/project";
import { isModuleSpecPath, siblingScript } from "../module-spec/sibling";
import { moduleSpecDiagnostics } from "../module-spec/validate";
import { defaultWorkflowRef } from "../navigation";
import type { Projector } from "../projection/project";
import { readSchema, type SchemaDocument } from "../schema/document";
import type { SamplesheetDocument } from "../schema/samplesheet-document";
import {
  linksOf,
  type SamplesheetLink,
  type SamplesheetRef,
  samplesheetDocumentOf,
  samplesheetPaths,
  samplesheetRefs,
  unlinkedSamplesheets,
} from "../schema/samplesheet-links";
import { samplesheetSync } from "../schema/samplesheet-sync";
import { type SyncResult, schemaSync } from "../schema/sync";
import { validateSamplesheetSchema, validateSchema } from "../schema/validate";
import { lintContext } from "./context";
import { problemRange } from "./ranges";
import { SCHEMA_PATH } from "./schema";

export interface DiagnoserOptions {
  model: ProjectModel;
  projector: Projector;
  catalogue: Catalogue;
  lints: PackLints;
  /** The project's registry module folders, whose files get no documentation suggestions (F-312). */
  registry?: readonly RegistryFolder[];
}

/** The samplesheet schemas of a snapshot (F-603): the params that name one, the ones that exist, and the record's fields they lack. */
export interface SamplesheetInfo {
  readonly links: readonly SamplesheetLink[];
  /** The project paths of the samplesheet schemas that exist. */
  readonly paths: readonly string[];
  /** Per samplesheet schema: the record's fields that have no column. */
  readonly offers: ReadonlyMap<string, readonly SchemaOffer[]>;
  /** Every `schema` value, project paths or not (F-721). */
  readonly refs: readonly SamplesheetRef[];
  /** The documents of `paths`. */
  readonly docs: ReadonlyMap<string, SamplesheetDocument>;
  /** The samplesheet schemas no param names. */
  readonly unlinked: readonly {
    readonly path: string;
    readonly doc: SamplesheetDocument;
  }[];
  /** Per linked param: the findings of its sheet against its record. */
  readonly differences: ReadonlyMap<
    string,
    { readonly warnings: number; readonly suggestions: number }
  >;
}

export interface Diagnoser {
  /** The diagnostics of one file, sorted; none for an unknown path. */
  file(path: string): readonly Diagnostic[];
  /** Every file's diagnostics, sorted. */
  all(): readonly Diagnostic[];
  /** The params-block params the schema doesn't have (all of them when there is no schema file), for the builder (F-602). */
  offers(): readonly SchemaOffer[];
  /** The samplesheet schemas and what they match (F-603). */
  samplesheets(): SamplesheetInfo;
}

export interface DiagnosticCounts {
  errors: number;
  warnings: number;
  suggestions: number;
}

export function countDiagnostics(
  list: readonly Diagnostic[],
): DiagnosticCounts {
  const counts = { errors: 0, warnings: 0, suggestions: 0 };
  for (const d of list) {
    if (d.severity === "error") counts.errors++;
    else if (d.severity === "warning") counts.warnings++;
    else counts.suggestions++;
  }
  return counts;
}

/** By path, then range start, then code. */
export function compareDiagnostics(a: Diagnostic, b: Diagnostic): number {
  if (a.path !== b.path) return a.path < b.path ? -1 : 1;
  if (a.range.start !== b.range.start) return a.range.start - b.range.start;
  return a.code < b.code ? -1 : a.code > b.code ? 1 : 0;
}

const INTERNAL = "internal";

/** A snapshot of `model`, memoised per file like the projector; F-113 replaces it after a change. */
export function createDiagnoser(options: DiagnoserOptions): Diagnoser {
  const { model, projector, catalogue, lints, registry } = options;
  const severities = new Map(lints.codes.map((c) => [c.code, c.severity]));
  const memo = new Map<string, readonly Diagnostic[]>();
  /** The pack's advice appended; the raw message if the pack throws. */
  const advise = (code: string, message: string): string => {
    try {
      return lints.advise(code, message);
    } catch {
      return message;
    }
  };

  /** The root schema file read once per snapshot; null when there is none or it isn't JSON. */
  let root: SchemaDocument | null | undefined;
  const rootSchema = (): SchemaDocument | null => {
    if (root !== undefined) return root;
    const file = model.file(SCHEMA_PATH)?.source;
    root = file?.language === "json" ? readSchema(file.text) : null;
    return root;
  };

  /** The params block against the schema (F-602), computed once per snapshot. */
  let sync: SyncResult | undefined;
  const syncResult = (): SyncResult => {
    if (sync) return sync;
    sync = schemaSync({
      model,
      entryPath: defaultWorkflowRef(projector.workflows())?.path ?? "main.nf",
      schema: rootSchema(),
      schemaPath: SCHEMA_PATH,
    });
    return sync;
  };

  /** The samplesheet schemas against their records (F-603), computed once per snapshot. */
  let sheets:
    | (SamplesheetInfo & { byPath: Map<string, Diagnostic[]> })
    | undefined;
  const sheetsResult = () => {
    if (sheets) return sheets;
    const refs = samplesheetRefs({
      model,
      entryPath: defaultWorkflowRef(projector.workflows())?.path ?? "main.nf",
      schema: rootSchema(),
      schemaPath: SCHEMA_PATH,
    });
    const links = linksOf(refs);
    const unlinked = unlinkedSamplesheets(
      model,
      new Set(links.map((l) => l.schemaPath)),
      registry ?? [],
    );
    const paths = [
      ...new Set([
        ...samplesheetPaths(
          links,
          (p) => p !== SCHEMA_PATH && model.file(p)?.source.language === "json",
        ),
        ...unlinked.map((u) => u.path),
      ]),
    ];
    const docs = new Map<string, SamplesheetDocument>();
    for (const p of paths) {
      const source = model.file(p)?.source;
      if (source?.language === "json")
        docs.set(p, samplesheetDocumentOf(source));
    }
    const sync = samplesheetSync({
      model,
      links,
      docs,
      schemaPath: SCHEMA_PATH,
      registry,
    });
    sheets = {
      links,
      paths,
      refs,
      docs,
      unlinked,
      offers: sync.offers,
      differences: sync.differences,
      byPath: sync.byPath,
    };
    return sheets;
  };

  function compute(path: string): Diagnostic[] {
    const file = model.file(path);
    if (!file) return [];
    const { source } = file;
    const out: Diagnostic[] = [];
    const internal = (message: string, range: Diagnostic["range"]) =>
      out.push({
        path,
        range,
        severity: "warning",
        message: advise(INTERNAL, message),
        code: INTERNAL,
      });

    for (const problem of source.problems) {
      const range = problemRange(source.text, problem);
      if (problem.source === "internal") internal(problem.message, range);
      else
        out.push({
          path,
          range,
          severity: severities.get("syntax") ?? "error",
          message: advise("syntax", problem.message),
          code: "syntax",
        });
    }
    for (const d of file.diagnostics)
      out.push({ ...d, message: advise(d.code, d.message) });

    // F-604 ADR-0059: a module's meta.yml, except in registry folders (read-only, FI-22)
    if (
      isModuleSpecPath(path) &&
      !registry?.some((f) => path.startsWith(`${f.path}/`))
    ) {
      const sibling = model.file(siblingScript(path))?.source;
      out.push(
        ...moduleSpecDiagnostics(
          path,
          source.text,
          sibling?.language === "nextflow" ? sibling : null,
          catalogue.script,
        ),
      );
    }

    let context: LintContext | null = null;
    try {
      context = lintContext({ model, projector, catalogue, path, registry });
    } catch (error) {
      internal(`Lint context failed: ${errorText(error)}`, EMPTY);
    }
    if (context)
      for (const rule of lints.rules)
        try {
          for (const f of rule.check(context))
            out.push({
              path,
              range: f.range,
              severity: severities.get(rule.code) ?? "warning",
              message: f.message,
              code: rule.code,
              ...(f.fix
                ? { fix: { title: f.fix.title, path, edits: f.fix.edits } }
                : {}),
              ...(f.open ? { open: f.open } : {}),
            });
        } catch (error) {
          internal(
            `Rule \`${rule.code}\` failed: ${errorText(error)}`,
            context.file.ast?.range ?? EMPTY,
          );
        }
    // the root schema file's own checks (F-602, FI-12)
    const rootDoc = path === SCHEMA_PATH ? rootSchema() : null;
    if (rootDoc !== null) out.push(...validateSchema(rootDoc, path));
    out.push(...(syncResult().byPath.get(path) ?? []));
    // F-607: the metro map, when it was edited by hand
    if (path === METRO_MMD_PATH)
      out.push(
        ...metroDiagnostics(
          source.text,
          { model, catalogue: catalogue.script },
          projector,
        ),
      );
    // a samplesheet schema's own checks, and the record against it (F-603, FI-13)
    const known = sheetsResult();
    const sheet = known.docs.get(path);
    if (sheet !== undefined)
      out.push(...validateSamplesheetSchema(sheet, path));
    out.push(...(known.byPath.get(path) ?? []));
    return out.sort(compareDiagnostics);
  }

  const file = (path: string): readonly Diagnostic[] => {
    let list = memo.get(path);
    if (!list) {
      list = compute(path);
      memo.set(path, list);
    }
    return list;
  };
  return {
    file,
    all: () => model.paths().flatMap(file),
    offers: () => syncResult().offers,
    samplesheets: sheetsResult,
  };
}

const EMPTY = {
  start: 0,
  end: 0,
  line: 1,
  column: 1,
  endLine: 1,
  endColumn: 1,
};
const errorText = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
