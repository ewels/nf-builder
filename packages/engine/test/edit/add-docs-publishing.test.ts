import { describe, expect, it } from "vitest";
import { docsPublishingFor } from "../../src/templates";
import { accepted, commit, refused, stateFor, texts, version } from "./helpers";

const docs = await docsPublishingFor(version);
const command = { kind: "addDocsPublishing" } as const;
const files = { "main.nf": "workflow {\n}\n", "README.md": "# P\n" };

describe("F-606 addDocsPublishing", () => {
  it("F-606 FI-43: addDocsPublishing creates the missing files and edits README in one undo step; undo restores the project", async () => {
    const state = { ...(await stateFor(files)), docsPublishing: docs };
    const before = texts(state);
    const result = accepted(state, command);
    expect(result.patches.map((p) => p.path).sort()).toEqual([
      ".github/workflows/docs.yml",
      "README.md",
      "docs/output.md",
      "docs/usage.md",
    ]);
    commit(state, result);
    const after = texts(state);
    expect(after["README.md"]).toBe(`# P\n\n${docs.readme}`);
    expect(after["docs/usage.md"]).toContain("# Usage");
    // the inverse is one patch list: applying it puts the project back
    const { applyPatches } = await import("../../src/edit/patches");
    const current = new Map(Object.entries(after));
    const undone = applyPatches(current, result.inverse);
    for (const [path, text] of undone.files)
      if (text !== null) expect(text).toBe(before[path]);
    expect(
      result.inverse.filter((p) => p.kind === "delete").map((p) => p.path),
    ).toEqual(expect.arrayContaining(["docs/usage.md", "docs/output.md"]));
  });

  it("F-606 FI-43: refused when already set up", async () => {
    const state = { ...(await stateFor(files)), docsPublishing: docs };
    commit(state, accepted(state, command));
    const again = refused(state, command);
    expect(again.code).toBe("invalid");
    expect(again.message).toContain("Docs publishing is already set up.");
  });

  it("F-606 FI-43: a project with its own docs file keeps it; a missing README is created", async () => {
    const state = {
      ...(await stateFor({
        "main.nf": "workflow {\n}\n",
        "docs/usage.md": "mine\n",
      })),
      docsPublishing: docs,
    };
    const result = accepted(state, command);
    expect(result.patches.map((p) => p.path)).not.toContain("docs/usage.md");
    commit(state, result);
    expect(texts(state)["docs/usage.md"]).toBe("mine\n");
    expect(texts(state)["README.md"]).toBe(docs.readme);
  });
});
