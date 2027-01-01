import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { headPolicyProblems } from "../scripts/check-site.ts";
import { metroPlayground } from "../scripts/metro-playground-site.ts";
import { readRuntimePins, runtimeFileName } from "../scripts/metro-runtime.ts";

const PAGE = join(import.meta.dirname, "../vendor/nf-metro-playground/page");
const vendored = (readdirSync(PAGE, { recursive: true }) as string[]).filter(
  (f) => statSync(join(PAGE, f)).isFile(),
);

async function emitted(): Promise<Map<string, Buffer>> {
  const files = new Map<string, Buffer>();
  await (
    metroPlayground().generateBundle as unknown as (
      this: unknown,
    ) => Promise<void> | void
  ).call({
    emitFile: (f: { fileName: string; source: string | Buffer }) =>
      files.set(f.fileName, Buffer.from(f.source)),
  });
  return files;
}
const text = (files: Map<string, Buffer>, name: string): string =>
  (files.get(`metro/playground/${name}`) as Buffer).toString("utf8");

describe("F-727 the metro map editor page", () => {
  it("F-727: the vendored page is served unchanged under metro/playground/, beside runtime.json, host.css and our font", async () => {
    const files = await emitted();
    expect([...files.keys()].sort()).toEqual(
      [...vendored, "runtime.json", "host.css", "InterVariable.woff2"]
        .map((f) => `metro/playground/${f}`)
        .sort(),
    );
    for (const name of vendored) {
      if (name === "index.html") continue;
      expect(
        files.get(`metro/playground/${relative(PAGE, join(PAGE, name))}`),
        name,
      ).toEqual(readFileSync(join(PAGE, name)));
    }
  });

  it("F-727 QA-30: index.html starts <head> with the policy, and is otherwise the vendored one", async () => {
    const html = text(await emitted(), "index.html");
    expect(headPolicyProblems(html)).toEqual([]);
    const head = html.indexOf("<meta http-equiv");
    const after = html.indexOf(">", html.indexOf('<meta name="referrer"'));
    expect(html.slice(0, head) + html.slice(after + 1)).toBe(
      readFileSync(join(PAGE, "index.html"), "utf8"),
    );
  });

  it("F-727: runtime.json names our Pyodide folder and every pinned wheel, relative to worker.js", async () => {
    const pins = readRuntimePins();
    expect(JSON.parse(text(await emitted(), "runtime.json"))).toEqual({
      pyodide: `../${pins.pyodide}/`,
      wheels: pins.assets
        .filter((a) => a.path.startsWith("wheels/"))
        .map((a) => `../${pins.pyodide}/${runtimeFileName(a)}`),
    });
  });

  it("F-727: host.css themes the editor with the values of tokens.css, dark unless the theme is light", async () => {
    const css = text(await emitted(), "host.css");
    const block = (selector: string): string => {
      const start = css.indexOf(`\n${selector} {`);
      expect(start, selector).toBeGreaterThanOrEqual(0);
      return css.slice(start, css.indexOf("}", start));
    };
    expect(block(":root")).toContain("--nfb-bg: #0d1014;");
    expect(block(':root[data-theme="light"]')).toContain("--nfb-bg: #f4f5f7;");
    for (const name of [
      "bg",
      "panel",
      "panel-2",
      "border",
      "control-border",
      "text",
      "muted",
      "accent",
      "accent-text",
      "accent-press",
      "danger",
      "danger-bg",
    ])
      expect(css).toMatch(new RegExp(`--pg-${name}: var\\(--nfb-`));
    // every variable the rules read is one the token blocks define
    for (const [, used] of css.matchAll(/var\((--nfb-[a-z0-9-]+)\)/g))
      expect(css).toContain(`${used}:`);
  });
});
