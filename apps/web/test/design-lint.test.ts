// DESIGN.md, "Do's and Don'ts": the rules a test can hold the front end to.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(import.meta.dirname, "../src");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

const all = files(SRC);
const css = all.filter((f) => f.endsWith(".css"));
const tsx = all.filter((f) => /\.tsx?$/.test(f));
const read = (f: string) => readFileSync(f, "utf8");
const rel = (f: string) => relative(SRC, f);
const withoutComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "");
const isTokens = (f: string) => rel(f) === "tokens.css";

describe("design lint (DESIGN.md)", () => {
  it("finds the stylesheets and components", () => {
    expect(css.length).toBeGreaterThan(5);
    expect(tsx.length).toBeGreaterThan(50);
  });

  it("every var(--name) used in apps/web/src is defined", () => {
    const defined = new Set<string>();
    for (const f of all) {
      for (const m of read(f).matchAll(/(--[a-z][\w-]*)\s*:/g))
        defined.add(m[1] ?? "");
      for (const m of read(f).matchAll(/["'](--[a-z][\w-]*)["']/g))
        defined.add(m[1] ?? "");
    }
    const undefinedUses = new Set<string>();
    for (const f of [...css, ...tsx]) {
      for (const m of read(f).matchAll(/var\(\s*(--[a-z][\w-]*)/g)) {
        if (!defined.has(m[1] ?? "")) undefinedUses.add(`${rel(f)}: ${m[1]}`);
      }
    }
    expect([...undefinedUses]).toEqual([]);
  });

  it("colours are written only in tokens.css", () => {
    const found = css
      .filter((f) => !isTokens(f))
      .flatMap((f) =>
        [
          ...withoutComments(read(f)).matchAll(
            /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/g,
          ),
        ].map((m) => `${rel(f)}: ${m[0]}`),
      );
    expect(found).toEqual([]);
  });

  it("font families are named only in tokens.css", () => {
    const found = css
      .filter((f) => !isTokens(f))
      .flatMap((f) =>
        [...withoutComments(read(f)).matchAll(/font-family:\s*([^;]+);/g)]
          .filter(
            (m) =>
              !(m[1] ?? "").trim().startsWith("var(") &&
              (m[1] ?? "").trim() !== "inherit",
          )
          .map((m) => `${rel(f)}: ${m[0]}`),
      );
    expect(found).toEqual([]);
  });

  it("no native <select> or <datalist>: use Select, Combobox or SuggestField", () => {
    const found = tsx.flatMap((f) =>
      [...read(f).matchAll(/<(select|datalist)\b/g)].map(
        (m) => `${rel(f)}: <${m[1]}>`,
      ),
    );
    expect(found).toEqual([]);
  });
});
