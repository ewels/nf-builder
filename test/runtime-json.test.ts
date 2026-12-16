import type { Plugin } from "vite";
import { describe, expect, it } from "vitest";
import { runtimeJson } from "../scripts/runtime-json.ts";

describe("nf-builder-runtime.json", () => {
  it("F-412 IO-19: the build emits nf-builder-runtime.json containing {}", () => {
    const plugin = runtimeJson() as Plugin & { generateBundle: () => void };
    const emitted: { fileName: string; source: string }[] = [];
    plugin.generateBundle.call({
      emitFile: (f: { fileName: string; source: string }) => emitted.push(f),
    } as never);
    expect(emitted).toEqual([
      { type: "asset", fileName: "nf-builder-runtime.json", source: "{}" },
    ]);
    expect(plugin.apply).toBe("build");
  });
});
