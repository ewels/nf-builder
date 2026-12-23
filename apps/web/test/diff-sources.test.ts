import type { GithubClient } from "@nf-builder/sources/github";
import { describe, expect, it, vi } from "vitest";

const readBlob = vi.fn(async () => new TextEncoder().encode("base").buffer);
vi.mock("../src/github/account-store", () => ({
  githubAccount: () => ({
    getState: () => ({
      client: () => ({ readBlob }) as unknown as GithubClient,
    }),
  }),
}));
vi.mock("../src/engine/engine-client", () => ({
  getEngine: () => ({
    readFile: async () => "now",
    readBytes: async () => null,
  }),
}));

describe("F-411 diff sources", () => {
  it("F-411 step 1 UX-63: diffSourcesFor reads the baseline through the session cache, so two sources for the same repository and SHA make one blob request", async () => {
    const { diffSourcesFor } = await import("../src/github/diff-sources");
    const signal = new AbortController().signal;
    const a = diffSourcesFor("o/n", () => ({ "main.nf": "s1" }));
    const b = diffSourcesFor("o/n", () => ({ "main.nf": "s1", "x.md": "s2" }));
    expect(await a.baseline("main.nf", signal)).toBe("base");
    expect(await b.baseline("main.nf", signal)).toBe("base");
    expect(readBlob).toHaveBeenCalledTimes(1);
    expect(await b.baseline("none.md", signal)).toBeNull();
    expect(await a.current("main.nf")).toBe("now");
    await expect(
      diffSourcesFor("not a repo", () => ({})).baseline("main.nf", signal),
    ).rejects.toThrow("isn't valid");
  });

  it("F-411 step 1 UX-63: sources given a function read the latest SHAs at each call", async () => {
    const { diffSourcesFor } = await import("../src/github/diff-sources");
    let shas: Record<string, string> = { "x.md": "s2" };
    const src = diffSourcesFor("o/n", () => shas);
    const signal = new AbortController().signal;
    expect(await src.baseline("late.md", signal)).toBeNull();
    shas = { "late.md": "s2" };
    expect(await src.baseline("late.md", signal)).toBe("base");
  });
});
