import type { GithubClient } from "@nf-builder/sources/github";
import { describe, expect, it, vi } from "vitest";
import { createBaselineTexts } from "../src/github/baseline-text";

const repo = { owner: "o", name: "n" };
const bytes = (...b: number[]) => new Uint8Array(b).buffer;

describe("baseline texts", () => {
  it("F-411 step 1 UX-63: baseline text is fetched once per (repo, sha), shared by concurrent calls, keeps a BOM, and a failure is retried", async () => {
    const readBlob = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(bytes(0xef, 0xbb, 0xbf, 0x61, 0x0d, 0x0a));
    const texts = createBaselineTexts(
      () => ({ readBlob }) as unknown as GithubClient,
    );
    await expect(texts.text(repo, "s1")).rejects.toThrow("offline");
    const [a, b] = await Promise.all([
      texts.text(repo, "s1"),
      texts.text(repo, "s1"),
    ]);
    expect(a).toEqual({ text: "﻿a\r\n" });
    expect(b).toBe(a);
    await texts.text(repo, "s1");
    expect(readBlob).toHaveBeenCalledTimes(2);
    await texts.text(repo, "s2");
    expect(readBlob).toHaveBeenCalledTimes(3);
  });

  it("F-411 step 1 UX-63: binary content gives { binary: true }; shaOf lists a commit's tree once", async () => {
    const readBlob = vi.fn().mockResolvedValue(bytes(0x61, 0x00, 0x62));
    const listTree = vi.fn().mockResolvedValue([
      { path: "a.nf", type: "blob", sha: "x1", mode: "100644", size: 1 },
      { path: "d", type: "tree", sha: "x2", mode: "040000", size: null },
    ]);
    const texts = createBaselineTexts(
      () => ({ readBlob, listTree }) as unknown as GithubClient,
    );
    expect(await texts.text(repo, "s")).toEqual({ binary: true });
    expect(await texts.shaOf(repo, "c", "a.nf")).toBe("x1");
    expect(await texts.shaOf(repo, "c", "d")).toBeNull();
    expect(listTree).toHaveBeenCalledTimes(1);
  });
});
