import type { ConfigAst } from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import { collectLabels } from "../../src/form/labels";

const use = (labels: string[]) => ({
  fq: "P",
  simple: "P",
  base: "P",
  labels,
  path: "main.nf",
});
const selector = (
  kind: string,
  target: string,
  statements: unknown[] = [],
) => ({
  kind: "ConfigSelector",
  selector: { name: kind },
  target: { name: target },
  statements,
});

describe("F-711 label suggestions", () => {
  it("F-711 step 5 UX-41: labels come from the processes and the parsed withLabel selectors, nested ones too, sorted, without patterns or withName", () => {
    const ast = {
      kind: "ConfigFile",
      statements: [
        {
          kind: "ConfigBlock",
          statements: [
            selector("withLabel", "process_low"),
            selector("withLabel", "big|small"),
            selector("withName", "FOO"),
            {
              kind: "ConfigBlock",
              statements: [selector("withLabel", "in_profile")],
            },
          ],
        },
      ],
    } as unknown as ConfigAst;
    const labels = collectLabels(
      {
        entry: null,
        uses: [use(["process_high"]), use(["big", "process_high"])],
      },
      [ast, null],
    );
    expect(labels).toEqual([
      "big",
      "in_profile",
      "process_high",
      "process_low",
    ]);
  });
});
