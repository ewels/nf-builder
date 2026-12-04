import { describe, expect, it } from "vitest";
import { isModuleSpecPath } from "../../src/module-spec/sibling";

describe("F-604 module spec paths", () => {
  it("F-604: isModuleSpecPath matches the basename meta.yml only", () => {
    expect(isModuleSpecPath("meta.yml")).toBe(true);
    expect(isModuleSpecPath("modules/local/a/meta.yml")).toBe(true);
    for (const no of [
      "meta.yaml",
      "Meta.yml",
      "modules/meta.yml.bak",
      "xmeta.yml",
      "modules/meta.yml/main.nf",
      "environment.yml",
    ])
      expect(isModuleSpecPath(no)).toBe(false);
  });
});
