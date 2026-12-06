import { describe, expect, it } from "vitest";
import { collectLabels } from "../../src/form/labels";

const use = (labels: string[]) => ({
  fq: "P",
  simple: "P",
  base: "P",
  labels,
  path: "main.nf",
});

describe("F-711 label suggestions", () => {
  it("F-711 step 5 UX-41: labels come from the processes and the withLabel selectors, sorted, without patterns", () => {
    const labels = collectLabels(
      {
        entry: null,
        uses: [use(["process_high"]), use(["big", "process_high"])],
      },
      [
        "process {\n  withLabel: process_low { cpus = 1 }\n  withLabel:'quoted' { cpus = 2 }\n  withLabel: 'big|small' { cpus = 3 }\n  withName: FOO { cpus = 4 }\n}",
      ],
    );
    expect(labels).toEqual(["big", "process_high", "process_low", "quoted"]);
  });
});
