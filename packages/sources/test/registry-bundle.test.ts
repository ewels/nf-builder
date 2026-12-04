import { readFileSync } from "node:fs";
import type { SnapshotModuleBundle } from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import {
  bundleUrl,
  createLiveClient,
  createRegistryClient,
  createSnapshotClient,
  resolveBundles,
} from "../src/index";
import { jsonResponse, rejection, SNAPSHOT_URL, serve } from "./helpers";

const bundleText = (name: string, version: string) =>
  readFileSync(
    new URL(
      `../../../tools/registry-snapshot/test/fixtures/expected/registry/modules/${name}/${version}.json`,
      import.meta.url,
    ),
    "utf8",
  );
const FASTQC = "0.0.0-6d1763b";
const URL_FASTQC = `${SNAPSHOT_URL}modules/nf-core/fastqc/${FASTQC}.json`;
const BAM = "0.0.0-df69bf6";

const serveBundles = (
  override: (url: string) => Response | undefined = () => undefined,
) =>
  serve((url) => {
    const o = override(url);
    if (o) return o;
    const m = /\/modules\/(.+)\/([^/]+)\.json$/.exec(url);
    if (m && url.startsWith(SNAPSHOT_URL)) {
      try {
        return jsonResponse(bundleText(m[1] as string, m[2] as string));
      } catch {
        return jsonResponse("{}", "application/json", 404);
      }
    }
    return undefined;
  });
const snapshotClient = (f: ReturnType<typeof serve>) =>
  createSnapshotClient({ snapshotUrl: SNAPSHOT_URL, fetch: f.fetch });

describe("registry bundle", () => {
  it("F-504 IO-32 ADR-0050: bundle reads <snapshot>/modules/nf-core/fastqc/0.0.0-6d1763b.json from the document's fetch and never a registry host", async () => {
    const f = serveBundles();
    const bundle = await snapshotClient(f).bundle("nf-core/fastqc", FASTQC);
    expect(bundle.name).toBe("nf-core/fastqc");
    expect(bundle.files.map((x) => x.path)).toContain("main.nf");
    expect(f.calls.map((c) => c.url)).toEqual([URL_FASTQC]);
    expect(f.calls[0]?.init?.credentials).toBe("omit");
    expect(bundleUrl(SNAPSHOT_URL, "nf-core/fastqc", FASTQC)).toBe(URL_FASTQC);
  });

  it("F-504: bundle 404 or 410 is unavailable; other non-2xx http; wrong format, name or version mismatch, a file with neither text nor base64 is invalid", async () => {
    const make = (response: () => Response) =>
      snapshotClient(
        serveBundles((u) => (u === URL_FASTQC ? response() : undefined)),
      );
    for (const status of [404, 410]) {
      const e = await rejection(
        make(() => jsonResponse("{}", "application/json", status)).bundle(
          "nf-core/fastqc",
          FASTQC,
        ),
      );
      expect(e.code).toBe("unavailable");
      expect(e.message).toBe(
        `This registry snapshot has no bundle for nf-core/fastqc ${FASTQC}.`,
      );
    }
    expect(
      (
        await rejection(
          make(() => jsonResponse("x", "text/html", 500)).bundle(
            "nf-core/fastqc",
            FASTQC,
          ),
        )
      ).code,
    ).toBe("http");
    const base = JSON.parse(bundleText("nf-core/fastqc", FASTQC));
    for (const patch of [
      { format: 2 },
      { name: "nf-core/other" },
      { version: "9" },
      { files: [{ path: "main.nf" }] },
      { files: "x" },
      { requires: [{ name: "../x", version: "1" }] },
    ]) {
      const body = JSON.stringify({ ...base, ...patch });
      expect(
        (
          await rejection(
            make(() => jsonResponse(body)).bundle("nf-core/fastqc", FASTQC),
          )
        ).code,
      ).toBe("invalid");
    }
  });

  it("F-504: an invalid name or version (../x, NF-core/x, empty) is refused before any fetch", async () => {
    const f = serveBundles();
    const client = snapshotClient(f);
    for (const [name, version] of [
      ["../x", "1"],
      ["NF-core/x", "1"],
      ["", "1"],
      ["nf-core/fastqc", ""],
      ["nf-core/fastqc", "../1"],
    ] as const) {
      expect((await rejection(client.bundle(name, version))).code).toBe(
        "invalid",
      );
    }
    expect(f.calls).toHaveLength(0);
  });

  it("F-504 IO-32: resolveBundles follows bam_applybqsr's pinned requires to both bundles; a cycle or depth over 8 rejects invalid", async () => {
    const f = serveBundles();
    const client = snapshotClient(f);
    const root = await client.bundle("nf-core/bam_applybqsr", BAM);
    const tree = await resolveBundles(client, root);
    expect(tree.bundle.name).toBe("nf-core/bam_applybqsr");
    expect(tree.requires.map((r) => r.bundle.name)).toEqual(
      root.requires.map((r) => r.name),
    );
    expect(tree.requires).toHaveLength(2);

    const chain = (
      name: string,
      next: string | null,
    ): SnapshotModuleBundle => ({
      format: 1,
      name,
      version: "1",
      checksum: "sha256:0",
      component: "X",
      requires: next ? [{ name: next, version: "1" }] : [],
      files: [{ path: "main.nf", text: "" }],
    });
    const cyc = {
      bundle: async (name: string) =>
        chain(name, name === "a/a" ? "a/b" : "a/a"),
    };
    expect(
      (await rejection(resolveBundles(cyc, chain("a/a", "a/b")))).code,
    ).toBe("invalid");
    const deep = {
      bundle: async (name: string) => chain(name, `a/n${name.length}x`),
    };
    expect(
      (await rejection(resolveBundles(deep, chain("a/n", "a/n1x")))).code,
    ).toBe("invalid");
  });

  it("F-504 ADR-0050: the live and combined clients delegate bundle to the snapshot", async () => {
    const f = serveBundles();
    const snapshot = snapshotClient(f);
    const combined = createRegistryClient({
      snapshotUrl: SNAPSHOT_URL,
      fetch: f.fetch,
      live: true,
    });
    const live = createLiveClient({
      snapshot,
      fetch: f.fetch,
    } as Parameters<typeof createLiveClient>[0]);
    expect((await combined.bundle("nf-core/fastqc", FASTQC)).version).toBe(
      FASTQC,
    );
    expect((await live.bundle("nf-core/fastqc", FASTQC)).version).toBe(FASTQC);
    expect(f.calls.some((c) => c.url.includes("registry.nextflow.io"))).toBe(
      false,
    );
  });
});
