// Shared by the metro tests: the projection of a project's entry workflow, and sample projects.

import type { EditState } from "../../src/edit/apply";
import { metroGraph } from "../../src/metro/graph";
import { createProjector } from "../../src/projection/project";

export const proc = (n: string): string =>
  `process ${n} {\n    input:\n    val x\n\n    output:\n    val y\n\n    script:\n    '${n}'\n}\n`;

export function graphOf(state: EditState, title: string | null = null) {
  const projector = createProjector(state.model, state.catalogue);
  const entry = projector.project("main.nf", null);
  if (!entry) throw new Error("no entry workflow");
  return metroGraph(entry, (r) => projector.project(r.path, r.workflow), title);
}

/** A has two terminals (B and C); D is reached through a chain and a branch from B. */
export const BRANCHING = [
  proc("A"),
  proc("B"),
  proc("C"),
  proc("D"),
  "workflow {",
  "    a = A(channel.of(1))",
  "    b = B(a)",
  "    c = C(a)",
  "    d = D(b.map { it }.collect())",
  "}",
  "",
].join("\n");
