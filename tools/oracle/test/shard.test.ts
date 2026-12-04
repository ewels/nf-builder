import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { main } from "../src/cli.ts";
import type { ExecResult } from "../src/nextflow.ts";
import { inShard, parseShard } from "../src/shard.ts";

const res = (over: Partial<ExecResult> = {}): ExecResult => ({
  status: 0,
  signal: null,
  stdout: "",
  stderr: "",
  durationMs: 1,
  ...over,
});

describe("F-005 pnpm oracle --shard", () => {
  it("F-005: --shard <i>/<n> is 1-based and rejects anything else", () => {
    expect(parseShard("2/3")).toEqual({ index: 2, count: 3 });
    for (const bad of ["0/3", "4/3", "1/0", "x", "1-3", "1/3/4"])
      expect(() => parseShard(bad), bad).toThrow(/--shard/);
  });

  it("F-005: the shards of a list are disjoint and together hold every item", () => {
    const items = Array.from({ length: 11 }, (_, i) => i);
    for (const count of [1, 2, 3, 4]) {
      const parts = Array.from({ length: count }, (_, i) =>
        inShard(items, { index: i + 1, count }),
      );
      expect(parts.flat().sort((a, b) => a - b)).toEqual(items);
    }
    expect(inShard(items)).toEqual(items);
  });

  it("F-005: a plain run split into three shards reports every check of the unsharded run exactly once", () => {
    const rows = (argv: string[]): string[] => {
      const cache = mkdtempSync(join(tmpdir(), "oracle-shard-"));
      main(argv, {
        pin: { version: "1.2.3", sha256: "a".repeat(64) },
        exec: (args) =>
          args[0] === "-version"
            ? res({ stdout: "version 1.2.3 build 1" })
            : res(),
        env: {},
        oracleCache: cache,
        write: () => {},
      });
      return (
        JSON.parse(readFileSync(join(cache, "results.json"), "utf8")) as {
          results: { caseId: string; kind: string }[];
        }
      ).results.map((r) => `${r.caseId} ${r.kind}`);
    };
    const all = rows([]);
    const sharded = [1, 2, 3].map((i) => rows(["--shard", `${i}/3`]));
    for (const part of sharded) expect(part.length).toBeLessThan(all.length);
    expect(sharded.flat().sort()).toEqual([...all].sort());
  }, 60_000);

  it("F-005: a malformed --shard exits 2", () => {
    expect(main(["--shard", "5/3"], { write: () => {} })).toBe(2);
  });
});
