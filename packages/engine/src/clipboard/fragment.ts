// The nodes a copy carries (F-310, UX-26): the call nodes of one workflow with their definitions and the connections
// between them, as plain data that survives a close and an open of another project. It is the engine's own, never a
// stored or exported format; the clipboard holds it in the worker (AR-30).

import type { GraphNode } from "@nf-builder/lang-core";
import type { EditState } from "../edit/apply";
import { EditRefusal } from "../edit/refusal";
import { graphNode, locateWorkflow } from "../edit/workflow";
import type { Point, Positions } from "../layout";
import { type FragmentStatement, statementUnits } from "./statements";

export type {
  ClearedArgument,
  FragmentCallee,
  FragmentRead,
  FragmentStatement,
  FragmentStatementNode,
  ReadClass,
  StatementNames,
  TextSpan,
} from "./statements";
export { statementText } from "./statements";

/** IO-12 for one file, and the limits of one copy (1 MB is 1,000,000 bytes). */
const MAX_FILE_BYTES = 1_000_000;
const MAX_FILES = 200;
const MAX_TOTAL_BYTES = 5_000_000;

export interface CopyRequest {
  /** The workflow the nodes are in. */
  readonly path: string;
  readonly workflow: string | null;
  /** Projection node ids. */
  readonly nodes: readonly string[];
  /** Where the page shows the nodes (node ids to top-left corners), for the offsets between them. */
  readonly positions: Positions;
}

export interface FragmentNode {
  /** The node's id in the source project. */
  readonly source: string;
  /** The declared name of the process or workflow (not the alias it was called by). */
  readonly callee: string;
  /** `other`: a function, or a process or workflow a statement only reads (F-315). */
  readonly kind: "process" | "workflow" | "other";
  /** The project path of the file that declares it. */
  readonly definition: string;
  /** The definition sits in the file of the workflow it was copied from, so there is no file to copy. */
  readonly inline: boolean;
  /** Distance from the top-left corner of the copied nodes. */
  readonly offset: Point;
}

export interface FragmentPort {
  /** The source id of a copied node. */
  readonly node: string;
  readonly port: string;
}

export interface FragmentEdge {
  readonly from: FragmentPort;
  readonly to: FragmentPort;
}

export interface FragmentFile {
  readonly path: string;
  readonly text: string;
}

export interface NodeFragment {
  readonly languageVersion: string;
  /** The copied calls; in a fragment with statements, the calls those statements make. */
  readonly nodes: readonly FragmentNode[];
  /** The connections between copied nodes, by port id. */
  readonly edges: readonly FragmentEdge[];
  readonly files: readonly FragmentFile[];
  /** F-315: the copied statements; empty when only calls were copied, which paste as calls and connections (F-310). */
  readonly statements: readonly FragmentStatement[];
  /** F-315: the names bound by statements copied whole though only some of their nodes were selected. */
  readonly widened: readonly string[];
}

/** What the page may know about the clipboard: no file text (AR-30). */
export interface ClipboardSummary {
  readonly nodes: number;
  readonly connections: number;
  readonly labels: readonly string[];
  readonly languageVersion: string;
  /** F-315: the names bound by statements that came whole though only some of their nodes were selected. */
  readonly widened: readonly string[];
}

export const summarise = (f: NodeFragment): ClipboardSummary => {
  const inStatements = f.statements.flatMap((s) => s.nodes);
  return {
    nodes: f.statements.length > 0 ? inStatements.length : f.nodes.length,
    connections: f.edges.length,
    labels:
      f.statements.length > 0
        ? inStatements.map((n) => n.label)
        : f.nodes.map((n) => n.callee),
    languageVersion: f.languageVersion,
    widened: f.widened,
  };
};

const invalid = (message: string, path?: string) =>
  new EditRefusal("invalid", message, path);

const bytes = (text: string): number => new TextEncoder().encode(text).length;

/** `main.nf` of a module directory `modules/<...>/<name>/`: at least two folders below `modules` or `subworkflows`. */
const isModuleMain = (path: string): boolean =>
  /^(modules|subworkflows)(\/[^/]+){2,}\/main\.nf$/.test(path);

/**
 * The files a copy carries: each definition's file and, transitively, the project files it includes; for a
 * `main.nf` under `modules/` or `subworkflows/`, everything else in its directory too (`meta.yml`, `environment.yml`,
 * `templates/`), as nf-core lays them out.
 */
function collectFiles(
  state: EditState,
  definitions: readonly string[],
): FragmentFile[] {
  const paths = new Set<string>();
  const add = (path: string) => {
    if (paths.has(path)) return;
    paths.add(path);
    const includes = state.model.file(path)?.includes ?? [];
    for (const include of includes)
      if (include.kind === "script" && include.target.kind === "file")
        add(include.target.path);
  };
  for (const path of definitions) {
    add(path);
    if (isModuleMain(path)) {
      const dir = path.slice(0, path.lastIndexOf("/") + 1);
      for (const other of state.model.paths())
        if (other.startsWith(dir)) add(other);
    }
  }
  const files: FragmentFile[] = [];
  let total = 0;
  for (const path of [...paths].sort()) {
    const text = state.model.file(path)?.source.text;
    if (text === undefined) continue;
    const size = bytes(text);
    if (size > MAX_FILE_BYTES)
      throw invalid(
        `${path} is larger than 1 MB, so the nodes that use it can't be copied.`,
        path,
      );
    total += size;
    files.push({ path, text });
  }
  if (files.length > MAX_FILES || total > MAX_TOTAL_BYTES)
    throw invalid(
      `These nodes come with ${files.length} files (${(total / 1_000_000).toFixed(1)} MB). A copy can carry at most ${MAX_FILES} files and 5 MB.`,
    );
  return files;
}

const WORKFLOW_PART =
  "takes, emits, params and outputs belong to their workflow.";

/** Why a node can't be copied, or null (F-315, UX-26): what the page shows as the reason Copy is disabled. */
export function copyReason(node: GraphNode): string | null {
  switch (node.kind) {
    case "take":
    case "emit":
    case "params":
    case "output":
      return `${node.label} can't be copied: ${WORKFLOW_PART}`;
    case "call": {
      const { callee } = node;
      return (callee.kind !== "process" && callee.kind !== "workflow") ||
        callee.path === null ||
        callee.status === "unresolved"
        ? `${callee.name} can't be copied: it isn't a process or workflow defined in a file of this project.`
        : null;
    }
    default:
      return null;
  }
}

/**
 * Builds the fragment of the selected nodes of a workflow: the nodes with their offsets, the connections between them
 * by port id, and the files of their definitions. Connections to nodes outside the selection are dropped. Only calls:
 * the calls and their connections (F-310). Any factory, chain or code node: the statements that make the selected
 * nodes, whole, with the calls among them (F-315). Refuses a node that copyReason names, and a call whose definition
 * isn't a file of the project.
 */
export function buildFragment(
  state: EditState,
  request: CopyRequest,
  languageVersion: string,
): NodeFragment {
  const { projection } = locateWorkflow(state, {
    path: request.path,
    workflow: request.workflow,
  });
  const ids = [...new Set(request.nodes)];
  if (ids.length === 0) throw invalid("Select at least one node to copy.");
  for (const id of ids) graphNode(projection, id);
  // in the order the workflow shows them, so a paste calls them in that order
  const nodes = projection.nodes.filter((n) => ids.includes(n.id));
  for (const node of nodes) {
    const reason = copyReason(node);
    if (reason !== null) throw invalid(reason);
  }
  const callOf = (node: GraphNode): Omit<FragmentNode, "offset"> => {
    if (node.kind !== "call")
      throw new EditRefusal("internal", "Not a call.", request.path);
    // a statement brings calls that weren't selected: they must be copyable too
    const reason = copyReason(node);
    if (reason !== null) throw invalid(reason);
    const { callee } = node;
    const binding = state.model.lookup(request.path, callee.name);
    const declared =
      binding?.kind === "include" ? binding.entry.entry.name.name : callee.name;
    return {
      source: node.id,
      callee: declared,
      kind: callee.kind as "process" | "workflow",
      definition: callee.path as string,
      inline: callee.path === request.path,
    };
  };
  const statementMode = nodes.some((n) => n.kind !== "call");
  // the nodes the copy holds: the selection, or every node of the statements that hold it
  const copied = new Set(
    statementMode
      ? projection.statements
          .filter((s) => s.nodes.some((id) => ids.includes(id)))
          .flatMap((s) => s.nodes)
      : ids,
  );
  // offsets from the top-left corner of the nodes that have a position
  const placed = [...copied].flatMap((id) => request.positions[id] ?? []);
  const left = Math.min(...placed.map((p) => p.x));
  const top = Math.min(...placed.map((p) => p.y));
  const placedOffset = (id: string): Point | null => {
    const p = request.positions[id];
    return p ? { x: p.x - left, y: p.y - top } : null;
  };
  const offsetOf = (id: string): Point => placedOffset(id) ?? { x: 0, y: 0 };
  const units: readonly FragmentStatement[] = statementMode
    ? statementUnits(
        state,
        { path: request.path, workflow: request.workflow },
        new Set(ids),
        placedOffset,
        (node) => ({ declared: callOf(node).callee }),
      )
    : [];
  const fragmentNodes: Omit<FragmentNode, "offset">[] = statementMode
    ? projection.nodes
        .filter((n) => copied.has(n.id) && n.kind === "call")
        .map(callOf)
    : nodes.map(callOf);
  const edges: FragmentEdge[] = projection.edges
    .filter(
      (e) =>
        (statementMode || e.direct) &&
        copied.has(e.from.node) &&
        copied.has(e.to.node),
    )
    .map((e) => ({
      from: { node: e.from.node, port: e.from.port },
      to: { node: e.to.node, port: e.to.port },
    }));
  return {
    languageVersion,
    nodes: fragmentNodes.map((n) => ({ ...n, offset: offsetOf(n.source) })),
    edges,
    files: collectFiles(state, [
      ...fragmentNodes.filter((n) => !n.inline).map((n) => n.definition),
      ...units.flatMap((u) =>
        u.scoped.filter((c) => !c.inline).map((c) => c.definition),
      ),
    ]),
    statements: units,
    widened: units
      .filter((u) => u.nodes.some((n) => !ids.includes(n.source)))
      .map((u) => u.binds[0] ?? u.nodes[0]?.label ?? ""),
  };
}
