// F-709, ADR 0098: the base layer and the static guards for plain buttons and dialogs.
/// <reference types="node" />
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "../src");

describe("F-709 base layer", () => {
  it("F-709 step 1 QA-10: links read the accent and base.css styles text fields, radios and checkboxes", () => {
    const css = readFileSync(join(SRC, "ui/base.css"), "utf8").replace(
      /\/\*[\s\S]*?\*\//g,
      "",
    );
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
      selector: (m[1] as string).trim(),
      body: m[2] as string,
    }));
    const has = (selector: RegExp, decl: RegExp): boolean =>
      rules.some((r) => selector.test(r.selector) && decl.test(r.body));
    expect(has(/^a$/, /color:\s*var\(--accent\)/)).toBe(true);
    expect(has(/(^|,\s*)input/, /height:\s*var\(--control-md\)/)).toBe(true);
    expect(has(/(^|,\s*)input/, /border-color:\s*var\(--border-strong\)/)).toBe(
      true,
    );
    expect(
      has(/(^|,\s*)textarea/, /border-color:\s*var\(--border-strong\)/),
    ).toBe(true);
    expect(has(/checkbox/, /accent-color:\s*var\(--accent\)/)).toBe(true);
    expect(has(/radio/, /accent-color:\s*var\(--accent\)/)).toBe(true);
  });
});
