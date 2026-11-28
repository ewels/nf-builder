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
    // a typed process only parses as typed after the file's flags; parsed, `env` is the qualifier and `file` the function
    // (the word alone is ambiguous for both, so the lexical fallback couldn't answer)
    const draft = (output: string) =>
      `process P {\n    cpus 2\n\n    input:\n    x: String\n\n    output:\n    ${output}\n\n    script:\n    "true"\n}`;
    const ask = async (text: string, word: string) =>
      (await service.hover({
        path: MODULE,
        text,
        offset: at(text, word),
        scope: "declaration",
      })) as HoverResult;
    const env = draft("env('X')");
    const decl = await ask(env, "cpus");
    expect(env.slice(decl.start, decl.end)).toBe("cpus");
    expect(decl.entries[0]?.kind).toBe("directive");
    expect((await ask(env, "env(")).entries.map((e) => e.kind)).toEqual([
      "qualifier",
    ]);
    const named = draft("r: Path = file('x')");
    expect((await ask(named, "file(")).entries.map((e) => e.kind)).toEqual([
      "function",
    ]);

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
