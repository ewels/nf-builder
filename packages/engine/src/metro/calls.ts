// The calls a pipeline makes, as the metro map sees them (ADR 0142): each process with its fully qualified name, as
// Nextflow names it at run time (`NFCORE_RNASEQ:RNASEQ:FASTQC`), found by following calls into every modelled workflow.
import type { CallNode, GraphNode, Projection } from "@nf-builder/lang-core";

export type ProjectRef = (ref: {
  path: string;
  workflow: string;
}) => Projection | null;

/** One call, and what it calls when it is a modelled workflow. */
export interface CallTree {
  readonly node: CallNode;
  /** The qualified name: the names of the calls leading to it and its own, joined with `:`. */
  readonly name: string;
  /** The workflow's own projection; null for a process, an agent and a workflow that can't be read. */
  readonly body: Projection | null;
  readonly calls: readonly CallTree[];
  /** The processes it runs, itself included; an unread workflow counts as one. */
  readonly processes: number;
}

export const isCall = (n: GraphNode): n is CallNode => n.kind === "call";

/** The calls of a workflow body. A workflow that calls itself isn't followed again. */
export function callTrees(
  body: Projection,
  project: ProjectRef,
  path: readonly string[] = [],
  open: readonly string[] = [],
): CallTree[] {
  return body.nodes.filter(isCall).map((node): CallTree => {
    const { callee } = node;
    const names = [...path, callee.name];
    const name = names.join(":");
    const workflow = callee.declared ?? callee.name;
    const key = `${callee.path}>${workflow}`;
    const sub =
      callee.kind === "workflow" &&
      callee.status === "modelled" &&
      callee.path !== null &&
      !open.includes(key)
        ? project({ path: callee.path, workflow })
        : null;
    if (sub === null)
      return {
        node,
        name,
        body: null,
        calls: [],
        processes: 1,
      };
    const calls = callTrees(sub, project, names, [...open, key]);
    return {
      node,
      name,
      body: sub,
      calls,
      processes: calls.reduce((n, c) => n + c.processes, 0),
    };
  });
}

/** A workflow whose own calls couldn't be followed: its processes' names aren't known. */
export const isUnread = (tree: CallTree): boolean =>
  tree.body === null && tree.node.callee.kind === "workflow";

/** What a link is matched against for a call with no calls of its own: its qualified name, and a `:` when it is a workflow that couldn't be read. */
export const targetOf = (tree: CallTree): string =>
  isUnread(tree) ? `${tree.name}:` : tree.name;

/** The targets of everything the call runs, in statement order, each once. */
export function targetsOf(tree: CallTree): string[] {
  if (tree.body === null) return [targetOf(tree)];
  return [...new Set(tree.calls.flatMap(targetsOf))];
}

/** The qualified names of the processes the trees run, in statement order, each once. */
export function processNames(trees: readonly CallTree[]): string[] {
  const names = new Set<string>();
  const visit = (tree: CallTree): void => {
    if (tree.body !== null) tree.calls.forEach(visit);
    else if (!isUnread(tree)) names.add(tree.name);
  };
  trees.forEach(visit);
  return [...names];
}
