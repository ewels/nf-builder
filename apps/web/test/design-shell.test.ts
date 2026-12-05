// F-708, ADR 0101: the tokens the restyle adds, and the retired --tone-* aliases.
/// <reference types="node" />
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "../src");
const tokens = readFileSync(join(SRC, "tokens.css"), "utf8");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.(css|tsx?)$/.test(name) ? [path] : [];
  });
}

/** The text of the block that starts at the first occurrence of `selector` and ends at its closing brace. */
function block(selector: string): string {
  const start = tokens.indexOf(selector);
  expect(start, selector).toBeGreaterThanOrEqual(0);
  const open = tokens.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < tokens.length; i++) {
    if (tokens[i] === "{") depth++;
    if (tokens[i] === "}" && --depth === 0) return tokens.slice(open, i);
  }
  throw new Error("unclosed block");
}

describe("F-708 tokens", () => {
  it("F-708 UX-01 UX-24: --brand and --edge-unknown are defined in the light, dark and prefers-color-scheme blocks", () => {
    for (const selector of [
      ":root,\n.theme-light {",
      '.theme-dark,\n:root[data-theme="dark"] {',
      "@media (prefers-color-scheme: dark) {",
    ])
      for (const name of ["--brand:", "--edge-unknown:"])
        expect(block(selector), `${selector} ${name}`).toContain(name);
  });

  it("F-708 UX-22: every kind scope sets its foreground, background and edge", () => {
    for (const kind of [
      "process",
      "workflow",
      "param",
      "factory",
      "operator",
      "output",
      "code",
    ]) {
      const scope = block(`.kind-${kind} {`);
      expect(scope).toContain(`--kind-fg: var(--kind-${kind}-fg)`);
      expect(scope).toContain(`--kind-bg: var(--kind-${kind}-bg)`);
      expect(scope).toContain(`--kind-edge: var(--kind-${kind}-edge)`);
    }
  });

  it("F-708 ADR-0101: no --tone-* property is defined or read, and no tone-* class is used", () => {
    for (const file of files(SRC))
      expect(readFileSync(file, "utf8"), file).not.toMatch(/--tone-|\btone-/);
  });
});
