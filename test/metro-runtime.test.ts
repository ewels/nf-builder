import { createHash } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  BUILD_HOSTS,
  fetchRuntime,
  type RuntimeAsset,
  type RuntimePins,
  readRuntimePins,
  runtimeFileName,
} from "../scripts/metro-runtime.ts";
import { metroRuntime } from "../scripts/metro-runtime-site.ts";

const sha = (data: string | Uint8Array): string =>
  createHash("sha256").update(data).digest("hex");
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const tmp = (): string => {
  const d = mkdtempSync(join(tmpdir(), "metro-runtime-"));
  dirs.push(d);
  return d;
};

const pins = (assets: RuntimeAsset[]): RuntimePins => ({
  pyodide: "1.0.0",
  nfMetro: "3.3.0",
  assets,
});
const asset = (body: string, path = "wheels/a.whl"): RuntimeAsset => ({
  path,
  url: `https://cdn.jsdelivr.net/${path}`,
  sha256: sha(body),
  bytes: body.length,
});

describe("F-607 metro runtime pins", () => {
  it("F-607 F-727 ADR-0017: pins are https on BUILD_HOSTS or a file under vendor/, paths under pyodide/ or wheels/, sha256 is 64 hex", () => {
    const real = readRuntimePins();
    expect(real.pyodide).toBe("314.0.8");
    expect(real.nfMetro).toBe("3.3.0");
    expect(real.assets).toHaveLength(11);
    expect(real.assets.flatMap((a) => a.file ?? [])).toEqual([
      "vendor/nf-metro-playground/nf_metro-3.3.0-py3-none-any.whl",
    ]);
    for (const a of real.assets) {
      if (a.url !== undefined) {
        expect(BUILD_HOSTS).toContain(new URL(a.url).hostname);
        expect(a.url.startsWith("https://")).toBe(true);
      }
      expect(/^(pyodide|wheels)\//.test(a.path)).toBe(true);
      expect(a.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
    const file = join(tmp(), "pins.json");
    const { url: _, ...local } = asset("x");
    for (const bad of [
      { ...asset("x"), url: "http://cdn.jsdelivr.net/x" },
      { ...asset("x"), url: "https://example.com/x" },
      { ...asset("x"), path: "../x" },
      { ...asset("x"), path: "other/x" },
      { ...asset("x"), sha256: "abc" },
      local,
      { ...asset("x"), file: "vendor/x" },
      { ...local, file: "vendor/../x" },
      { ...local, file: "/etc/passwd" },
      { ...local, file: "scripts/x" },
    ]) {
      writeFileSync(file, JSON.stringify(pins([bad])));
      expect(() => readRuntimePins(file)).toThrow();
    }
  });

  it("F-607: the worker's runtime constants equal scripts/metro-runtime.json", async () => {
    const { PYODIDE_VERSION, WHEELS } = await import(
      "../apps/web/src/metro/runtime.ts"
    );
    const real = readRuntimePins();
    expect(PYODIDE_VERSION).toBe(real.pyodide);
    expect([...WHEELS]).toEqual(
      real.assets
        .filter((a) => a.path.startsWith("wheels/"))
        .map(runtimeFileName),
    );
  });

  it("F-607: the wheel versions equal tools/oracle/nf-metro-requirements.txt", () => {
    const requirements = readFileSync(
      join(import.meta.dirname, "../tools/oracle/nf-metro-requirements.txt"),
      "utf8",
    );
    const wheels = readRuntimePins().assets.filter((a) =>
      a.path.startsWith("wheels/"),
    );
    expect(wheels).toHaveLength(6);
    for (const w of wheels) {
      // the vendored wheel is installed by its path, with the hash of that one file
      if (w.file !== undefined) {
        expect(requirements).toContain(
          `./${w.file} \\\n    --hash=sha256:${w.sha256}`,
        );
        continue;
      }
      const [name, version] = runtimeFileName(w)
        .replace(/\.whl$/, "")
        .split("-") as [string, string];
      expect(requirements, name).toMatch(
        new RegExp(`^${name.replace("_", "[-_]")}==${version} `, "m"),
      );
    }
  });
});

describe("F-607 fetchRuntime and the plugin", () => {
  it("F-727: a file asset is read from the repository, and its sha256 and size are checked", async () => {
    const root = tmp();
    mkdirSync(join(root, "vendor"));
    writeFileSync(join(root, "vendor/a.whl"), "hello");
    const { url: _, ...rest } = asset("hello");
    const local = { ...rest, file: "vendor/a.whl" };
    const offline = (() => {
      throw new Error("no fetch for a file");
    }) as unknown as typeof fetch;
    const dir = await fetchRuntime(tmp(), offline, pins([local]), root);
    expect(readFileSync(join(dir, "a.whl"), "utf8")).toBe("hello");
    writeFileSync(join(root, "vendor/a.whl"), "tampered");
    await expect(
      fetchRuntime(tmp(), offline, pins([local]), root),
    ).rejects.toThrow(/sha256/);
  });

  it("F-607: fetchRuntime verifies sha256 (stub fetch) and is a no-op the second time", async () => {
    const cache = tmp();
    const list = pins([asset("hello"), asset("core", "pyodide/pyodide.mjs")]);
    const calls: string[] = [];
    const stub = ((url: string) => {
      calls.push(url);
      const body = url.endsWith(".whl") ? "hello" : "core";
      return Promise.resolve(new Response(body));
    }) as unknown as typeof fetch;
    const dir = await fetchRuntime(cache, stub, list);
    expect(readFileSync(join(dir, "a.whl"), "utf8")).toBe("hello");
    expect(calls).toHaveLength(2);
    await fetchRuntime(cache, stub, list);
    expect(calls).toHaveLength(2);
    const wrong = (() =>
      Promise.resolve(new Response("tampered"))) as unknown as typeof fetch;
    await expect(
      fetchRuntime(tmp(), wrong, pins([asset("hello")])),
    ).rejects.toThrow(/sha256/);
    const gone = (() =>
      Promise.resolve(
        new Response("", { status: 503 }),
      )) as unknown as typeof fetch;
    await expect(
      fetchRuntime(tmp(), gone, pins([asset("hello")])),
    ).rejects.toThrow(/503/);
  });

  it("F-607: the plugin emits metro/<version>/* from the cache, and fails the build when a file can't be had", async () => {
    const list = pins([asset("hello"), asset("core", "pyodide/pyodide.mjs")]);
    const cache = tmp();
    mkdirSync(join(cache, "1.0.0"), { recursive: true });
    writeFileSync(join(cache, "1.0.0", "a.whl"), "hello");
    writeFileSync(join(cache, "1.0.0", "pyodide.mjs"), "core");
    const emitted: { fileName: string; source: Buffer }[] = [];
    const run = (dir: string) =>
      (
        metroRuntime({}, dir, list).generateBundle as unknown as (
          this: unknown,
        ) => Promise<void>
      ).call({ emitFile: (f: (typeof emitted)[number]) => emitted.push(f) });
    await run(cache);
    expect(emitted.map((f) => f.fileName).sort()).toEqual([
      "metro/1.0.0/a.whl",
      "metro/1.0.0/pyodide.mjs",
    ]);
    const original = globalThis.fetch;
    globalThis.fetch = (() =>
      Promise.resolve(new Response("", { status: 503 }))) as typeof fetch;
    try {
      await expect(run(tmp())).rejects.toThrow(/503/);
    } finally {
      globalThis.fetch = original;
    }
  });
});
