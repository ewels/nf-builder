import { createHash } from "node:crypto";
import fc from "fast-check";
import { unzipSync } from "fflate";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  baselineFromTree,
  changeCount,
  diffBaseline,
  gitBlobSha,
  isManagedBaselinePath,
  newFileMode,
  storedBytes,
  validBaseline,
} from "../../src/baseline/baseline";
import { sha1Hex } from "../../src/baseline/sha1";
import { exportMode, zipProject } from "../../src/export/zip-project";

const bytes = (...n: number[]) => new Uint8Array(n);
const VECTORS: [string, Uint8Array, string][] = [
  ["empty", new Uint8Array(0), "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391"],
  [
    "hello",
    new TextEncoder().encode("hello\n"),
    "ce013625030ba8dba906f756967f9e9ca394464a",
  ],
  [
    "BOM+CRLF",
    bytes(0xef, 0xbb, 0xbf, 0x61, 0x0d, 0x0a, 0x62),
    "29857843d1abb12a2139fdbfd17b79423d7c87f0",
  ],
];
const sha = (c: string) => c.repeat(40);

afterEach(() => vi.unstubAllGlobals());

describe("baseline", () => {
  it("F-408 IO-16 ADR-0114: gitBlobSha matches git hash-object for the empty file, hello\\n and BOM+CRLF bytes, with crypto.subtle and with the sha1Hex fallback", async () => {
    for (const [, data, want] of VECTORS)
      expect(await gitBlobSha(data)).toBe(want);
    vi.stubGlobal("crypto", {});
    for (const [, data, want] of VECTORS)
      expect(await gitBlobSha(data)).toBe(want);
  });

  it("F-408 IO-16: sha1Hex agrees with node:crypto on random byte arrays up to 3 blocks and on 1 MB", () => {
    const node = (d: Uint8Array) => createHash("sha1").update(d).digest("hex");
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 200 }), (d) => {
        expect(sha1Hex(d)).toBe(node(d));
      }),
      { numRuns: 200 },
    );
    const big = new Uint8Array(1_000_000).map((_, i) => (i * 31) & 255);
    expect(sha1Hex(big)).toBe(node(big));
  });

  it("F-408 IO-16 IO-20: storedBytes of a text file equals the bytes zipProject writes for it", () => {
    const texts = ["﻿a\r\nb", "no newline", "héllo ✓\n", ""];
    const zip = unzipSync(
      zipProject(
        texts.map((text, i) => ({ path: `f${i}.txt`, text })),
        { folder: "p" },
      ),
    );
    texts.forEach((text, i) => {
      expect(storedBytes({ text })).toEqual(zip[`p/f${i}.txt`]);
    });
    const raw = bytes(1, 2, 3);
    expect(storedBytes({ bytes: raw })).toBe(raw);
  });

  it("F-408 IO-16: diffBaseline lists added, modified and deleted paths sorted, puts .nf-builder/ paths in managed, and changeCount ignores managed", () => {
    const baseline = [
      { path: "b.nf", sha: sha("1"), mode: "100644" as const },
      { path: "a.nf", sha: sha("2"), mode: "100644" as const },
      { path: "gone.nf", sha: sha("3"), mode: "100644" as const },
      { path: "same.nf", sha: sha("4"), mode: "100644" as const },
      { path: ".nf-builder/old.json", sha: sha("5"), mode: "100644" as const },
    ];
    const files = new Map([
      ["b.nf", sha("9")],
      ["a.nf", sha("8")],
      ["z.nf", sha("7")],
      ["c.nf", sha("7")],
      ["same.nf", sha("4")],
      [".nf-builder/layout.json", sha("6")],
    ]);
    const list = diffBaseline(files, baseline);
    expect(list.added).toEqual(["c.nf", "z.nf"]);
    expect(list.modified).toEqual(["a.nf", "b.nf"]);
    expect(list.deleted).toEqual(["gone.nf"]);
    expect(list.managed).toEqual([
      { path: ".nf-builder/layout.json", change: "added" },
      { path: ".nf-builder/old.json", change: "deleted" },
    ]);
    expect(changeCount(list)).toBe(5);
    expect(isManagedBaselinePath(".nf-builder/layout.json")).toBe(true);
    expect(isManagedBaselinePath("a/.nf-builder/x")).toBe(false);
  });

  it("F-408 step 2 IO-16: a path in neither the baseline nor the project (a skipped file) is never listed", () => {
    const list = diffBaseline(new Map(), []);
    expect(changeCount(list)).toBe(0);
    expect(list.managed).toEqual([]);
  });

  it("F-408 IO-16: baselineFromTree keeps only blob entries whose paths are stored, with their sha and mode", () => {
    const entries = [
      { path: "a.nf", type: "blob", sha: sha("a"), mode: "100644" },
      { path: "bin/x.sh", type: "blob", sha: sha("b"), mode: "100755" },
      { path: "skipped.txt", type: "blob", sha: sha("c"), mode: "100644" },
      { path: "link", type: "blob", sha: sha("d"), mode: "120000" },
      { path: "dir", type: "tree", sha: sha("e"), mode: "040000" },
    ];
    expect(
      baselineFromTree(entries, ["a.nf", "bin/x.sh", "link", "dir"]),
    ).toEqual([
      { path: "a.nf", sha: sha("a"), mode: "100644" },
      { path: "bin/x.sh", sha: sha("b"), mode: "100755" },
    ]);
  });

  it("F-408 IO-04: validBaseline refuses unsafe paths, duplicates, non-hex SHAs and modes other than 100644/100755", () => {
    const ok = { path: "a.nf", sha: sha("a"), mode: "100644" };
    expect(
      validBaseline([ok, { ...ok, path: "b.nf", mode: "100755" }]),
    ).toHaveLength(2);
    expect(validBaseline([])).toEqual([]);
    expect(validBaseline([{ ...ok, extra: 1 }])).toEqual([ok]);
    for (const bad of [
      { ...ok, path: "../a.nf" },
      { ...ok, path: "/a.nf" },
      { ...ok, path: "a\\b.nf" },
      { ...ok, path: "dir/" },
      { ...ok, sha: "xyz" },
      { ...ok, sha: sha("A") },
      { ...ok, mode: "120000" },
      { ...ok, mode: undefined },
      null,
    ])
      expect(validBaseline([bad])).toBeNull();
    expect(validBaseline([ok, ok])).toBeNull();
    expect(validBaseline("x")).toBeNull();
  });

  it("F-409 IO-17 ADR-0057: newFileMode is 100755 under bin/ and resources/usr/bin/ and 100644 elsewhere, the same rule as exportMode", () => {
    for (const p of [
      "bin/run.sh",
      "modules/x/resources/usr/bin/t",
      "resources/usr/bin/t",
      "main.nf",
      "sub/bin/x",
      "binary/x",
    ])
      expect(exportMode(p) === 0o100755).toBe(newFileMode(p) === "100755");
    expect(newFileMode("bin/run.sh")).toBe("100755");
    expect(newFileMode("resources/usr/bin/t")).toBe("100755");
    expect(newFileMode("sub/bin/x")).toBe("100644");
  });
});
