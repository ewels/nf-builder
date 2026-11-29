import { describe, expect, it } from "vitest";
import { installedPackVersions } from "../../src/packs";
import { loadTemplateSet, templateFiles } from "../../src/templates";
import { diagnoseFiles } from "../diagnostics/open";

const version = installedPackVersions()[0] as string;

describe("F-312 templates", () => {
  it("F-312 F-203 LA-54: no template raises a documentation suggestion", async () => {
    const set = await loadTemplateSet(version);
    for (const t of [set.blank, ...set.templates]) {
      const { diagnoser } = await diagnoseFiles(
        await templateFiles(version, t.id),
      );
      expect(
        diagnoser.all().filter((d) => d.code.startsWith("undocumented-")),
        t.id,
      ).toEqual([]);
    }
  });
});
