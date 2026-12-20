import type {
  DownloadedFile,
  GithubClient,
  RepoListing,
} from "@nf-builder/sources/github";
import { describe, expect, it } from "vitest";
import {
  fetchConfigs,
  fetchEntry,
  fetchRest,
  listPipeline,
  PIPELINE_IGNORE,
  PipelineImportError,
} from "../src/import/pipeline-import";

type TreeEntry = RepoListing["entries"][number];
const SHA = "955c892d80927cee633765e6e390f9cc6b7235c9";
const file = (path: string, size = 10): TreeEntry =>
  ({ path, mode: "100644", type: "blob", sha: path, size }) as TreeEntry;

const PATHS = [
  "main.nf",
  "nextflow.config",
  "start.nf",
  "conf/base.config",
  "conf/modules.config",
  "tests/nextflow.config",
  "modules/local/x/main.nf",
  "assets/logo.png",
  "work/skip.txt",
  ".nf-builder/layout.json",
];

/** A client that lists `entries` and records what each download call asked for. */
function fake(entries: readonly TreeEntry[] = PATHS.map((p) => file(p))) {
  const calls: string[][] = [];
  const client = {
    list: async (input: { repo: { owner: string; name: string } }) =>
      ({
        repo: input.repo,
        ref: null,
        sha: SHA,
        entries,
      }) satisfies RepoListing,
    download: async (
      _repo: unknown,
      _sha: string,
      files: readonly { path: string }[],
      o?: { onProgress?(done: number, total: number): void },
    ): Promise<DownloadedFile[]> => {
      calls.push(files.map((f) => f.path).sort());
      for (let i = 0; i < files.length; i++)
        o?.onProgress?.(i + 1, files.length);
      return files.map((f) => ({
        path: f.path,
        bytes: new TextEncoder().encode(f.path).buffer as ArrayBuffer,
      }));
    },
  } as unknown as GithubClient;
  return { client, calls };
}

const req = { repo: "example/greetings", ref: "" };

describe("F-414 pipeline import fetch", () => {
  it("F-414 IO-12: listPipeline refuses over-limit or empty plans before any download and skips .nf-builder/", async () => {
    const { client, calls } = fake();
    const listed = await listPipeline(client, req);
    const paths = listed.plan.files.map((f) => f.path);
    expect(paths).not.toContain(".nf-builder/layout.json");
    expect(paths).not.toContain("work/skip.txt");
    expect(paths).toContain("assets/logo.png");
    expect(PIPELINE_IGNORE).toContain("/.nf-builder/");
    expect(PIPELINE_IGNORE).toContain("work/");

    const big = fake([file("main.nf", 999_999), file("a.txt", 999_999)]);
    const many = Array.from({ length: 20_001 }, (_, i) => file(`f${i}.txt`, 1));
    const huge = Array.from({ length: 201 }, (_, i) =>
      file(`f${i}.txt`, 999_999),
    );
    for (const entries of [many, huge])
      await expect(listPipeline(fake(entries).client, req)).rejects.toThrow(
        /example\/greetings is over the import limit/,
      );
    await expect(
      listPipeline(fake([file("work/a.txt")]).client, req),
    ).rejects.toBeInstanceOf(PipelineImportError);
    expect(calls).toEqual([]);
    expect(big.calls).toEqual([]);
  });

  it("F-414 IO-23: fetchEntry downloads nextflow.config and main.nf first and the mainScript when asked; fetchConfigs the other reviewed configs; fetchRest the rest; each file once", async () => {
    const { client, calls } = fake();
    const listed = await listPipeline(client, req);
    const seen: string[][] = [];
    let asked = 0;
    const entry = await fetchEntry(
      client,
      listed,
      async (paths, files) => {
        seen.push(files.map((f) => f.path).sort());
        expect(paths).toContain("start.nf");
        if (!files.some((f) => f.path === "start.nf")) {
          asked++;
          return { kind: "needs", path: "start.nf" };
        }
        return { kind: "entry", path: "start.nf" };
      },
      {},
    );
    if ("refused" in entry) throw new Error(entry.refused);
    expect(entry.entry).toBe("start.nf");
    expect(asked).toBe(1);
    expect(calls).toEqual([["main.nf", "nextflow.config"], ["start.nf"]]);
    expect(seen).toEqual([
      ["main.nf", "nextflow.config"],
      ["main.nf", "nextflow.config", "start.nf"],
    ]);

    const withConfigs = await fetchConfigs(client, listed, entry.files, {});
    expect(calls[2]).toEqual(["conf/base.config", "conf/modules.config"]);
    expect(withConfigs.map((f) => f.path)).toEqual([
      "main.nf",
      "nextflow.config",
      "start.nf",
      "conf/base.config",
      "conf/modules.config",
    ]);

    const progress: [number, number][] = [];
    const all = await fetchRest(client, listed, withConfigs, {
      onProgress: (done, total) => progress.push([done, total]),
    });
    expect(calls[3]?.sort()).toEqual(
      [
        "assets/logo.png",
        "modules/local/x/main.nf",
        "tests/nextflow.config",
      ].sort(),
    );
    const everything = listed.plan.files.map((f) => f.path).sort();
    expect(all.map((f) => f.path).sort()).toEqual(everything);
    expect(calls.flat().sort()).toEqual(everything);
    expect(progress.at(-1)).toEqual([everything.length, everything.length]);
  });

  it("F-414 IO-23: a refusal after fetchEntry downloads nothing more", async () => {
    const { client, calls } = fake();
    const listed = await listPipeline(client, req);
    const result = await fetchEntry(
      client,
      listed,
      async () => ({
        ok: false,
        revision: 1,
        code: "invalid",
        message: "example/greetings can't be included.",
        path: null,
        problems: [],
      }),
      {},
    );
    expect(result).toEqual({ refused: "example/greetings can't be included." });
    expect(calls).toEqual([["main.nf", "nextflow.config"]]);

    const none = fake([file("README.md")]);
    const l2 = await listPipeline(none.client, req);
    const r2 = await fetchEntry(
      none.client,
      l2,
      async () => ({
        ok: false,
        revision: null,
        code: "invalid",
        message: "no main.nf",
        path: null,
        problems: [],
      }),
      {},
    );
    expect(r2).toEqual({ refused: "no main.nf" });
    expect(none.calls).toEqual([]);
  });

  it("F-414 IO-23: asking for the entry script twice is an error, not a loop", async () => {
    const { client } = fake();
    const listed = await listPipeline(client, req);
    await expect(
      fetchEntry(
        client,
        listed,
        async () => ({ kind: "needs", path: "start.nf" }),
        {},
      ),
    ).rejects.toBeInstanceOf(PipelineImportError);
  });
});
