// What adding a palette item does (F-301, F-314, UX-15, AR-21, ADR 0060): one plan per add, built in the worker so the
// page only applies it. The plan holds the commands (applied as one undo group), where the new node will appear and what
// to say afterwards.
import type {
  EditCommand,
  GraphNodeKind,
  IncludableDeclaration,
  PortRef,
  ScriptSourceFile,
  WorkflowTarget,
} from "@nf-builder/lang-core";
import type { EditState } from "./edit/apply";
import { outputRows, paramRows } from "./edit/commands/params-outputs";
import { freshPaletteName } from "./edit/fresh-name";
import { definitionPath, relativeSource } from "./edit/names";
import { EditRefusal } from "./edit/refusal";
import { locateWorkflow } from "./edit/workflow";
import { type PaletteAction, paletteAction } from "./palette-actions";
import { formatNodeKey } from "./projection/keys";

/** The node an add shows: one with this key, or the first of a kind that wasn't in the projection before (F-314). */
export type PlacementMatch =
  | { readonly key: string }
  | { readonly kind: GraphNodeKind; readonly notIn: readonly string[] };

/** What the user picked in the Include or Include pipeline dialog: a script, and for Include one of its declarations. */
export interface IncludeChoice {
  readonly path: string;
  readonly name?: string;
}

export interface PaletteAddRequest {
  /** The palette item's key. */
  readonly item: string;
  /** The workflow tab the item is added to. */
  readonly target: WorkflowTarget;
  readonly choice?: IncludeChoice;
  /** The input port whose edge an operator is inserted into (F-308); an operator needs one. */
  readonly edge?: PortRef;
}

export interface PaletteAddPlan {
  /** The undo step's label. */
  readonly label: string;
  /** The name the add gave its item. */
  readonly name: string;
  /** The file to reveal in the Files view; null when none changes. */
  readonly path: string | null;
  readonly commands: readonly EditCommand[];
  readonly node: PlacementMatch | null;
  /** A file to open as a tab afterwards (the config, ADR 0061). */
  readonly open: string | null;
  /** What to tell the user once it's done. */
  readonly summary: string;
}

export type IncludeCandidateKind =
  | "process"
  | "workflow"
  | "agent"
  | "function"
  | "record"
  | "enum"
  | "pipeline";

export interface IncludeCandidate {
  readonly path: string;
  /** The declaration's name; `workflow` for a pipeline. */
  readonly name: string;
  readonly kind: IncludeCandidateKind;
}

export interface IncludeCandidatesRequest {
  readonly caller: string;
  /** `project`: the processes, workflows and agents of the other scripts, bound here or not (the palette's project section). */
  readonly kind: "include" | "pipeline" | "project";
}

const CONFIG_PATH = "nextflow.config";

const refuse = (message: string, path: string | null = null): EditRefusal =>
  new EditRefusal("invalid", message, path ?? undefined);

const CANDIDATE_KINDS: Partial<
  Record<IncludableDeclaration["kind"], IncludeCandidateKind>
> = {
  Process: "process",
  Workflow: "workflow",
  Agent: "agent",
  Function: "function",
  Record: "record",
  Enum: "enum",
};
const CALLABLE_KINDS = new Set<IncludeCandidateKind>([
  "process",
  "workflow",
  "agent",
]);

const scriptOf = (state: EditState, path: string): ScriptSourceFile | null => {
  const file = state.model.file(path)?.source;
  return file?.language === "nextflow" && file.ast ? file : null;
};

/** The scripts that include `path`, directly or through other scripts. */
function includersOf(state: EditState, path: string): Set<string> {
  const found = new Set<string>();
  const queue = [path];
  while (queue.length > 0) {
    const current = queue.pop() as string;
    for (const p of state.model.paths())
      for (const include of state.model.file(p)?.includes ?? [])
        if (
          include.kind === "script" &&
          include.target.kind === "file" &&
          include.target.path === current &&
          !found.has(p)
        ) {
          found.add(p);
          queue.push(p);
        }
  }
  return found;
}

/**
 * What the Include dialog lists (F-314): the processes, workflows, agents, functions, records and enums of other scripts
 * that `caller` doesn't bind yet, or for a pipeline the typed scripts with an entry workflow that don't include `caller`.
 */
export function includeCandidates(
  state: EditState,
  request: IncludeCandidatesRequest,
): IncludeCandidate[] {
  const { caller, kind } = request;
  const callerFile = scriptOf(state, caller);
  if (!callerFile)
    throw new EditRefusal("not-found", `There is no script ${caller}.`, caller);
  if (kind === "pipeline" && !callerFile.ast?.typesEnabled)
    throw refuse(
      `${caller} isn't typed, and a pipeline can only be included from typed code (nextflow.enable.types = true).`,
      caller,
    );
  // a script that includes the caller would make a cycle, whether it is included whole or for one name
  const excluded = includersOf(state, caller);
  const out: IncludeCandidate[] = [];
  for (const path of [...state.model.paths()].sort()) {
    const file = scriptOf(state, path);
    if (path === caller || !file || excluded.has(path)) continue;
    const declarations = state.model.file(path)?.declarations;
    if (kind === "pipeline") {
      if (declarations?.get("workflow")?.pipeline && file.ast?.typesEnabled)
        out.push({ path, name: "workflow", kind: "pipeline" });
      continue;
    }
    for (const [name, { declaration, pipeline }] of declarations ?? []) {
      const found = CANDIDATE_KINDS[declaration.kind];
      if (pipeline || !found) continue;
      if (kind === "project") {
        if (CALLABLE_KINDS.has(found)) out.push({ path, name, kind: found });
        continue;
      }
      if (state.model.lookup(caller, name)) continue;
      out.push({ path, name, kind: found });
    }
  }
  if (out.length === 0 && kind !== "project")
    throw refuse(
      kind === "pipeline"
        ? "There is no pipeline to include: no other typed script has an entry workflow."
        : "There is nothing to include: every declaration in the other scripts is already available here.",
      caller,
    );
  return out;
}

/** `null, null`: one per input of a process or agent or take of a workflow; undefined when there are none. */
function nullArguments(declaration: IncludableDeclaration): string | undefined {
  const count =
    declaration.kind === "Workflow"
      ? (declaration.takes?.items.length ?? 0)
      : declaration.kind === "Process" || declaration.kind === "Agent"
        ? (declaration.inputs?.items.length ?? 0)
        : 0;
  return count === 0 ? undefined : Array(count).fill("null").join(", ");
}

/** `greet` for `pipelines/greet/main.nf`, `tally` for `pipelines/tally.nf`, upper-cased: the alias a pipeline starts with. */
function pipelineAlias(path: string): string {
  const parts = path.replace(/\.nf$/, "").split("/");
  const stem =
    parts.at(-1) === "main" ? (parts.at(-2) ?? "main") : parts.at(-1);
  const clean = (stem ?? "pipeline").replace(/[^A-Za-z0-9_]/g, "_");
  return (/^[0-9]/.test(clean) ? `_${clean}` : clean).toUpperCase();
}

/** The arguments of the call of an included pipeline (settled, F-314): none, `record(<required>: null)` or the first default. */
function pipelineArguments(source: ScriptSourceFile): {
  text: string | undefined;
  fill: string[];
} {
  const block = source.ast?.body.find((i) => i.kind === "ParamsBlock");
  const params = block?.kind === "ParamsBlock" ? block.params : [];
  if (params.length === 0) return { text: undefined, fill: [] };
  const required = params.filter((p) => p.defaultValue === null);
  if (required.length > 0)
    return {
      text: `record(${required.map((p) => `${p.name.name}: null`).join(", ")})`,
      fill: required.map((p) => p.name.name),
    };
  const first = params[0];
  const value = first?.defaultValue;
  const literal =
    value && ["String", "Number", "Boolean", "Null"].includes(value.kind)
      ? source.text.slice(value.range.start, value.range.end)
      : "null";
  return { text: `record(${first?.name.name}: ${literal})`, fill: [] };
}

const callKey = (target: WorkflowTarget, callee: string): string =>
  formatNodeKey({
    path: target.path,
    workflow: target.workflow,
    local: { kind: "unassigned", callee, occurrence: 1 },
  });

/** Whether the root config already sets something in `scope`. */
function configHasScope(state: EditState, scope: string): boolean {
  const file = state.model.file(CONFIG_PATH)?.source;
  if (file?.language !== "config" || !file.ast) return false;
  return file.ast.statements.some(
    (s) =>
      (s.kind === "ConfigBlock" && s.name.name === scope) ||
      (s.kind === "ConfigAssign" && s.path[0]?.name === scope),
  );
}

/**
 * Inserting the operator `name` into the edge `request.edge` (F-308, UX-15): one `InsertOperator`, after an `AddInclude`
 * when a plugin provides the operator and the script doesn't include it yet. An operator that joins a chain (into its
 * receiver, or out of one written inline) adds no node; any other makes a chain, placed where it was dropped.
 */
function operatorPlan(
  state: EditState,
  request: PaletteAddRequest,
  name: string,
  plugin: string | null,
): PaletteAddPlan {
  const { target, edge } = request;
  const { path } = target;
  if (edge === undefined)
    throw refuse(
      "An operator is inserted into an edge. Drop it on an edge, or select an edge and press Enter.",
    );
  const { projection } = locateWorkflow(state, target);
  const to = projection.nodes.find((n) => n.id === edge.node);
  const feeding = projection.edges.filter(
    (e) => e.to.node === edge.node && e.to.port === edge.port,
  );
  if (to === undefined || feeding.length === 0)
    throw refuse("That edge isn't in the workflow any more.", path);
  const joins =
    (to.kind === "chain" && edge.port === "in") ||
    feeding.some(
      (e) =>
        e.variable === null &&
        projection.nodes.find((n) => n.id === e.from.node)?.kind === "chain",
    );
  const commands: EditCommand[] = [];
  if (plugin !== null) {
    // Nextflow doesn't support plugin operators with static typing (developing-plugins.mdx, Operators)
    if (scriptOf(state, path)?.ast?.typesEnabled === true)
      throw refuse(
        `${name} is a plugin operator, and Nextflow doesn't support those in typed code (nextflow.enable.types). Use a function of the plugin instead.`,
        path,
      );
    const bound = state.model.lookup(path, name);
    const same =
      bound?.kind === "include" &&
      bound.include.target.kind === "plugin" &&
      bound.include.target.plugin === plugin;
    if (bound && !same)
      throw refuse(`${name} is already defined or included in ${path}.`, path);
    if (!bound)
      commands.push({
        kind: "addInclude",
        caller: path,
        name,
        alias: null,
        source: `plugin/${plugin}`,
      });
  }
  commands.push({ kind: "insertOperator", target, to: edge, operator: name });
  return {
    label: `Insert ${name}`,
    name,
    path: null,
    commands,
    node: joins
      ? null
      : { kind: "chain", notIn: projection.nodes.map((n) => n.id) },
    open: null,
    summary: `Inserted ${name} into the edge to ${to.label}.${plugin === null ? "" : ` It is written with no arguments: add the ones ${name} needs in the code.`}`,
  };
}

/** Builds the plan for adding `request.item` to the workflow tab `request.target`; throws `EditRefusal` with the reason. */
export function paletteAddPlan(
  state: EditState,
  request: PaletteAddRequest,
): PaletteAddPlan {
  const action = paletteAction({ key: request.item });
  if (action === null)
    throw refuse("That item can't be added from the palette yet.");
  const { target } = request;
  const { path } = target;
  const where = target.workflow
    ? `workflow ${target.workflow}`
    : "the entry workflow";
  const name = (kind: Parameters<typeof freshPaletteName>[2]["kind"]) =>
    freshPaletteName(state.model, state.catalogue, { kind, caller: path });
  const addCall = (callee: string, args?: string): EditCommand => ({
    kind: "addCall",
    target,
    callee,
    ...(args === undefined ? {} : { arguments: args }),
  });
  const call = (callee: string): PlacementMatch => ({
    key: callKey(target, callee),
  });
  const entryOnly = (what: string) => {
    if (target.workflow !== null)
      throw refuse(
        `${what} belong to the entry workflow: open ${path}'s entry workflow instead.`,
        path,
      );
  };

  switch (action.kind) {
    case "process":
    case "workflow":
    case "exec-process":
    case "agent": {
      const fresh = name(action.kind);
      const noun =
        action.kind === "exec-process" ? "exec process" : action.kind;
      const create: EditCommand =
        action.kind === "workflow"
          ? { kind: "createWorkflow", name: fresh, caller: path }
          : action.kind === "agent"
            ? { kind: "createAgent", name: fresh, caller: path }
            : {
                kind: "createProcess",
                name: fresh,
                caller: path,
                ...(action.kind === "exec-process"
                  ? { variant: "exec" as const }
                  : {}),
              };
      return {
        label: `Add ${noun} ${fresh}`,
        name: fresh,
        path: definitionPath(
          action.kind === "workflow" ? "workflow" : "process",
          fresh,
        ),
        commands: [create, addCall(fresh)],
        node: call(fresh),
        open: null,
        summary: `Added ${noun} ${fresh} to ${where}.`,
      };
    }
    case "factory": {
      const { projection } = locateWorkflow(state, target);
      return {
        label: `Add factory channel.${action.name}`,
        name: `channel.${action.name}`,
        path: null,
        commands: [{ kind: "addFactory", target, factory: action.name }],
        node: { kind: "factory", notIn: projection.nodes.map((n) => n.id) },
        open: null,
        summary: `Added channel.${action.name} to ${where}.`,
      };
    }
    case "record":
    case "enum": {
      const fresh = name(action.kind);
      return {
        label: `Create ${action.kind} ${fresh}`,
        name: fresh,
        path,
        commands: [
          { kind: "createRecord", path, name: fresh, type: action.kind },
        ],
        node: null,
        open: null,
        summary: `Added ${action.kind} ${fresh} to ${path}.`,
      };
    }
    case "function": {
      const fresh = name("function");
      return {
        label: `Create function ${fresh}`,
        name: fresh,
        path,
        commands: [{ kind: "createFunction", path, name: fresh }],
        node: null,
        open: null,
        summary: `Added function ${fresh} to ${path}.`,
      };
    }
    case "params": {
      entryOnly("Params");
      const file = scriptOf(state, path);
      if (!file) throw refuse(`There is no script ${path}.`, path);
      const fresh = name("param");
      return {
        label: `Add param ${fresh}`,
        name: fresh,
        path,
        commands: [
          {
            kind: "updateParams",
            path,
            params: [
              ...paramRows(file),
              { origin: null, name: fresh, type: "String", value: "''" },
            ],
          },
        ],
        node: {
          key: formatNodeKey({
            path,
            workflow: null,
            local: { kind: "params" },
          }),
        },
        open: null,
        summary: `Added param ${fresh} to ${path}.`,
      };
    }
    case "output": {
      entryOnly("Outputs");
      const file = scriptOf(state, path);
      if (!file) throw refuse(`There is no script ${path}.`, path);
      const fresh = name("output");
      return {
        label: `Add output ${fresh}`,
        name: fresh,
        path,
        commands: [
          {
            kind: "updateOutputs",
            path,
            outputs: [
              ...outputRows(file),
              {
                origin: null,
                name: fresh,
                type: "Channel<Path>",
                path: fresh,
              },
            ],
          },
        ],
        node: {
          key: formatNodeKey({
            path,
            workflow: null,
            local: { kind: "output" },
          }),
        },
        open: null,
        summary: `Added output ${fresh} to ${path}.`,
      };
    }
    case "include": {
      const { choice } = request;
      if (!choice?.name) throw refuse("Choose what to include.", path);
      const found = state.model
        .file(choice.path)
        ?.declarations.get(choice.name);
      const kind = found ? CANDIDATE_KINDS[found.declaration.kind] : undefined;
      if (!found || !kind || found.pipeline)
        throw refuse(`${choice.name} isn't in ${choice.path}.`, path);
      const callable = CALLABLE_KINDS.has(kind);
      const args = nullArguments(found.declaration);
      // already included from that file (the palette's project section offers it again): call it, or, when this
      // workflow calls it already, include it once more under a fresh alias, as a process is called once per scope
      const bound = state.model.lookup(path, choice.name);
      const sameSource =
        bound?.kind === "include" &&
        bound.include.target.kind === "file" &&
        bound.include.target.path === choice.path;
      if (bound && callable) {
        const called = locateWorkflow(state, target).projection.nodes.some(
          (n) =>
            n.kind === "call" &&
            (n.callee.declared ?? n.callee.name) === choice.name &&
            n.callee.path === choice.path,
        );
        if (sameSource && !called)
          return {
            label: `Call ${choice.name}`,
            name: choice.name,
            path,
            commands: [addCall(choice.name, args)],
            node: call(choice.name),
            open: null,
            summary: `Added a call to ${choice.name} to ${where}.`,
          };
        let n = 2;
        while (state.model.lookup(path, `${choice.name}_${n}`)) n += 1;
        const alias = `${choice.name}_${n}`;
        return {
          label: `Include ${choice.name} as ${alias}`,
          name: alias,
          path,
          commands: [
            {
              kind: "addInclude",
              caller: path,
              name: choice.name,
              alias,
              source: relativeSource(path, choice.path),
            },
            addCall(alias, args),
          ],
          node: call(alias),
          open: null,
          summary: `Included ${choice.name} as ${alias} and added a call to ${where}.`,
        };
      }
      const commands: EditCommand[] = [
        {
          kind: "addInclude",
          caller: path,
          name: choice.name,
          alias: null,
          source: relativeSource(path, choice.path),
        },
      ];
      // one null per input or take, as a new input is written at a call site (ADRs 0066 and 0068); lint wants them all
      if (callable) commands.push(addCall(choice.name, args));
      return {
        label: `Include ${choice.name}`,
        name: choice.name,
        path,
        commands,
        node: callable ? call(choice.name) : null,
        open: null,
        summary: callable
          ? `Included ${choice.name} and added a call to ${where}.`
          : `Included ${choice.name} in ${path}.`,
      };
    }
    case "include-pipeline": {
      const { choice } = request;
      if (!choice) throw refuse("Choose a pipeline to include.", path);
      const source = scriptOf(state, choice.path);
      if (
        !source ||
        !state.model.file(choice.path)?.declarations.get("workflow")?.pipeline
      )
        throw refuse(`${choice.path} has no entry workflow to include.`, path);
      const alias = freshPaletteName(state.model, state.catalogue, {
        kind: "pipeline",
        caller: path,
        base: pipelineAlias(choice.path),
      });
      const args = pipelineArguments(source);
      const fill =
        args.fill.length > 0
          ? ` Fill in ${args.fill.join(", ")} on the call.`
          : "";
      return {
        label: `Include pipeline ${alias}`,
        name: alias,
        path,
        commands: [
          {
            kind: "addInclude",
            caller: path,
            name: "workflow",
            alias,
            source: relativeSource(path, choice.path),
          },
          addCall(alias, args.text),
        ],
        node: call(alias),
        open: null,
        summary: `Included pipeline ${alias} and added a call to ${where}.${fill}`,
      };
    }
    case "config": {
      const { scope } = action;
      const commands: EditCommand[] = [];
      if (configHasScope(state, scope))
        return {
          label: `Add ${scope} scope`,
          name: scope,
          path: null,
          commands,
          node: null,
          open: CONFIG_PATH,
          summary: `${CONFIG_PATH} already has a ${scope} scope.`,
        };
      if (!state.model.file(CONFIG_PATH))
        commands.push({ kind: "createFile", path: CONFIG_PATH });
      commands.push({
        kind: "addConfigBlock",
        path: CONFIG_PATH,
        context: { profile: null, selector: null },
        scope: [scope],
      });
      return {
        label: `Add ${scope} scope`,
        name: scope,
        path: CONFIG_PATH,
        commands,
        node: null,
        open: CONFIG_PATH,
        summary: `Added a ${scope} scope to ${CONFIG_PATH}.`,
      };
    }
    case "operator":
      return operatorPlan(state, request, action.name, null);
    case "plugin": {
      if (action.item === "operator")
        return operatorPlan(state, request, action.name, action.id);
      if (state.model.lookup(path, action.name))
        throw refuse(
          `${action.name} is already defined or included in ${path}.`,
          path,
        );
      return {
        label: `Include ${action.name}`,
        name: action.name,
        path,
        commands: [
          {
            kind: "addInclude",
            caller: path,
            name: action.name,
            alias: null,
            source: `plugin/${action.id}`,
          },
        ],
        node: null,
        open: null,
        summary: `Included ${action.name} from plugin ${action.id} in ${path}. Call it where you need it.`,
      };
    }
  }
}
