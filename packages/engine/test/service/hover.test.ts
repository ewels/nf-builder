import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createEngineService, type HoverResult } from "../../src";
import { installedPackVersions } from "../../src/packs";
import { readTree } from "../model/read-tree";

const version = installedPackVersions()[0] as string;
const cases = new URL("../../../../tools/oracle/cases/", import.meta.url)
  .pathname;
const MODULE = "modules/local/greet/main.nf";

const opened = async () => {
  const service = createEngineService();
  const files = readTree(join(cases, "f303-configure-start"));
  await service.open({ version, files });
  return { service };
};

const at = (text: string, word: string) => text.indexOf(word) + 1;

describe("F-317 engine service hover", () => {
  it("F-317 ADR-0073: `hover` with scope declaration uses the file's flags; scope file parses the sent text; no project gives null", async () => {
    const closed = createEngineService();
    expect(
      await closed.hover({
        path: "main.nf",
        text: "",
        offset: 0,
        scope: "file",
      }),
    ).toBeNull();

    const { service } = await opened();
    // a typed process only parses as typed after the file's flags: `tag` in the typed outputs resolves as a function
    const draft =
      "process P {\n    cpus 2\n\n    output:\n    r: Path = file('x')\n}";
    const decl = (await service.hover({
      path: MODULE,
      text: draft,
      offset: at(draft, "cpus"),
      scope: "declaration",
    })) as HoverResult;
    expect(draft.slice(decl.start, decl.end)).toBe("cpus");
    expect(decl.entries[0]?.kind).toBe("directive");
    const fn = (await service.hover({
      path: MODULE,
      text: draft,
      offset: at(draft, "file("),
      scope: "declaration",
    })) as HoverResult;
    expect(fn.entries.map((e) => e.kind)).toEqual(["function"]);

    const whole = (await service.hover({
      path: "other.nf",
      text: "nextflow.enable.types = true\n",
      offset: 4,
      scope: "file",
    })) as HoverResult;
    expect(whole.entries[0]?.kind).toBe("featureFlag");

    // text that doesn't parse still answers for the word under the cursor
    const broken = "process P {\n    cpus 2\n    input: ((\n";
    const lexical = (await service.hover({
      path: MODULE,
      text: broken,
      offset: at(broken, "cpus"),
      scope: "declaration",
    })) as HoverResult;
    expect(lexical.entries[0]?.title).toBe("cpus");
    expect(
      await service.hover({
        path: MODULE,
        text: broken,
        offset: 0,
        scope: "file",
      }),
    ).toBeNull();
  });
});
