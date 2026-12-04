import { describe, expect, it } from "vitest";
import { createEngineService, type EngineRefusal } from "../../src";
import { installedPackVersions } from "../../src/packs";

const version = installedPackVersions()[0] as string;
const must = <T extends object>(r: T | EngineRefusal): T => {
  if ("ok" in r && r.ok === false)
    throw new Error(`refused: ${r.code}: ${r.message}`);
  return r as T;
};

describe("F-606 engine service docs publishing", () => {
  it("F-606 FI-43: preview lists creates, readme and kept (paths only); apply adds them as one undo step; undo removes them", async () => {
    const service = createEngineService();
    await service.open({
      version,
      files: [
        { path: "main.nf", text: "workflow {\n}\n" },
        { path: "README.md", text: "# P\n" },
        { path: "docs/usage.md", text: "mine\n" },
      ],
    });
    const preview = must(await service.docsPublishingPreview());
    expect(preview.creates).toEqual([
      ".github/workflows/docs.yml",
      "docs/output.md",
    ]);
    expect(preview.readme).toBe(true);
    expect(preview.kept).toEqual(["docs/usage.md"]);
    const applied = must(
      await service.apply({ kind: "addDocsPublishing" }, preview.revision),
    );
    expect("revision" in applied).toBe(true);
    expect(await service.readFile("docs/output.md")).toContain("# Output");
    expect(await service.readFile("README.md")).toContain("Settings → Pages");
    expect(await service.readFile("docs/usage.md")).toBe("mine\n");
    const again = must(await service.docsPublishingPreview());
    expect(again.creates).toEqual([]);
    expect(again.readme).toBe(false);
    const refused = await service.apply(
      { kind: "addDocsPublishing" },
      again.revision,
    );
    expect(refused).toMatchObject({ ok: false, code: "invalid" });
    must(await service.undo(again.revision));
    expect(await service.readFile("docs/output.md")).toBeNull();
    expect(await service.readFile("README.md")).toBe("# P\n");
  });

  it("F-606: preview with no project open is refused", async () => {
    expect(await createEngineService().docsPublishingPreview()).toMatchObject({
      ok: false,
      code: "no-project",
    });
  });
});
