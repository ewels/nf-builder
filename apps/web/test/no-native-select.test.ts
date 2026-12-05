// F-707, QA-10, ADR 0098: the app has one select, the shared Select. A native <select> can't hold descriptions, groups or
// the app's styling, and it behaves differently in each browser, so none may come back.
/// <reference types="node" />
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "../src");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(ts|tsx)$/.test(name) && !name.endsWith(".d.ts") ? [path] : [];
  });
}

const NATIVE = [
  /<select[\s>]/,
  /createElement\(\s*["']select["']/,
  /HTMLSelectElement/,
];

describe("F-707 no native select (QA-10)", () => {
  it("F-707 QA-10: no source under apps/web/src uses a native select", () => {
    const files = sources(SRC);
    expect(files.length).toBeGreaterThan(50);
    const found = files.flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .flatMap((line, i) =>
          NATIVE.some((re) => re.test(line))
            ? [`${relative(SRC, file)}:${i + 1}: ${line.trim()}`]
            : [],
        ),
    );
    expect(found).toEqual([]);
  });
});
