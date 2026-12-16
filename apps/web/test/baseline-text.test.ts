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

  it("F-411 step 1 UX-63: binary content gives { binary: true }, and text() fetches once per (repo, sha)", async () => {
    const readBlob = vi.fn().mockResolvedValue(bytes(0x61, 0x00, 0x62));
    const texts = createBaselineTexts(
      () => ({ readBlob }) as unknown as GithubClient,
    );
    expect(await texts.text(repo, "s")).toEqual({ binary: true });
    expect(await texts.text(repo, "s")).toEqual({ binary: true });
    expect(readBlob).toHaveBeenCalledTimes(1);
    await texts.text({ owner: "o", name: "other" }, "s");
    expect(readBlob).toHaveBeenCalledTimes(2);
  });

  it("F-411 step 1 UX-63: aborting the first consumer mid-read doesn't cancel or evict the shared read; the second consumer gets it with one fetch", async () => {
    let release: (b: ArrayBuffer) => void = () => {};
    const readBlob = vi.fn(
      (_r: unknown, _s: string, signal?: AbortSignal) =>
        new Promise<ArrayBuffer>((resolve, reject) => {
          release = resolve;
          signal?.addEventListener("abort", () => reject(new Error("aborted")));
        }),
    );
    const texts = createBaselineTexts(
      () => ({ readBlob }) as unknown as GithubClient,
    );
    const first = new AbortController();
    const a = texts.text(repo, "s", first.signal);
    const caught = a.catch((e: unknown) => e);
    first.abort(new Error("gone"));
    expect(await caught).toEqual(new Error("gone"));
    const b = texts.text(repo, "s", new AbortController().signal);
    release(bytes(0x61));
    expect(await b).toEqual({ text: "a" });
    expect(readBlob).toHaveBeenCalledTimes(1);
  });
});
