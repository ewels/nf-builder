// Planning a paste (F-310, UX-26): which files a target project lacks, which includes a call needs, and which callees
// have to come in under an alias. Pure; the service runs the plan as one group of commands.
import type {
  AddInclude,
  CreateFile,
  EditCommand,
  Projection,
  ScriptSourceFile,
  WorkflowTarget,
} from "@nf-builder/lang-core";
import type { EditState } from "../edit/apply";
import { callsAlready } from "../edit/commands/add-call";
import {
  builtinNames,
  freshName,
  namesInWorkflow,
  relativeSource,
} from "../edit/names";
import { EditRefusal } from "../edit/refusal";
import { locateWorkflow } from "../edit/workflow";
import type { Binding } from "../model/file-model";
import {
  type FragmentFile,
  type FragmentNode,
  type NodeFragment,
  statementText,
} from "./fragment";

/** A callee that has to be included again under another name in the target (F-111, ADR 0039). */
export interface PasteAlias {
  readonly name: string;
  readonly alias: string;
  /** `called`: the workflow already calls the process; `taken`: the name is bound to another definition. */
  readonly reason: "called" | "taken";
}

export interface PlannedNode {
  /** The id of the node in the source project. */
  readonly source: string;
  /** The name the pasted call uses in the target workflow. */
  readonly bound: string;
}

export interface PlannedInclude {
  readonly name: string;
  readonly alias: string | null;
  readonly source: string;
}

export interface PastePlan {
  readonly aliases: readonly PasteAlias[];
  /** The nodes in the order they are called: a node comes after the nodes that feed it. */
  readonly nodes: readonly PlannedNode[];
  /** The includes to add, in order. */
  readonly includes: readonly PlannedInclude[];
  /** The fragment's files the target lacks. */
  readonly creates: readonly FragmentFile[];
  /** F-315: the text of each copied statement as the target takes it, in source order; empty for a calls-only paste. */
  readonly statements: readonly string[];
  /** F-315: the variables a statement assigns that the target already used, renamed. */
  readonly renames: readonly { readonly from: string; readonly to: string }[];
}

const invalid = (message: string, path?: string) =>
  new EditRefusal("invalid", message, path);

/** The nodes ordered so every edge goes forwards; ties keep the fragment's order. */
function ordered(fragment: NodeFragment): readonly FragmentNode[] {
  const left = [...fragment.nodes];
  const out: FragmentNode[] = [];
  while (left.length > 0) {
    const next =
      left.find(
        (n) =>
          !fragment.edges.some(
            (e) =>
              e.to.node === n.source &&
              e.from.node !== n.source &&
              left.some((l) => l.source === e.from.node),
          ),
      ) ?? (left[0] as FragmentNode);
    out.push(next);
    left.splice(left.indexOf(next), 1);
  }
  return out;
}

/** Whether `binding` is the declaration of `callee` in the file `definition`. */
function resolvesTo(
  binding: Binding,
  here: string,
  definition: string,
  callee: string,
): boolean {
  if (binding.kind === "declaration")
    return (
      here === definition &&
      (binding.declaration as { name?: { name: string } | null }).name?.name ===
        callee
    );
  const { include, entry } = binding;
  return (
    include.target.kind === "file" &&
    include.target.path === definition &&
    entry.entry.name.name === callee
  );
}

/**
 * Decides how each copied node is called in `target`, what to include and which files to create. `sameProject` says
 * the nodes come from the project being pasted into, which is the only place a definition that sits in its source
 * workflow's own file can be called. Refuses a file that exists with other content, and an inline definition that
 * can't be reached from the target.
 */
export function planPaste(
  state: EditState,
  fragment: NodeFragment,
  target: WorkflowTarget,
  sameProject: boolean,
): PastePlan {
  const { file, def, projection } = locateWorkflow(state, target);
  const creates: FragmentFile[] = [];
  for (const f of fragment.files) {
    const present = state.model.file(f.path)?.source.text;
    if (present === undefined) creates.push(f);
    else if (present !== f.text)
      throw invalid(
        `${f.path} already exists with different content, so these nodes can't be pasted here. Nothing was changed.`,
        f.path,
      );
  }
  const scope =
    state.model.file(file.path)?.scope ?? new Map<string, Binding>();
  const taken = new Set([
    ...scope.keys(),
    ...namesInWorkflow(def),
    ...builtinNames(state.catalogue),
  ]);
  const used = new Set<string>();
  const planned = new Map<string, { callee: string; definition: string }>();
  const aliases: PasteAlias[] = [];
  const includes: PlannedInclude[] = [];
  const nodes: PlannedNode[] = [];
  // F-315: the definitions a statement uses without calling a copied node, planned like the callees
  const scopedNodes = new Map<string, FragmentNode>();
  for (const unit of fragment.statements)
    for (const c of unit.scoped)
      scopedNodes.set(c.key, {
        source: c.key,
        callee: c.declared,
        kind: "other",
        definition: c.definition,
        inline: c.inline,
        offset: { x: 0, y: 0 },
      });
  const lost = [...scopedNodes.values()].filter(
    (n) =>
      n.inline &&
      !(
        sameProject &&
        file.path === n.definition &&
        scope.get(n.callee)?.kind === "declaration"
      ),
  );
  if (lost.length > 0) {
    const names = lost.map((n) => n.callee);
    throw invalid(
      `Couldn't paste: ${listed(names)} ${names.length === 1 ? "isn't" : "aren't"} defined in ${def.name ? `workflow \`${def.name.name}\`` : "the entry workflow"}'s file. ${names.length === 1 ? "It is" : "They are"} defined in the file the nodes were copied from; move ${names.length === 1 ? "it" : "them"} to a module of their own to copy them. Nothing was changed.`,
      file.path,
    );
  }
  for (const node of [...ordered(fragment), ...scopedNodes.values()]) {
    const { callee, definition } = node;
    if (node.inline) {
      const local = scope.get(callee);
      if (
        !sameProject ||
        file.path !== definition ||
        local?.kind !== "declaration"
      )
        throw invalid(
          `${callee} is defined in the same file as the workflow it was copied from. Move ${callee} to its own module to copy it.`,
        );
      if (
        node.kind === "process" &&
        (used.has(callee) || callsAlready(def, callee))
      )
        throw invalid(
          `\`${callee}\` is already called in ${def.name ? `workflow \`${def.name.name}\`` : "the entry workflow"}, and Nextflow can call a process only once per workflow. \`${callee}\` is defined in this file, so it can't be included again under another name. Move it to its own module to call it twice.`,
        );
      used.add(callee);
      nodes.push({ source: node.source, bound: callee });
      continue;
    }
    // names in the target that already stand for this definition
    const candidates = [
      ...[...scope.entries()]
        .filter(([, b]) => resolvesTo(b, file.path, definition, callee))
        .map(([name]) => name),
      ...[...planned.entries()]
        .filter(([, p]) => p.callee === callee && p.definition === definition)
        .map(([name]) => name),
    ].sort((a, b) => Number(b === callee) - Number(a === callee));
    const free = candidates.find(
      (name) =>
        node.kind !== "process" ||
        (!used.has(name) && !callsAlready(def, name)),
    );
    if (free !== undefined) {
      used.add(free);
      nodes.push({ source: node.source, bound: free });
      continue;
    }
    // a new include: as it is when its name is free, else under an alias
    const source = relativeSource(file.path, definition);
    if (!taken.has(callee)) {
      taken.add(callee);
      planned.set(callee, { callee, definition });
      used.add(callee);
      includes.push({ name: callee, alias: null, source });
      nodes.push({ source: node.source, bound: callee });
      continue;
    }
    const alias = freshName(`${callee}_2`, taken);
    taken.add(alias);
    planned.set(alias, { callee, definition });
    used.add(alias);
    aliases.push({
      name: callee,
      alias,
      reason: candidates.length > 0 ? "called" : "taken",
    });
    includes.push({ name: callee, alias, source });
    nodes.push({ source: node.source, bound: alias });
  }
  if (fragment.statements.length === 0)
    return { aliases, nodes, includes, creates, statements: [], renames: [] };
  // AddCall refuses a workflow that calls itself; AddStatements doesn't look at names, so the plan does
  const selfCall = nodes.find((n) => {
    const b = scope.get(n.bound);
    return b?.kind === "declaration" && b.declaration === def;
  });
  if (selfCall)
    throw invalid(
      `Couldn't paste: ${selfCall.bound} can't be called here: a workflow can't call itself. Nothing was changed.`,
      file.path,
    );
  const { statements, renames } = planStatements(
    fragment,
    target,
    file,
    projection,
    taken,
    nodes,
  );
  return { aliases, nodes, includes, creates, statements, renames };
}

/** `a`, `a` and `b`, `a`, `b` and `c`. */
const listed = (names: readonly string[]): string => {
  const quoted = names.map((n) => `\`${n}\``);
  return quoted.length === 1
    ? (quoted[0] as string)
    : `${quoted.slice(0, -1).join(", ")} and ${quoted.at(-1)}`;
};

/**
 * The statements of a paste (F-315, ADR 0074): names the copy reads but doesn't carry must exist in the target and
 * `params.x` reads must be declared when the target's `params` block declares anything, or the paste is refused;
 * assigned variables the target uses are renamed; a call's result nothing in the copy reads is written bare.
 */
function planStatements(
  fragment: NodeFragment,
  target: WorkflowTarget,
  file: ScriptSourceFile,
  projection: Projection,
  taken: Set<string>,
  nodes: readonly PlannedNode[],
): Pick<PastePlan, "statements" | "renames"> {
  const where = target.workflow
    ? `workflow \`${target.workflow}\``
    : "the entry workflow";
  const visible = new Set<string>([
    ...projection.nodes.flatMap((n) => (n.kind === "take" ? [n.name] : [])),
    ...projection.statements.flatMap((s) => s.binds),
  ]);
  const all = fragment.statements.flatMap((s) => s.reads);
  const unresolved = [
    ...new Set(
      all
        .filter((r) => r.class === "external" && !visible.has(r.name))
        .map((r) => r.name),
    ),
  ];
  if (unresolved.length > 0)
    throw invalid(
      `Couldn't paste: ${listed(unresolved)} ${unresolved.length === 1 ? "isn't" : "aren't"} defined in ${where}. Nothing was changed.`,
    );
  const block = file.ast?.body.find((i) => i.kind === "ParamsBlock");
  if (block?.kind === "ParamsBlock" && block.params.length > 0) {
    const declared = new Set(block.params.map((p) => p.name.name));
    const missing = [
      ...new Set(
        all
          .filter(
            (r) =>
              r.class === "params" &&
              r.property !== null &&
              !declared.has(r.property),
          )
          .map((r) => `params.${r.property}`),
      ),
    ];
    if (missing.length > 0)
      throw invalid(
        `Couldn't paste: ${listed(missing)} ${missing.length === 1 ? "isn't" : "aren't"} declared in the params block of ${file.path}. Add ${missing.length === 1 ? "it" : "them"} there first. Nothing was changed.`,
        file.path,
      );
  }
  const readByCopy = new Set(
    all.filter((r) => r.class === "internal").map((r) => r.name),
  );
  const calleesByNode = new Map(nodes.map((n) => [n.source, n.bound]));
  const calleeReads = new Map<string, string>();
  for (const unit of fragment.statements)
    for (const c of unit.callees) {
      const bound = calleesByNode.get(c.node);
      if (bound !== undefined) calleeReads.set(c.name, bound);
    }
  for (const unit of fragment.statements)
    for (const local of unit.locals) taken.add(local);
  const writes = new Map<string, string>();
  const renames: { from: string; to: string }[] = [];
  const dropped = (u: NodeFragment["statements"][number]) =>
    u.assignment !== null &&
    u.writes.length === 1 &&
    !readByCopy.has((u.writes[0] as { name: string }).name);
  for (const unit of fragment.statements) {
    if (dropped(unit)) continue;
    for (const w of unit.writes) {
      if (writes.has(w.name)) continue;
      const fresh = freshName(w.name, taken);
      taken.add(fresh);
      writes.set(w.name, fresh);
      if (fresh !== w.name) renames.push({ from: w.name, to: fresh });
    }
  }
  return {
    statements: fragment.statements.map((unit) =>
      statementText(unit, {
        writes,
        callees: calleesByNode,
        calleeReads,
        scoped: calleesByNode,
        dropAssignment: dropped(unit),
      }),
    ),
    renames,
  };
}

/** The commands that bring in the files and includes: first the files, then the includes. */
export function setupCommands(
  plan: PastePlan,
  target: WorkflowTarget,
): EditCommand[] {
  const files = plan.creates.map(
    (f): CreateFile => ({ kind: "createFile", path: f.path, text: f.text }),
  );
  const includes = plan.includes.map(
    (i): AddInclude => ({
      kind: "addInclude",
      caller: target.path,
      name: i.name,
      alias: i.alias,
      source: i.source,
    }),
  );
  return [...files, ...includes];
}

/**
 * The ids of the pasted nodes in `projection`, by the id of the copied node. The pasted calls are the last ones of
 * each name in source order: a paste appends them, and `plan.nodes` is ordered so no connect moves one.
 */
export function pastedIds(
  projection: Projection,
  plan: PastePlan,
  before: ReadonlyMap<string, number>,
): ReadonlyMap<string, string> {
  const result = new Map<string, string>();
  const seen = new Map<string, number>();
  for (const planned of plan.nodes) {
    const calls = projection.nodes
      .filter((n) => n.kind === "call" && n.callee.name === planned.bound)
      .sort((a, b) => a.range.start - b.range.start);
    const k = seen.get(planned.bound) ?? 0;
    seen.set(planned.bound, k + 1);
    const found = calls[(before.get(planned.bound) ?? 0) + k];
    if (!found)
      throw new EditRefusal(
        "internal",
        `The pasted call of ${planned.bound} wasn't found.`,
      );
    result.set(planned.source, found.id);
  }
  return result;
}

/** Refuses a fragment copied from another Nextflow version than the project's. */
export function checkVersion(fragment: NodeFragment, version: string): void {
  if (fragment.languageVersion !== version)
    throw invalid(
      `These nodes were copied from a Nextflow ${fragment.languageVersion} project; this project uses ${version}.`,
    );
}
