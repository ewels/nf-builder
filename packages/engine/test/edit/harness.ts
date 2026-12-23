// The property harness (F-111 plan 4.1): random command sequences against a project, with the invariants of AR-22,
// AR-23, AR-24 and LA-13 checked after each command and the undo check after the sequence.
import {
  type Catalogue,
  type ConfigAst,
  type ConfigContext,
  type ConfigValue,
  EDIT_COMMAND_KINDS,
  type EditCommand,
  type ExpressionStatement,
  type FunctionForm,
  type LegacyProcessForm,
  MIXED_DEFINITIONS,
  type NamedOutput,
  type PackLints,
  type Projection,
  type RecordForm,
  type ScriptItem,
  type ScriptSourceFile,
  type SourceFile,
  type TextEdit,
  type TextPatch,
  type TypedName,
  type TypedProcess,
  type TypedProcessForm,
  type WorkflowDef,
  type WorkflowTarget,
} from "@nf-builder/lang-core";
import * as fc from "fast-check";
import { expect } from "vitest";
import { createDiagnoser } from "../../src/diagnostics/diagnose";
import { docsView } from "../../src/docs-view/view";
import { applyCommand, commit, type EditState } from "../../src/edit/apply";
import { registryFolderOf } from "../../src/edit/commands/insert-registry-module";
import { outputRows, paramRows } from "../../src/edit/commands/params-outputs";
import { plugins } from "../../src/edit/config/locate";
import { definitionStyles, problemKeys } from "../../src/edit/guards";
import { freshName, relativeSource } from "../../src/edit/names";
import { applyPatches } from "../../src/edit/patches";
import { referenceEdits } from "../../src/edit/references";
import { itemSpan } from "../../src/edit/splice";
import {
  folderOf,
  isManagedPath,
  newFolderProblem,
} from "../../src/files/paths";
import { registryFoldersOf } from "../../src/files/registry";
import { declarationSource } from "../../src/form/declaration-text";
import { migrationBlock, migrationInputs } from "../../src/form/migrate";
import {
  functionForm,
  includeForm,
  recordForm,
} from "../../src/form/read-declarations";
import { formAt } from "../../src/form/read-form";
import { legacyProcessForm } from "../../src/form/read-legacy";
import { processForm } from "../../src/form/read-process";
import { METRO_MMD_PATH, METRO_SVG_PATH } from "../../src/metro/paths";
import { defaultWorkflowRef } from "../../src/navigation";
import { installedPackVersions } from "../../src/packs";
import { outermostRegistryFolder } from "../../src/problems/sections";
import { createProjector } from "../../src/projection/project";
import { formOf, readSchema } from "../../src/schema/document";
import { readSamplesheetSchema } from "../../src/schema/samplesheet-document";
import { samplesheetsView } from "../../src/schema/samplesheets-view";
import { diffNodes } from "../../src/source/equivalent";
import { createSourceFile } from "../../src/source/source-file";
import { docsPublishingFor } from "../../src/templates";
import { bundleOf, componentOf, FIXTURE_VERSIONS } from "./registry-bundles";
import { structure } from "./structure";

export interface Choice {
  kind: number;
  a: number;
  b: number;
  name: string;
  snippet: number;
}

export const choiceArb: fc.Arbitrary<Choice> = fc.record({
  kind: fc.nat(EDIT_COMMAND_KINDS.length - 1),
  a: fc.nat(1000),
  b: fc.nat(1000),
  name: fc.stringMatching(/^[A-Z][A-Z0-9_]{0,7}$/),
  snippet: fc.nat(3),
});

export const sequenceArb = fc.array(choiceArb, { minLength: 1, maxLength: 5 });

/** What happened over a run: accepted commands per kind, refusals per kind and code, and skipped choices. */
export class Stats {
  readonly accepted = new Map<string, number>();
  readonly refused = new Map<string, number>();
  skipped = 0;
  count(map: Map<string, number>, key: string) {
    map.set(key, (map.get(key) ?? 0) + 1);
  }
}

/** Counted beside the kinds: a regeneration that also removed a drawing the builder didn't make (F-724). */
export const REPLACED_SVG = "regenerateMetroMap over a user's drawing";

const SNIPPETS = [
  "process Z {\n    input:\n    val x\n\n    script:\n    'z'\n}\n",
  "}",
  "/*",
  "workflow W {}\n",
];

// what the config kinds are built from: options of the catalogue with a value of their kind, profiles and plugins
const CONFIG_PROFILES = ["test", "ci"];
const CONFIG_OPTIONS: readonly (readonly [readonly string[], ConfigValue])[] = [
  [["process", "cpus"], { kind: "integer", value: 2 }],
  [["docker", "enabled"], { kind: "boolean", value: true }],
  [["process", "memory"], { kind: "memory", amount: 8, unit: "GB" }],
  [["manifest", "name"], { kind: "string", value: "it's" }],
];
const CONFIG_PLUGINS = ["nf-schema@2.5.1", "nf-prov@1.4.0"];

/** The options a config sets at its top level, in blocks or dotted, whose names the form can write. */
function configOptionNames(ast: ConfigAst): string[][] {
  const out: string[][] = [];
  const visit = (
    statements: readonly ConfigAst["statements"][number][],
    prefix: readonly string[],
  ) => {
    for (const s of statements) {
      if (s.kind === "ConfigAssign") {
        const names = [...prefix, ...s.path.map((n) => n.name)];
        if (names.every((n) => /^[A-Za-z_]\w*$/.test(n))) out.push(names);
      } else if (s.kind === "ConfigBlock" && s.name.name !== "profiles")
        visit(s.statements, [...prefix, s.name.name]);
    }
  };
  visit(ast.statements, []);
  return out;
}

const pick = <T>(list: readonly T[], i: number): T | undefined =>
  list.length === 0 ? undefined : list[i % list.length];

export const snapshot = (state: EditState): Map<string, string> =>
  new Map(
    state.model
      .paths()
      .map((p) => [p, state.model.file(p)?.source.text ?? ""] as const),
  );

/** Turns a choice into a command by indexing what the current state offers; null when it offers nothing. */
export function buildCommand(state: EditState, c: Choice): EditCommand | null {
  const kind = EDIT_COMMAND_KINDS[c.kind % EDIT_COMMAND_KINDS.length];
  const paths = state.model.paths();
  const scripts = paths.filter(
    (p) => state.model.file(p)?.source.language === "nextflow",
  );
  // typed scripts when there are any, else every script: records, functions, params and outputs need typed code
  const typedFirst = () => {
    const typed = scripts.filter((p) => {
      const f = state.model.file(p)?.source;
      return f?.language === "nextflow" && f.ast?.typesEnabled === true;
    });
    return typed.length > 0 ? typed : scripts;
  };
  const projector = createProjector(state.model, state.catalogue);
  // the workflow at `a`; with `needs`, the first of the next few that offers something to act on
  const workflow = (
    needs: (p: Projection, target: WorkflowTarget) => boolean = () => true,
  ) => {
    const all = projector.workflows().filter((x) => x.modelled);
    for (let i = 0; i < Math.min(all.length, 12); i++) {
      const w = all[(c.a + i) % all.length];
      const projection = w && projector.project(w.path, w.name);
      const target = w && { path: w.path, workflow: w.name };
      if (w && target && projection && needs(projection, target))
        return { target, projection };
    }
    return null;
  };
  switch (kind) {
    case "editDocs": {
      // F-726: a random unlocked field of the preview, given a line, two lines or nothing
      const view = docsView(state);
      const fields = [
        view.title,
        view.description,
        ...view.groups.flatMap((g) => [
          g.title,
          g.description,
          ...g.params.flatMap((p) => [p.description, p.helpText]),
        ]),
        ...[...view.workflows, ...view.processes, ...view.functions].flatMap(
          (d) => [
            d.description,
            ...[...d.inputs, ...d.outputs].map((r) => r.field),
          ],
        ),
      ].flatMap((f) => (f && f.locked === null ? [f] : []));
      const field = pick(fields, c.a);
      if (!field) return null;
      const text = [`${c.name} text`, `${c.name}\n\nmore`, ""][c.snippet % 3];
      return { kind, target: field.target, text: text as string };
    }
    case "createProcess":
    case "createWorkflow":
    case "createAgent": {
      const caller = pick(scripts, c.a);
      return caller ? { kind, name: c.name, caller } : null;
    }
    case "addTake":
    case "addEmit": {
      // a named workflow the command can act on: a take needs a main or an emit after it, a second emit is refused
      // while the workflow has exactly one
      const w = workflow((_, target) => {
        const def = workflowDef(
          state.model.file(target.path)?.source,
          target.workflow,
        );
        if (!def || def.name === null) return false;
        return kind === "addTake"
          ? def.main !== null || def.emits !== null
          : def.emits?.items.length !== 1;
      });
      const def =
        w &&
        workflowDef(state.model.file(w.target.path)?.source, w.target.workflow);
      if (!w || !def) return null;
      return {
        kind,
        target: w.target,
        // a take and an emit of one choice must not share a name
        name: `${c.name.toLowerCase()}${kind === "addTake" ? "_in" : ""}`,
        type: def.typed ? "Channel<String>" : null,
      };
    }
    case "removeTake":
    case "removeEmit": {
      // F-316: a named workflow with a take (or an emit) to remove; whether the removal is accepted is up to the command
      const key = kind === "removeTake" ? "takes" : "emits";
      const w = workflow((_, target) => {
        const def = workflowDef(
          state.model.file(target.path)?.source,
          target.workflow,
        );
        return (
          def !== undefined &&
          def.name !== null &&
          (def[key]?.items.length ?? 0) > 0
        );
      });
      const def =
        w &&
        workflowDef(state.model.file(w.target.path)?.source, w.target.workflow);
      const items: readonly (TypedName | NamedOutput | ExpressionStatement)[] =
        (def && def[key]?.items) || [];
      const item = pick(items, c.b);
      if (!w || !item) return null;
      const name =
        item.kind === "TypedName" || item.kind === "NamedOutput"
          ? item.name.name
          : null;
      return name === null ? null : { kind, target: w.target, name };
    }
    case "addCall": {
      // Usually a callee that is fine to add: a workflow (Nextflow runs one called twice) or a process the target doesn't
      // call yet (AddCall refuses a second call of a process: `invalid`). One choice in four takes any name in scope, to
      // keep the refusals covered.
      const scopeOf = (path: string) =>
        [...(state.model.file(path)?.scope.keys() ?? [])].sort();
      const addable = (p: Projection, target: WorkflowTarget, n: string) => {
        const called = new Set(p.nodes.map((x) => x.label));
        const b = state.model.lookup(target.path, n);
        const d =
          b?.kind === "declaration" ? b.declaration : b?.entry.declaration;
        return (
          (d?.kind === "Workflow" && n !== target.workflow) ||
          (d?.kind === "Process" && !called.has(n))
        );
      };
      const plain = c.b % 4 === 0;
      const w = workflow(
        plain
          ? undefined
          : (p, target) =>
              scopeOf(target.path).some((n) => addable(p, target, n)),
      );
      if (!w) return null;
      const scope = scopeOf(w.target.path);
      const fresh = scope.filter((n) => addable(w.projection, w.target, n));
      const callee = pick(
        !plain && fresh.length > 0 ? fresh : scope,
        Math.floor(c.b / 4),
      );
      return callee ? { kind, target: w.target, callee } : null;
    }
    case "addStatements": {
      // text that parses under any file's flags; `snippet` varies it (a read of a take or a variable the file lacks is fine)
      const w = workflow();
      if (!w) return null;
      const name = `${c.name.toLowerCase()}_v`;
      const text = [
        `${name} = channel.of(${c.snippet})`,
        `${name} = channel.of(1, 2).map { n -> n * ${c.snippet} }\n${name}.view()`,
        `def ${name} = ${c.snippet}`,
        "",
      ][c.snippet % 4] as string;
      return { kind, target: w.target, text };
    }
    case "addFactory": {
      const w = workflow();
      const factory = ["of", "fromPath", "empty", "topic"][c.snippet % 4];
      return w && factory ? { kind, target: w.target, factory } : null;
    }
    case "createRecord":
    case "createFunction": {
      // a script the command can write to; the name varies with the choice, and a taken one is a refusal
      const path = pick(typedFirst(), c.a);
      if (!path) return null;
      const name = `${kind === "createRecord" ? "Rec" : "fn"}_${c.name}`;
      return kind === "createRecord"
        ? { kind, path, name, type: c.snippet % 2 === 0 ? "record" : "enum" }
        : { kind, path, name };
    }
    case "updateParams":
    case "updateOutputs": {
      // the script's current rows, unchanged, then one new row (the commands append only)
      const path = pick(typedFirst(), c.a);
      const file = path ? state.model.file(path)?.source : undefined;
      if (!path || file?.language !== "nextflow" || !file.ast) return null;
      const name = `x_${c.name.toLowerCase()}`;
      return kind === "updateParams"
        ? {
            kind,
            path,
            params: [
              ...paramRows(file),
              { origin: null, name, type: "String", value: "''" },
            ],
          }
        : {
            kind,
            path,
            outputs: [
              ...outputRows(file).map((o) => ({
                ...o,
                path: o.path === "" ? name : o.path,
              })),
              { origin: null, name, type: "Channel<Path>", path: name },
            ],
          };
    }
    case "addMetroMap":
      // F-607: refused when the map exists, and real pipelines (nf-core) have one: the first draw there deletes it, so
      // the prelude's second draw adds it
      return state.model.file(METRO_MMD_PATH)
        ? { kind: "deleteFile", path: METRO_MMD_PATH }
        : { kind };
    case "regenerateMetroMap":
      // F-607: refused when the map is missing or current; a draw after another command's edit to the entry workflow
      // makes the regeneration real
      if (c.b % 2 === 0) return { kind };
      // F-724: a user's drawing is written where there is none, so the next draw regenerates over it with replaceSvg
      return state.model.file(METRO_SVG_PATH) ||
        state.model.isBinary(METRO_SVG_PATH)
        ? { kind, replaceSvg: true }
        : {
            kind: "createFile",
            path: METRO_SVG_PATH,
            text: '<svg xmlns="http://www.w3.org/2000/svg"/>\n',
          };
    case "updateMetroMap":
      // F-723: refused without a current map of the builder's own, or when nothing differs
      return {
        kind,
        ...(c.a % 2 === 0
          ? { style: "seqera" as const }
          : { legend: "none" as const }),
      };
    case "addDocsPublishing":
      // F-606: refused once set up, so only the first draw per tree is accepted
      return { kind };
    case "updateSchema": {
      // the schema as it is (none yet: an empty form), then one new top-level param
      const file = state.model.file("nextflow_schema.json")?.source;
      const form =
        file?.language === "json"
          ? formOf(readSchema(file.text))
          : { groups: [], ungrouped: [] };
      const row = {
        origin: null,
        name: `x_${c.name.toLowerCase()}`,
        type: "string" as const,
        default: null,
        description: "",
        helpText: "",
        enum: null,
        pattern: "",
        format: "" as const,
        required: c.snippet % 2 === 0,
        hidden: false,
        editable: true,
      };
      return {
        kind,
        path: "nextflow_schema.json",
        form: { ...form, ungrouped: [...form.ungrouped, row] },
      };
    }
    case "updateSamplesheetSchema": {
      // F-603: a samplesheet schema of the project (the fixed examples write one first), with one new column
      const sheet = paths
        .filter((p) => p.endsWith(".json"))
        .flatMap((path) => {
          const file = state.model.file(path)?.source;
          const form =
            file?.language === "json"
              ? readSamplesheetSchema(file.text).form
              : null;
          return form ? [{ path, form }] : [];
        });
      const target = pick(sheet, c.a);
      if (!target) return null;
      const column = {
        origin: null,
        name: `c_${c.name.toLowerCase()}`,
        type: "string" as const,
        default: null,
        description: "",
        helpText: "",
        enum: null,
        pattern: "",
        format: "" as const,
        required: c.snippet % 2 === 0,
        hidden: false,
        editable: true,
        exists: false,
        errorMessage: "",
      };
      return {
        kind,
        path: target.path,
        form: { columns: [...target.form.columns, column] },
      };
    }
    case "createSamplesheet":
    case "linkSamplesheet":
    case "unlinkSamplesheet": {
      // F-721: the params and files the Samplesheets page offers
      const entryPath =
        defaultWorkflowRef(
          createProjector(state.model, state.catalogue).workflows(),
        )?.path ?? "main.nf";
      const file = state.model.file("nextflow_schema.json")?.source;
      const view = samplesheetsView({
        model: state.model,
        entryPath,
        schema: file?.language === "json" ? readSchema(file.text) : null,
        info: createDiagnoser({
          model: state.model,
          projector: createProjector(state.model, state.catalogue),
          catalogue: { script: state.catalogue } as Catalogue,
          // only the samplesheets are read, which need no lints
          lints: { codes: [], rules: [] } as unknown as PackLints,
        }).samplesheets(),
      });
      if (kind === "unlinkSamplesheet") {
        const row = pick(view.linked, c.a);
        return row ? { kind, param: row.param } : null;
      }
      const param = pick(
        view.params.filter((p) => p.linked === null && !p.badEntry),
        c.a,
      );
      if (!param) return null;
      if (kind === "createSamplesheet")
        return {
          kind,
          param: param.name,
          path: `assets/schema_${c.name.toLowerCase()}.json`,
          columns: param.record && c.snippet % 2 === 1 ? "record" : "blank",
        };
      // half the time, a link moved from the param that has it
      const moved = c.snippet % 2 === 1 ? pick(view.linked, c.b) : undefined;
      if (moved?.path)
        return { kind, param: param.name, path: moved.path, from: moved.param };
      const sheet = pick(view.files, c.b);
      return sheet ? { kind, param: param.name, path: sheet.path } : null;
    }
    case "updateStatement": {
      // a chain gets one more operator step; a factory's first literal argument changes (F-305)
      const w = workflow((p) =>
        p.nodes.some((n) => n.kind === "chain" || n.kind === "factory"),
      );
      const nodes =
        w?.projection.nodes.filter(
          (n) => n.kind === "chain" || n.kind === "factory",
        ) ?? [];
      const node = pick(nodes, c.b);
      if (!w || !node) return null;
      const at = {
        kind: "statement",
        target: w.target,
        node: node.id,
      } as const;
      const read = formAt(state, at);
      if (!("form" in read)) return null;
      const { form } = read;
      if (form.kind === "chain")
        return {
          kind,
          target: w.target,
          node: node.id,
          form: {
            ...form,
            steps: [
              ...form.steps,
              {
                origin: null,
                kind: "step",
                operator: ["view", "collect", "flatten", "first"][
                  c.snippet % 4
                ] as string,
                args: "",
                closure: null,
              },
            ],
          },
        };
      if (form.kind !== "factory") return null;
      const first = form.args[0];
      return first && first.mode === "string"
        ? {
            kind,
            target: w.target,
            node: node.id,
            form: {
              ...form,
              args: [
                { ...first, value: `${first.value}_x` },
                ...form.args.slice(1),
              ],
            },
          }
        : null;
    }
    case "connect": {
      const w = workflow((p) => p.nodes.some((n) => n.inputs.length > 0));
      if (!w) return null;
      const outs = w.projection.nodes.flatMap((n) =>
        n.outputs.map((p) => ({ node: n.id, port: p.id })),
      );
      const ins = w.projection.nodes.flatMap((n) =>
        n.inputs.map((p) => ({ node: n.id, port: p.id })),
      );
      const from = pick(outs, c.a);
      const to = pick(ins, c.b);
      return from && to ? { kind, target: w.target, from, to } : null;
    }
    case "disconnect": {
      const w = workflow((p) =>
        p.nodes.some(
          (n) =>
            (n.kind === "call" || n.kind === "chain") &&
            n.inputs.some(
              (i) =>
                i.argument !== null && !(n.kind === "chain" && i.id === "in"),
            ),
        ),
      );
      if (!w) return null;
      // fed ports of calls and chains; a chain's receiver, emits and publishers are never disconnected
      const fed = w.projection.nodes.flatMap((n) =>
        n.kind === "call" || n.kind === "chain"
          ? n.inputs
              .filter(
                (p) =>
                  p.argument !== null && !(n.kind === "chain" && p.id === "in"),
              )
              .map((p) => ({ node: n.id, port: p.id }))
          : [],
      );
      const port = pick(fed, c.b);
      return port ? { kind, target: w.target, port } : null;
    }
    case "insertOperator": {
      // an input fed by a direct edge of a channel or value; the operators are ones both can take, and `filter` and
      // `collect` keep the refusals for the other kind in play
      const fed = (p: Projection) =>
        p.edges.filter((e) => e.direct && e.type.dataflow !== "plain");
      const w = workflow((p) => fed(p).length > 0);
      const edge = w && pick(fed(w.projection), c.b);
      const operator = ["map", "view", "filter", "collect"][c.snippet % 4];
      return w && edge && operator
        ? { kind, target: w.target, to: edge.to, operator }
        : null;
    }
    case "deleteNode": {
      const w = workflow((p) => p.nodes.length > 0);
      const n = w && pick(w.projection.nodes, c.b);
      return w && n ? { kind, target: w.target, node: n.id } : null;
    }
    case "deleteNodes": {
      // one to three nodes of one workflow, from `b` on
      const w = workflow((p) => p.nodes.length > 0);
      if (!w) return null;
      const all = w.projection.nodes;
      const nodes = [0, 1, 2]
        .slice(0, 1 + (c.a % 3))
        .flatMap((i) => all[(c.b + i * 5) % all.length]?.id ?? []);
      return { kind, target: w.target, nodes };
    }
    case "renameDeclaration": {
      const decls = scripts.flatMap((path) =>
        [...(state.model.file(path)?.declarations.keys() ?? [])].map(
          (name) => ({ path, name }),
        ),
      );
      const d = pick(decls, c.a);
      return d ? { kind, ...d, newName: c.name } : null;
    }
    case "replaceFileText": {
      const path = pick(paths, c.a);
      if (!path) return null;
      const file = state.model.file(path)?.source as SourceFile;
      const text = file.text;
      const at = c.a % (text.length + 1);
      const variant = c.snippet % 4;
      let next: string;
      if (variant === 0)
        next =
          text.slice(0, at) +
          text.slice(Math.min(text.length, at + (c.b % 40)));
      else if (variant === 1)
        next =
          text.slice(0, at) +
          (SNIPPETS[c.b % SNIPPETS.length] as string) +
          text.slice(at);
      else if (
        variant === 2 &&
        file.language === "nextflow" &&
        file.status === "modelled" &&
        file.ast
      )
        next = state.parser.printer.printScript(file.ast, {
          layout: state.parser.printer.createLayout(text),
        }).text;
      else next = `${text}\n// note\n`;
      return { kind, path, text: next };
    }
    case "setConfigOption":
    case "removeConfigOption":
    case "addConfigBlock":
    case "addConfigPlugin":
    case "removeConfigPlugin": {
      const configs = paths.filter(
        (p) => state.model.file(p)?.source.language === "config",
      );
      const path = pick(configs, c.a);
      if (!path) return null;
      const context: ConfigContext = {
        profile: c.b % 5 === 0 ? (pick(CONFIG_PROFILES, c.a) ?? null) : null,
        selector: null,
      };
      const chosen = pick(CONFIG_OPTIONS, c.b);
      if (!chosen) return null;
      const [option, value] = chosen;
      if (kind === "setConfigOption")
        return { kind, path, context, option, value };
      if (kind === "removeConfigOption") {
        // an option the file sets at its top level, when it has one
        const file = state.model.file(path)?.source;
        const present =
          file?.language === "config" && file.ast
            ? configOptionNames(file.ast)
            : [];
        return {
          kind,
          path,
          context:
            present.length > 0 ? { profile: null, selector: null } : context,
          option: pick(present, c.b) ?? option,
        };
      }
      if (kind === "addConfigBlock")
        return { kind, path, context, scope: [option[0] as string] };
      if (kind === "removeConfigPlugin") {
        // a plugin the file has, when it has one
        const file = state.model.file(path)?.source;
        const present =
          file?.language === "config" && file.ast
            ? plugins(file.ast).flatMap(({ node }) =>
                node.args[0]?.kind === "String" ? [node.args[0].value] : [],
              )
            : [];
        const id = pick(present, c.a) ?? pick(CONFIG_PLUGINS, c.a + c.b);
        return id ? { kind, path, id } : null;
      }
      const id = pick(CONFIG_PLUGINS, c.a + c.b);
      return id ? { kind, path, id } : null;
    }
    case "addInclude": {
      // a declaration of another script, as it is when the caller doesn't bind its name, else under a fresh alias
      const caller = pick(scripts, c.a);
      if (!caller) return null;
      const decls = scripts
        .filter((p) => p !== caller)
        .flatMap((path) =>
          [...(state.model.file(path)?.declarations.keys() ?? [])].map(
            (name) => ({ path, name }),
          ),
        );
      const d = pick(decls, c.b);
      if (!d) return null;
      const taken = new Set(state.model.file(caller)?.scope.keys() ?? []);
      // F-414: a pipeline is included as `workflow as NAME`, with its params type when it has a params block
      if (d.name === "workflow") {
        const alias = freshName(`PIPE_${c.name.toUpperCase()}`, taken);
        const hasParams =
          state.model.file(d.path)?.declarations.get("params")?.pipeline ===
          true;
        return {
          kind,
          caller,
          name: d.name,
          alias,
          ...(hasParams
            ? {
                paramsAlias: freshName(
                  `Pipe${c.name.toLowerCase()}Params`,
                  taken,
                ),
              }
            : {}),
          source: relativeSource(caller, d.path),
        };
      }
      return {
        kind,
        caller,
        name: d.name,
        alias: taken.has(d.name) ? freshName(`${d.name}_2`, taken) : null,
        source: relativeSource(caller, d.path),
      };
    }
    case "insertRegistryModule": {
      // F-504: a fixture module from the registry snapshot into a script, under a fresh alias when the name is bound;
      // a folder the project already has is reused (no bundle)
      const caller = pick(scripts, c.a);
      const module = pick(Object.keys(FIXTURE_VERSIONS), c.b);
      if (!caller || !module) return null;
      const bundle = bundleOf(module);
      const component = componentOf(module);
      const taken = new Set(state.model.file(caller)?.scope.keys() ?? []);
      const { found } = registryFolderOf(state, caller, module);
      return {
        kind,
        caller,
        module,
        component,
        alias: taken.has(component) ? freshName(component, taken) : null,
        bundle: found ? null : bundle,
      };
    }
    case "addIncludeConfig": {
      // F-414: another config file of the project, not yet included, that doesn't include this one back
      const configs = paths.filter(
        (p) =>
          state.model.file(p)?.source.language === "config" &&
          !isManagedPath(p) &&
          outermostRegistryFolder(p, registryFoldersOf(state.model)) === null,
      );
      const path = pick(configs, c.a);
      if (!path) return null;
      const includes = (from: string, to: string) =>
        state.model
          .file(from)
          ?.includes.some(
            (i) =>
              i.kind === "config" &&
              i.target.kind === "file" &&
              i.target.path === to,
          ) === true;
      const target = pick(
        configs.filter(
          (p) => p !== path && !includes(path, p) && !includes(p, path),
        ),
        c.b,
      );
      return target
        ? { kind, path, source: relativeSource(path, target) }
        : null;
    }
    case "importFolder": {
      // F-414: a small pipeline folder with a typed script, a comment-only one and a README (binary files are covered by import-folder.test.ts: the harness snapshots text only)
      const folder = `pipelines/${c.name.toLowerCase()}`;
      if (newFolderProblem(folder, state.model.tree) !== null) return null;
      return {
        kind,
        folder,
        files: [
          {
            path: "main.nf",
            text: "nextflow.enable.types = true\n\nworkflow {\n}\n",
          },
          { path: "workflows/odd.nf", text: "// helper\n" },
          { path: "README.md", text: "Imported.\n" },
        ],
      };
    }
    case "makeLocalCopy": {
      // F-506: a registry folder that isn't nested in another; none on trees without one
      const folders = registryFoldersOf(state.model);
      const top = folders.filter(
        (f) => outermostRegistryFolder(f.path, folders) === null,
      );
      const folder = pick(top, c.a);
      return folder ? { kind, folder: folder.path } : null;
    }
    case "updateRegistryModule": {
      // F-507: a top registry folder of a fixture module gets a release that adds one file, so it differs from what is
      // installed; refused (and so not drawn) when the folder is modified, untracked or not a fixture module
      const folders = registryFoldersOf(state.model);
      const top = folders.filter(
        (f) =>
          f.module in FIXTURE_VERSIONS &&
          outermostRegistryFolder(f.path, folders) === null,
      );
      const folder = pick(top, c.a);
      if (!folder) return null;
      const base = bundleOf(folder.module);
      return {
        kind,
        folder: folder.path,
        bundle: {
          ...base,
          version: `${base.version}-next`,
          files: [...base.files, { path: "CHANGELOG.txt", text: "next\n" }],
        },
      };
    }
    case "createFile": {
      // the fixed examples (snippet 4 and up; random draws stop at 3) also write a typed script with an entry workflow,
      // which the typed-only kinds need on a legacy tree (F-314)
      // snippet 7 writes a legacy module with a process the migration rule accepts, for migrateProcess (F-322)
      if (c.snippet % 8 === 7)
        return {
          kind,
          path: `legacy_${c.name.toLowerCase()}.nf`,
          text: `process ${c.name} {\n    input:\n    val x\n    path reads\n\n    output:\n    path 'out.txt', emit: out\n\n    script:\n    """\n    echo \${x} > out.txt\n    """\n}\n`,
        };
      // F-604: a meta.yml next to the process createProcess writes for the same name, for the meta.yml commands
      if (c.snippet % 8 === 6)
        return {
          kind,
          path: `modules/local/${c.name.toLowerCase()}/meta.yml`,
          text: `name: ${c.name.toLowerCase()}\ndescription: A module\nkeywords:\n  - one\ninput:\n  - name: x\n    type: string\n    description: The first input\n`,
        };
      // F-603: a samplesheet schema, for updateSamplesheetSchema. Snippet 5 used to write a typed script, like 4; 4 still does
      // (7 and 6 above are the legacy module and the meta.yml), so the typed-only kinds keep a snippet that reaches them
      if (c.snippet % 8 === 5)
        return {
          kind,
          path: `assets/schema_${c.name.toLowerCase()}.json`,
          text: '{\n  "type": "array",\n  "items": {\n    "type": "object",\n    "required": ["id"],\n    "properties": {\n      "id": {\n        "type": "string"\n      }\n    }\n  }\n}\n',
        };
      if (c.snippet % 8 >= 4)
        return {
          kind,
          path: `typed_${c.name.toLowerCase()}.nf`,
          text: "nextflow.enable.types = true\n\nworkflow {\n}\n",
        };
      const ext = [".nf", ".config", ".md", "/.gitkeep"][c.snippet % 4];
      return { kind, path: `${c.name.toLowerCase()}${ext}` };
    }
    case "moveFile": {
      // a script, or the folder holding it, moved under a new top-level folder
      // (a file that already has a problem would be refused as a new file with one, AR-24)
      const path = pick(
        paths.filter(
          (p) =>
            !isManagedPath(p) &&
            p !== "main.nf" &&
            state.model.file(p)?.source.problems.length === 0,
        ),
        c.a,
      );
      if (!path) return null;
      const folder = folderOf(path);
      const from = c.b % 2 === 0 && folder !== "" ? folder : path;
      return {
        kind,
        path: from,
        newPath: `moved_${c.name.toLowerCase()}/${from.split("/").pop()}`,
      };
    }
    case "deleteFile": {
      // F-313: a file, or the folder holding it (never the root main.nf or .nf-builder/)
      const path = pick(
        paths.filter((p) => !isManagedPath(p) && p !== "main.nf"),
        c.a,
      );
      if (!path) return null;
      const folder = folderOf(path);
      return {
        kind,
        path: c.b % 2 === 0 && folder !== "" ? folder : path,
      };
    }
    case "updateDeclaration": {
      // F-323: a record or a function, its form read back, with one change (a third of the draws, when the tree has one)
      if (c.b % 12 >= 8) {
        const edit = recordOrFunctionEdit(state, scripts, c);
        if (edit) return edit;
      }
      // a process, its form read back, with one random change to a row or a text
      const procs = scripts.flatMap((path) =>
        [...(state.model.file(path)?.declarations.entries() ?? [])].flatMap(
          ([name, { declaration }]) =>
            declaration.kind === "Process" ? [{ path, name, declaration }] : [],
        ),
      );
      const p = pick(procs, c.a);
      if (!p) return null;
      if (!p.declaration.typed) {
        // F-306: a legacy process's form, with one change that keeps it legacy
        const legacy = legacyProcessForm(
          state.model.file(p.path)?.source as ScriptSourceFile,
          p.declaration,
          state.catalogue,
        );
        const lower = c.name.toLowerCase();
        const edited = (
          [
            { ...legacy, description: `Note ${c.name}.` },
            {
              ...legacy,
              inputs: [
                ...legacy.inputs,
                {
                  origin: null,
                  kind: "qualified",
                  qualifier: "val",
                  arg: lower,
                  options: "",
                  components: [],
                  description: "",
                },
              ],
            },
            {
              ...legacy,
              directives: [
                ...legacy.directives,
                {
                  origin: null,
                  kind: "named",
                  name: "cpus",
                  mode: "expression",
                  args: String(c.snippet + 1),
                  deprecated: false,
                  known: true,
                },
              ],
            },
            { ...legacy, inputs: legacy.inputs.slice(0, -1) },
            { ...legacy, outputs: legacy.outputs.slice(0, -1) },
            { ...legacy, stub: legacy.stub === null ? "'stub'" : null },
            {
              ...legacy,
              script: {
                ...legacy.script,
                text: `${legacy.script.text}\n// note`,
              },
            },
            {
              ...legacy,
              outputs: [
                ...legacy.outputs,
                {
                  origin: null,
                  kind: "qualified",
                  qualifier: "path",
                  arg: `'${lower}.txt'`,
                  options: "",
                  components: [],
                  emit: lower,
                  optional: c.snippet % 2 === 0,
                  topic: "",
                  description: "",
                },
              ],
            },
          ] as LegacyProcessForm[]
        )[c.b % 8] as LegacyProcessForm;
        if (JSON.stringify(edited) === JSON.stringify(legacy)) return null;
        return { kind, path: p.path, name: p.name, form: edited };
      }
      const form = processForm(
        state.model.file(p.path)?.source as ScriptSourceFile,
        p.declaration,
        state.catalogue,
      );
      const lower = c.name.toLowerCase();
      const changed: TypedProcessForm = (
        [
          { ...form, description: `Note ${c.name}.` },
          {
            ...form,
            inputs: [
              ...form.inputs,
              {
                origin: null,
                kind: "named",
                name: lower,
                type: "String",
                nullable: c.snippet % 2 === 0,
                description: "",
              },
            ],
          },
          {
            ...form,
            directives: [
              ...form.directives,
              {
                origin: null,
                kind: "named",
                name: "cpus",
                args: String(c.snippet + 1),
                deprecated: false,
                known: true,
              },
            ],
          },
          { ...form, inputs: form.inputs.slice(0, -1) },
          { ...form, outputs: form.outputs.slice(0, -1) },
          { ...form, stub: form.stub === null ? "'stub'" : null },
          {
            ...form,
            script: { ...form.script, text: `${form.script.text}\n// note` },
          },
          { ...form, outputs: [...form.outputs].reverse() },
        ] as TypedProcessForm[]
      )[c.b % 8] as TypedProcessForm;
      // a "change" that leaves the form as it was (reversing one output, dropping from an empty list) is no edit
      if (JSON.stringify(changed) === JSON.stringify(form)) return null;
      return { kind, path: p.path, name: p.name, form: changed };
    }
    case "updateInclude": {
      // F-323: an include of a project file, its form read back, with an alias given to an entry that can have one, or an
      // unused entry removed
      const includes = scripts.flatMap((path) =>
        (state.model.file(path)?.includes ?? []).flatMap((inc, index) =>
          inc.kind === "script" && inc.target.kind === "file"
            ? [{ path, index, inc }]
            : [],
        ),
      );
      const p = pick(includes, c.a);
      if (!p) return null;
      const form = includeForm(p.inc.node, p.inc.target);
      const file = state.model.file(p.path)?.source as ScriptSourceFile;
      const lower = c.name.toLowerCase();
      const rows = form.entries.filter((e) => {
        const d = p.inc.entries[e.origin ?? -1];
        return (
          d !== undefined &&
          !d.pipeline &&
          d.declaration !== null &&
          d.declaration.kind !== "Record" &&
          d.declaration.kind !== "Enum"
        );
      });
      const used = (name: string) =>
        referenceEdits(file, name, name).length > 0;
      const row = pick(rows, c.b);
      const edited =
        c.snippet % 2 === 0 && row
          ? {
              ...form,
              entries: form.entries.map((e) =>
                e === row ? { ...e, alias: `${e.name}_${lower}` } : e,
              ),
            }
          : form.entries.length > 1
            ? {
                ...form,
                entries: form.entries.filter(
                  (e, i) =>
                    i !== c.b % form.entries.length ||
                    used(e.alias === "" ? e.name : e.alias),
                ),
              }
            : null;
      if (edited === null || JSON.stringify(edited) === JSON.stringify(form))
        return null;
      return { kind, path: p.path, index: p.index, form: edited };
    }
    case "setModuleSpecField":
    case "updateModuleSpec": {
      // F-604: a meta.yml of the project (the fixed examples write one next to a new process)
      const meta = pick(
        paths.filter((p) => p.endsWith("/meta.yml") || p === "meta.yml"),
        c.a,
      );
      if (!meta) return null;
      return kind === "updateModuleSpec"
        ? { kind, path: meta }
        : { kind, path: meta, field: ["description"], value: `Edited ${c.b}` };
    }
    case "migrateProcess": {
      // F-322: a legacy process the migration rule accepts, every input typed String (Path for a path)
      const legacy = scripts.flatMap((path) =>
        [...(state.model.file(path)?.declarations.entries() ?? [])].flatMap(
          ([name, { declaration }]) =>
            declaration.kind === "Process" &&
            !declaration.typed &&
            migrationBlock(state.model, path, declaration, state.catalogue) ===
              null
              ? [{ path, name, declaration }]
              : [],
        ),
      );
      const p = pick(legacy, c.a);
      if (!p) return null;
      const form = legacyProcessForm(
        state.model.file(p.path)?.source as ScriptSourceFile,
        p.declaration,
        state.catalogue,
      );
      return {
        kind,
        path: p.path,
        name: p.name,
        types: migrationInputs(form).map((i) => ({
          name: i.name,
          type: i.type === "" ? "String" : i.type,
        })),
      };
    }
    case "replaceDeclaration": {
      // F-304: a typed process's own text with one random change that keeps it a typed process
      const procs = scripts.flatMap((path) =>
        [...(state.model.file(path)?.declarations.entries() ?? [])].flatMap(
          ([name, { declaration }]) =>
            declaration.kind === "Process" && declaration.typed
              ? [{ path, name, declaration }]
              : [],
        ),
      );
      const p = pick(procs, c.a);
      if (!p) return null;
      const { text } = declarationSource(
        state.model.file(p.path)?.source as ScriptSourceFile,
        p.declaration,
      );
      const changed = [
        `// note ${c.name}\n${text}`,
        text.replace(/process (\w+) \{/, "process $1 {\n    cpus 2\n"),
        `// ${c.name}\n// again\n${text}`,
        `${text}\n// after ${c.name}`,
      ][c.b % 4] as string;
      return {
        kind,
        at: { kind: "declaration", path: p.path, name: p.name },
        text: changed,
      };
    }
    default:
      return null;
  }
}

/** An `UpdateDeclaration` of a record or a function of the project: one field or parameter added, removed, renamed or reordered, or a body or return type changed (F-323). */
function recordOrFunctionEdit(
  state: EditState,
  scripts: readonly string[],
  c: Choice,
): EditCommand | null {
  const items = scripts.flatMap((path) =>
    [...(state.model.file(path)?.declarations.entries() ?? [])].flatMap(
      ([name, { declaration }]) =>
        declaration.kind === "Record" || declaration.kind === "Function"
          ? [{ path, name, declaration }]
          : [],
    ),
  );
  const d = pick(items, c.a);
  if (!d) return null;
  const file = state.model.file(d.path)?.source as ScriptSourceFile;
  const lower = c.name.toLowerCase();
  const kind = "updateDeclaration";
  if (d.declaration.kind === "Record") {
    const form = recordForm(file, d.declaration);
    const fields = form.fields;
    const edited = [
      {
        ...form,
        fields: [
          ...fields,
          { origin: null, name: `f_${lower}`, type: "String" },
        ],
      },
      { ...form, fields: fields.slice(0, -1) },
      {
        ...form,
        fields: fields.map((f, i) =>
          i === 0 ? { ...f, name: `${f.name}_x` } : f,
        ),
      },
      { ...form, fields: [...fields].reverse() },
    ][c.snippet % 4] as RecordForm;
    if (JSON.stringify(edited) === JSON.stringify(form)) return null;
    return { kind, path: d.path, name: d.name, form: edited };
  }
  if (d.declaration.kind !== "Function") return null;
  const form = functionForm(file, d.declaration);
  const edited = [
    {
      ...form,
      params: [
        ...form.params,
        { origin: null, kind: "named", name: `p_${lower}`, type: "" },
      ],
    },
    { ...form, body: `${form.body}\n// note` },
    { ...form, returnType: form.legacyReturn ? form.returnType : "String" },
    { ...form, params: [...form.params].reverse() },
  ][c.snippet % 4] as FunctionForm;
  if (JSON.stringify(edited) === JSON.stringify(form)) return null;
  return { kind, path: d.path, name: d.name, form: edited };
}

const mixedStyle = (file: SourceFile | undefined): boolean => {
  if (file?.ast?.kind !== "Script") return false;
  const styles = definitionStyles(file.ast);
  return (
    (styles.typed.length > 0 && styles.legacy.length > 0) ||
    styles.tagged.length > 0 ||
    file.problems.some((p) => p.code === MIXED_DEFINITIONS)
  );
};

const overlaps = (r: { start: number; end: number }, e: TextEdit): boolean =>
  e.start === e.end
    ? r.start < e.start && e.start < r.end
    : r.start < e.end && e.start < r.end;

const shifter = (edits: readonly TextEdit[]) => (offset: number) =>
  edits.reduce(
    (at, e) => (e.end <= offset ? at + e.text.length - (e.end - e.start) : at),
    offset,
  );

const workflowDef = (
  file: SourceFile | undefined,
  name: string | null,
): WorkflowDef | undefined =>
  file?.ast?.kind === "Script"
    ? file.ast.body.find(
        (i): i is WorkflowDef =>
          i.kind === "Workflow" && (i.name?.name ?? null) === name,
      )
    : undefined;

/** AR-22: what an edit to one file leaves alone. */
function checkUntouched(
  before: SourceFile,
  after: SourceFile,
  edits: readonly TextEdit[],
  label: string,
  skip: (item: ScriptItem) => boolean = () => false,
) {
  const shift = shifter(edits);
  if (before.ast?.kind === "Script")
    for (const item of before.ast.body) {
      if (skip(item) || edits.some((e) => overlaps(itemSpan(item), e)))
        continue;
      const start = shift(item.range.start);
      const found =
        after.ast?.kind === "Script"
          ? after.ast.body.find((i) => i.range.start === start)
          : undefined;
      expect(
        found,
        `${label}: item ${item.kind} at ${item.range.start} survives`,
      ).toBeDefined();
      expect(
        diffNodes(item, found),
        `${label}: item ${item.kind} at ${item.range.start} is equivalent`,
      ).toBeNull();
    }
  for (const comment of before.comments) {
    if (edits.some((e) => overlaps(comment.range, e))) continue;
    const start = shift(comment.range.start);
    expect(
      after.comments.some(
        (c) => c.range.start === start && c.text === comment.text,
      ),
      `${label}: comment ${JSON.stringify(comment.text)} survives`,
    ).toBe(true);
  }
}

function checkAccepted(
  state: EditState,
  command: EditCommand,
  patches: readonly TextPatch[],
  files: readonly { path: string; text: string | null }[],
) {
  const label = command.kind;
  const parsed = new Map<string, SourceFile>();
  for (const f of files) {
    if (f.text === null) continue;
    const before = state.model.file(f.path)?.source;
    const after = createSourceFile(f.path, f.text, state.parser);
    parsed.set(f.path, after);
    // (a2) a modelled file stays modelled, and a new file is modelled
    if ((!before && after.status !== "plain") || before?.status === "modelled")
      expect(after.status, `${label}: ${f.path} is still modelled`).toBe(
        "modelled",
      );
    // (a) AR-24: no problem the file didn't have; new files are clean
    const have = new Map<string, number>();
    for (const k of before ? problemKeys(before) : [])
      have.set(k, (have.get(k) ?? 0) + 1);
    for (const k of problemKeys(after)) {
      const n = have.get(k) ?? 0;
      expect(n, `${label}: new problem in ${f.path}: ${k}`).toBeGreaterThan(0);
      have.set(k, n - 1);
    }
    // (c) LA-13
    if (after.language === "nextflow" && mixedStyle(after))
      expect(mixedStyle(before), `${label}: ${f.path} became mixed`).toBe(true);
  }
  // F-322 ADR-0007: no command but migrateProcess turns a legacy process into a typed one (replaceFileText writes any text)
  if (command.kind !== "migrateProcess" && command.kind !== "replaceFileText")
    for (const [path, after] of parsed) {
      const was = state.model.file(path)?.source.ast;
      if (was?.kind !== "Script" || after.ast?.kind !== "Script") continue;
      for (const item of was.body)
        if (item.kind === "Process" && !item.typed)
          expect(
            after.ast.body.some(
              (i) =>
                i.kind === "Process" &&
                i.name.name === item.name.name &&
                i.typed,
            ),
            `${label}: ${item.name.name} stays legacy`,
          ).toBe(false);
    }
  // (b) AR-22 protects what a command doesn't target. ReplaceFileText targets the whole file (plan 4.1(b)), so for it
  // the check is that every other file is untouched (asserted in the switch below: it patches only its own path).
  for (const patch of patches) {
    if (patch.kind !== "edit") continue;
    if (command.kind === "replaceFileText" && patch.path === command.path)
      continue;
    const before = state.model.file(patch.path)?.source as SourceFile;
    const after = parsed.get(patch.path) as SourceFile;
    // F-322: the migrated process itself changes even when only the types flag is inserted in front of it
    checkUntouched(
      before,
      after,
      patch.edits,
      `${label} ${patch.path}`,
      (item) =>
        command.kind === "migrateProcess" &&
        item.kind === "Process" &&
        item.name.name === command.name,
    );
  }
  switch (command.kind) {
    case "addCall":
    case "addStatements":
    case "addFactory":
    case "insertOperator":
    case "updateStatement":
    case "addTake":
    case "addEmit":
    case "connect":
    case "disconnect":
    case "deleteNode":
    case "deleteNodes": {
      expect(patches.map((p) => p.path)).toEqual([command.target.path]);
      const before = state.model.file(command.target.path)?.source;
      const def = workflowDef(before, command.target.workflow);
      const patch = patches[0];
      if (!def || patch?.kind !== "edit") throw new Error("no target workflow");
      const span = itemSpan(def);
      for (const e of patch.edits) {
        expect(
          e.start,
          `${label}: edit inside the workflow`,
        ).toBeGreaterThanOrEqual(span.start);
        expect(e.end).toBeLessThanOrEqual(span.end);
      }
      // (d) AddCall keeps the other statements
      if (command.kind === "addCall") {
        const after = workflowDef(
          parsed.get(command.target.path),
          command.target.workflow,
        );
        const old = def.main?.items ?? [];
        const now = after?.main?.items ?? [];
        expect(now.length, "addCall adds one statement").toBe(old.length + 1);
        expect(structure(now.slice(0, old.length))).toEqual(structure(old));
      }
      // F-315: AddStatements keeps the other statements and adds the text's
      if (command.kind === "addStatements") {
        const after = workflowDef(
          parsed.get(command.target.path),
          command.target.workflow,
        );
        const old = def.main?.items ?? [];
        const now = after?.main?.items ?? [];
        expect(now.length, "addStatements adds statements").toBeGreaterThan(
          old.length,
        );
        expect(structure(now.slice(0, old.length))).toEqual(structure(old));
      }
      // F-307: AddTake and AddEmit add exactly one item to their section and keep the rest of the workflow
      if (command.kind === "addTake" || command.kind === "addEmit") {
        const after = workflowDef(
          parsed.get(command.target.path),
          command.target.workflow,
        );
        const key = command.kind === "addTake" ? "takes" : "emits";
        const old = def[key]?.items ?? [];
        const now = after?.[key]?.items ?? [];
        expect(now.length, `${command.kind} adds one item`).toBe(
          old.length + 1,
        );
        expect(structure(now.slice(0, old.length))).toEqual(structure(old));
        expect(structure(after?.main)).toEqual(structure(def.main));
        expect(after?.typed).toBe(def.typed);
      }
      break;
    }
    case "removeTake":
    case "removeEmit": {
      // F-316: the workflow's own file is patched, each edit (it, and the call sites') lies within one top-level item,
      // the section loses exactly its item and the body stays
      expect(patches.map((p) => p.path)).toContain(command.target.path);
      for (const patch of patches) {
        if (patch.kind !== "edit") throw new Error("edits only");
        const before = state.model.file(patch.path)?.source as SourceFile;
        const items = before.ast?.kind === "Script" ? before.ast.body : [];
        for (const e of patch.edits)
          expect(
            items.some((i) => {
              const span = itemSpan(i);
              return e.start >= span.start && e.end <= span.end;
            }),
            `${label}: edit in ${patch.path} lies within one item`,
          ).toBe(true);
      }
      const before = workflowDef(
        state.model.file(command.target.path)?.source,
        command.target.workflow,
      );
      const after = workflowDef(
        parsed.get(command.target.path),
        command.target.workflow,
      );
      const key = command.kind === "removeTake" ? "takes" : "emits";
      expect(
        after?.[key]?.items.length ?? 0,
        `${command.kind} removes one item`,
      ).toBe((before?.[key]?.items.length ?? 0) - 1);
      expect(structure(after?.main)).toEqual(structure(before?.main));
      break;
    }
    case "createProcess":
    case "createWorkflow":
    case "createAgent":
    case "createRecord":
    case "createFunction":
    case "insertRegistryModule":
    case "addInclude": {
      const at = "caller" in command ? command.caller : command.path;
      // F-504: besides the caller's include, only creates
      if (command.kind === "insertRegistryModule")
        for (const p of patches)
          if (p.path !== at)
            expect(p.kind, `${label}: ${p.path}`).toBe("create");
      const patch = patches.find((p) => p.path === at);
      const before = state.model.file(at)?.source as ScriptSourceFile;
      const boundaries = new Set<number>([0, before.text.length]);
      for (const item of before.ast?.body ?? []) {
        boundaries.add(itemSpan(item).start);
        boundaries.add(itemSpan(item).end);
      }
      if (patch?.kind !== "edit") throw new Error("no caller edit");
      for (const e of patch.edits) {
        expect(e.start).toBe(e.end);
        expect(boundaries.has(e.start), "include at an item boundary").toBe(
          true,
        );
      }
      break;
    }
    case "updateInclude":
      // F-323: the include and the uses of a changed alias are all in the file's own text
      expect(patches.map((p) => p.path)).toEqual([command.path]);
      break;
    case "renameDeclaration":
      for (const patch of patches) {
        if (patch.kind !== "edit") throw new Error("rename edits only");
        const text = state.model.file(patch.path)?.source.text as string;
        for (const e of patch.edits) {
          expect(text.slice(e.start, e.end)).toBe(command.name);
          expect(e.text).toBe(command.newName);
        }
      }
      break;
    case "replaceFileText":
      expect(patches.map((p) => p.path)).toEqual(
        patches.length === 0 ? [] : [command.path],
      );
      break;
    case "editDocs": {
      // F-726: one edit of the schema or of the script the target names
      const path =
        command.target.kind === "declaration"
          ? command.target.path
          : "nextflow_schema.json";
      expect(patches.map((p) => p.path)).toEqual(
        patches.length === 0 ? [] : [path],
      );
      for (const p of patches)
        expect(p.kind === "edit" && p.edits.length).toBeTruthy();
      break;
    }
    case "addIncludeConfig": {
      // F-414: one insertion in the config file, of an includeConfig statement
      expect(patches.map((p) => p.path)).toEqual([command.path]);
      const patch = patches[0];
      if (patch?.kind !== "edit") throw new Error("no config edit");
      expect(patch.edits.length).toBe(1);
      expect(patch.edits[0]?.text).toContain("includeConfig ");
      break;
    }
    case "importFolder":
      // F-414: only creates, all under the folder, one per file
      expect(patches.length).toBe(command.files.length);
      for (const p of patches) {
        expect(p.kind).toBe("create");
        expect(p.path.startsWith(`${command.folder}/`)).toBe(true);
      }
      break;
    case "createFile":
      expect(patches).toEqual([
        { kind: "create", path: command.path, text: command.text ?? "" },
      ]);
      break;
    case "moveFile": {
      // F-303: every moved file is deleted and created once; the other patches only edit
      const deleted = patches.filter((p) => p.kind === "delete");
      const created = patches.filter((p) => p.kind === "create");
      expect(created.length, `${label}: one create per delete`).toBe(
        deleted.length,
      );
      expect(deleted.length).toBeGreaterThan(0);
      for (const p of created)
        expect(p.path.startsWith(command.newPath)).toBe(true);
      break;
    }
    case "deleteFile": {
      // F-313: only deletes, each of a file at or under the path
      expect(patches.length).toBeGreaterThan(0);
      for (const p of patches) {
        expect(p.kind).toBe("delete");
        expect(
          p.path === command.path || p.path.startsWith(`${command.path}/`),
        ).toBe(true);
      }
      break;
    }
    case "setModuleSpecField":
    case "updateModuleSpec": {
      // F-604: only the meta.yml is patched
      expect(patches.map((p) => p.path)).toEqual([command.path]);
      break;
    }
    case "migrateProcess": {
      // F-322: the process's file is patched, and the process is typed afterwards
      expect(patches.map((p) => p.path)).toContain(command.path);
      const file = parsed.get(command.path);
      const def =
        file?.ast?.kind === "Script"
          ? file.ast.body.find(
              (i) => i.kind === "Process" && i.name.name === command.name,
            )
          : undefined;
      expect(
        def?.kind === "Process" && def.typed,
        `${label}: the process is typed`,
      ).toBe(true);
      break;
    }
    case "replaceDeclaration":
    case "updateDeclaration": {
      // F-303: the process's own file is patched, and each edit (it, and the call sites') is one top-level item
      expect(patches.map((p) => p.path)).toContain(
        command.kind === "updateDeclaration"
          ? command.path
          : command.at.kind === "declaration"
            ? command.at.path
            : "",
      );
      for (const patch of patches) {
        if (patch.kind !== "edit") throw new Error("edits only");
        const before = state.model.file(patch.path)?.source as SourceFile;
        const items = before.ast?.kind === "Script" ? before.ast.body : [];
        for (const e of patch.edits)
          expect(
            items.some((i) => {
              const span = itemSpan(i);
              return e.start >= span.start && e.end <= span.end;
            }),
            `${label}: edit in ${patch.path} lies within one item`,
          ).toBe(true);
      }
      // F-306 UX-45: a legacy process stays legacy, in a file that gains no types flag
      if (
        command.kind === "updateDeclaration" &&
        command.form.kind === "legacyProcess"
      ) {
        const file = parsed.get(command.path);
        const def =
          file?.ast?.kind === "Script"
            ? file.ast.body.find(
                (i) => i.kind === "Process" && i.name.name === command.name,
              )
            : undefined;
        expect(def?.kind, `${label}: the process is found`).toBe("Process");
        expect(
          def?.kind === "Process" && def.typed,
          `${label}: stays legacy`,
        ).toBe(false);
        if (
          !state.model.file(command.path)?.source.text.includes("enable.types")
        )
          expect(file?.text, `${label}: no types flag added`).not.toContain(
            "enable.types",
          );
      }
      break;
    }
  }
}

/** Puts the model back to `base`, so runs stay independent. */
export function reset(state: EditState, base: ReadonlyMap<string, string>) {
  for (const p of state.model.paths())
    if (!base.has(p)) state.model.deleteFile(p);
  for (const [p, text] of base)
    if (state.model.file(p)?.source.text !== text) state.model.setFile(p, text);
}

/** The service loads the pack's docs-publishing data before `addDocsPublishing`; the harness does the same (F-606). */
const DOCS_PUBLISHING = await docsPublishingFor(
  installedPackVersions()[0] as string,
);
export const withDocs = (state: EditState, command: EditCommand): EditState =>
  command.kind === "addDocsPublishing"
    ? { ...state, docsPublishing: DOCS_PUBLISHING }
    : state;

/** One random sequence; throws (through `expect`) on a violated invariant. Leaves the model changed: call `reset`. */
export function runSequence(
  state: EditState,
  choices: readonly Choice[],
  stats: Stats,
) {
  const base = snapshot(state);
  const history: (readonly TextPatch[])[] = [];
  for (const choice of choices) {
    const command = buildCommand(state, choice);
    if (!command) {
      stats.skipped += 1;
      continue;
    }
    const before = snapshot(state);
    const result = applyCommand(withDocs(state, command), command);
    if (!result.ok) {
      // (a) AR-24: refused means a message and no change
      expect(
        result.message.length,
        `${command.kind} refusal has a message`,
      ).toBeGreaterThan(0);
      expect(snapshot(state)).toEqual(before);
      stats.count(stats.refused, `${command.kind}:${result.code}`);
      // a refusal of a command's own making is a bug: only a comment the reprint would lose is an expected `internal`
      if (result.code === "internal")
        expect(
          result.message,
          `${command.kind} refused as internal: ${result.message}`,
        ).toMatch(/drop the comment/);
      if (result.code === "does-not-parse") {
        // a config command refuses a file that was already broken, saying so; it never produces a result that doesn't parse
        if (command.kind === "replaceFileText") continue;
        expect(
          result.message,
          `${command.kind} produced a result that doesn't parse: ${result.message}`,
        ).toMatch(/can't work around/);
        expect(command.kind).toMatch(/Config/);
      }
      continue;
    }
    checkAccepted(state, command, result.patches, result.files);
    stats.count(stats.accepted, command.kind);
    if (
      command.kind === "regenerateMetroMap" &&
      result.patches.some(
        (p) => p.kind === "delete" && p.path === METRO_SVG_PATH,
      )
    )
      stats.count(stats.accepted, REPLACED_SVG);
    commit(state, result);
    history.push(result.inverse);
  }
  // AR-23: the inverses, newest first, restore the exact bytes and paths
  let current = snapshot(state);
  for (const inverse of history.reverse())
    current = applyPatches(current, inverse).files;
  expect(Object.fromEntries(current)).toEqual(Object.fromEntries(base));
}

/** Runs `numRuns` random sequences from `arb` (seed 111) against `state`, which is back at its start after each. */
export function assertSequences(
  state: EditState,
  arb: fc.Arbitrary<readonly Choice[]>,
  stats: Stats,
  numRuns: number,
) {
  const base = snapshot(state);
  // every kind is tried a few times first, however the random kinds fall (small run counts can miss one): the six
  // fixed choices of F-210, then one accepted example per kind
  const examples = EDIT_COMMAND_KINDS.flatMap((_, kind) =>
    [0, 1, 2, 3, 5, 8].map(
      (a) =>
        [[{ kind, a, b: a, name: "ZED", snippet: a }] as readonly Choice[]] as [
          readonly Choice[],
        ],
    ),
  );
  runFixedExamples(state, stats);
  fc.assert(
    fc.property(arb, (choices) => {
      try {
        runSequence(state, choices, stats);
      } finally {
        reset(state, base);
      }
    }),
    // fast-check counts the examples in numRuns
    { seed: 111, numRuns: numRuns + examples.length, examples },
  );
}

/**
 * What has to happen first for a kind to have something to act on: a plugin is removed after one is added, and added
 * after the one the fixed choices pick is removed (a config that already has it refuses the add); a process is edited
 * after one is created; a take needs a workflow with a main or an emit, so a new (empty) workflow gets an emit first
 * (F-307); an emit or a take is removed from a new workflow that was given one (F-316).
 */
const PRELUDE: Partial<Record<string, readonly string[]>> = {
  removeConfigPlugin: ["addConfigPlugin"],
  addConfigPlugin: ["removeConfigPlugin"],
  // a pin with no typed process gets a real typed scaffold first (F-301), then edits it
  updateDeclaration: ["createProcess"],
  replaceDeclaration: ["createProcess"],
  addEmit: ["createWorkflow"],
  addTake: ["createWorkflow", "addEmit"],
  // F-316: a new workflow with an emit (and a take) gives them something to remove
  removeEmit: ["createWorkflow", "addEmit"],
  removeTake: ["createWorkflow", "addEmit", "addTake"],
  // these need typed code: a legacy tree gets a typed script with an entry workflow first (F-314)
  createRecord: ["createFile"],
  createFunction: ["createFile"],
  updateParams: ["createFile"],
  updateOutputs: ["createFile"],
  // F-506: a registry folder to copy
  makeLocalCopy: ["insertRegistryModule"],
  updateRegistryModule: ["insertRegistryModule"],
  // F-322: real pipelines rarely meet the narrow migration rule, so a legacy module that does is written first
  migrateProcess: ["createFile"],
  // F-603: a samplesheet schema written first
  updateSamplesheetSchema: ["createFile"],
  // F-721: a schema file first; a sheet of its own to link; a link to take off
  createSamplesheet: ["updateSchema"],
  linkSamplesheet: ["updateSchema", "createFile"],
  unlinkSamplesheet: ["updateSchema", "createSamplesheet"],
  // F-604: a process in modules/local/<name>/main.nf and a meta.yml beside it
  updateModuleSpec: ["createProcess", "createFile"],
  setModuleSpecField: ["createFile"],
  addMetroMap: ["addMetroMap"],
  // F-607: a map to regenerate, and a new process called by the entry workflow so the generated map differs from it
  regenerateMetroMap: ["addMetroMap", "createProcess", "addCall"],
  // F-723: a map whose settings can be changed
  updateMetroMap: ["addMetroMap"],
  // F-305: a workflow with a factory gives it a chain or a factory to edit
  updateStatement: ["addFactory"],
  // F-414: a second config file to include
  addIncludeConfig: ["createFile"],
  // F-323: a function in a script, included by another, gives an include an entry that can take an alias
  updateInclude: ["createFunction", "addInclude"],
};

/**
 * The one mechanism for fixed examples, run first by `assertSequences`. One accepted command of every kind, by searching small choices for the first the state accepts, each run through
 * `runSequence` for its invariants. Random sequences alone leave a kind unexercised on some trees; this keeps the
 * "every kind is accepted" checks honest as kinds are added (F-601). A kind with no accepted choice stays at zero.
 */
function runFixedExamples(state: EditState, stats: Stats) {
  const base = snapshot(state);
  // F-323: a record and a function edited after they were created (the choice's `b` picks them over a process, mod 12)
  type Kind = (typeof EDIT_COMMAND_KINDS)[number];
  // the third entry is what the search waits for in `accepted`, when the kind alone says too little
  const examples: [Kind, readonly string[], string?][] = [
    ...EDIT_COMMAND_KINDS.map((kind): [Kind, readonly string[]] => [
      kind,
      PRELUDE[kind] ?? [],
    ]),
    ["updateDeclaration", ["createFile", "createRecord"]],
    ["updateDeclaration", ["createFile", "createFunction"]],
    // F-723: a pipeline that brings its own map loses it on the first draw and gets the builder's on the second
    ["updateMetroMap", ["addMetroMap", "addMetroMap"]],
    // F-724: the prelude's last draw writes the user's drawing, which the regeneration then removes; a pipeline that
    // brings its own map needs a draw to delete it before one that adds the builder's
    [
      "regenerateMetroMap",
      [
        ...(state.model.file(METRO_MMD_PATH) ? ["addMetroMap"] : []),
        "addMetroMap",
        "createProcess",
        "addCall",
        "regenerateMetroMap",
      ],
      REPLACED_SVG,
    ],
  ];
  examples.forEach(([kind, prelude, wanted = kind], n) => {
    const index = EDIT_COMMAND_KINDS.indexOf(kind);
    const before = prelude.map((k) =>
      EDIT_COMMAND_KINDS.indexOf(k as (typeof EDIT_COMMAND_KINDS)[number]),
    );
    for (let i = 0; i < 40; i++) {
      const choice: Choice = {
        kind: index,
        a: i * 7,
        // odd, so a choice that indexes by a + b (the plugin list) reaches both of its entries
        b: i * 13 + 1,
        name: `FIX${i}`,
        snippet: i,
      };
      if (n >= EDIT_COMMAND_KINDS.length && choice.b % 12 < 8) continue;
      const sequence = [...before.map((k) => ({ ...choice, kind: k })), choice];
      // search on a scratch tally; a sequence that accepted the kind is run again for the real one
      const scratch = new Stats();
      try {
        runSequence(state, sequence, scratch);
      } finally {
        reset(state, base);
      }
      if ((scratch.accepted.get(wanted) ?? 0) === 0) continue;
      try {
        runSequence(state, sequence, stats);
      } finally {
        reset(state, base);
      }
      return;
    }
  });
}
