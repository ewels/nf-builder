// F-727: the differences between a pipeline's own metro map and its workflow, over the pinned corpus. Run by
// `pnpm test:corpus` after `pnpm corpus:fetch`.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { callTrees, processNames } from "../../src/metro/calls";
import { metroDifferences } from "../../src/metro/differences";
import { metroGraph } from "../../src/metro/graph";
import { diagnoseFiles } from "../diagnostics/open";
import { readTree } from "../model/read-tree";
import { projectorFor } from "../projection/open";

const CORPUS = join(import.meta.dirname, "../../../../.cache/corpus");

async function open(id: string) {
  const { model } = await diagnoseFiles(readTree(join(CORPUS, id)));
  const projector = await projectorFor(model);
  const ref = projector.workflows().find((w) => w.name === null);
  const entry = ref && projector.project(ref.path, null);
  if (!entry) throw new Error(`${id} has no entry workflow`);
  const project = (r: { path: string; workflow: string }) =>
    projector.project(r.path, r.workflow);
  return { entry, project };
}

describe("F-727 corpus metro maps", () => {
  it("F-727 FI-52: rnaseq's and fetchngs's own maps have no dead link that nf-metro's check-mapping doesn't also report", async () => {
    for (const [id, { unmapped, dead }] of Object.entries(CHECK_MAPPING)) {
      const { entry, project } = await open(id);
      const text = readFileSync(
        join(CORPUS, id, "assets/metro_map.mmd"),
        "utf8",
      );
      const found = metroDifferences(text, entry, project);
      const processes = processNames(callTrees(entry, project));
      console.log(
        `${id}: ${processes.length} processes, ${metroGraph(entry, project, null).stations.length} stations built; own map: ${found.added.length} new, ${found.removed.length} dead links, ${found.byName.length} linkable by name`,
      );
      // the entries stand for the processes check-mapping lists one by one
      expect(
        found.added.reduce((n, a) => n + a.processes, 0),
        id,
      ).toBe(unmapped);
      for (const link of found.removed)
        expect(dead, `${id} ${link.station}`).toContain(
          `${link.station}: ${link.pattern}`,
        );
    }
  });
});

/** What nf-metro's `check-mapping` reports for the same maps and process names: how many processes have no station, and the links that match nothing. */
const CHECK_MAPPING: Record<
  string,
  { readonly unmapped: number; readonly dead: readonly string[] }
> = {
  rnaseq: {
    unmapped: 112,
    // it writes the effective regex; this is the value as the map writes it
    dead: ["bowtie2_align: ALIGN_BOWTIE2:BOWTIE2_ALIGN_PE"],
  },
  fetchngs: { unmapped: 9, dead: [] },
};
