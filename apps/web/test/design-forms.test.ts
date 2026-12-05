// F-709, ADR 0098: the base layer and the static guards for plain buttons and dialogs.
/// <reference types="node" />
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "../src");

function walk(dir: string, ext: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p, ext));
    else if (name.endsWith(ext)) out.push(p);
  }
  return out.sort();
}

const rel = (p: string): string => relative(SRC, p);
// T4 removes this list: these files are restyled in the next commit.
const DEFERRED =
  /^(canvas\/breadcrumb|details\/port-form|import\/import-error-actions|module-spec\/|popup\/|schema\/|shell\/status-bar|ui\/combobox|ui\/segmented)/;
const TSX = walk(SRC, ".tsx").filter((f) => !DEFERRED.test(rel(f)));

/** The opening tags `<tag …>` of a source, up to the first `>` outside braces and strings. */
function openings(
  source: string,
  tag: string,
): { text: string; line: number }[] {
  const out: { text: string; line: number }[] = [];
  const re = new RegExp(`<${tag}(?=[\\s>/])`, "g");
  for (const m of source.matchAll(re)) {
    const lineStart = source.lastIndexOf("\n", m.index as number) + 1;
    if (/^\s*(\/\/|\*|\/\*)/.test(source.slice(lineStart, m.index))) continue;
    let depth = 0;
    let quote = "";
    let i = (m.index as number) + m[0].length;
    for (; i < source.length; i++) {
      const c = source[i] as string;
      if (quote) {
        if (c === quote) quote = "";
      } else if (c === '"' || (c === "'" && depth === 0)) quote = c;
      else if (c === "{") depth++;
      else if (c === "}") depth--;
      else if (c === ">" && depth === 0 && source[i - 1] !== "=") break;
    }
    const start = m.index as number;
    out.push({
      text: source.slice(start, i + 1),
      line: source.slice(0, start).split("\n").length,
    });
  }
  return out;
}

describe("F-709 base layer", () => {
  it("F-709 step 1 QA-10: every button in apps/web/src has a class, so none falls back to the browser's style", () => {
    const problems: string[] = [];
    for (const file of TSX)
      for (const o of openings(readFileSync(file, "utf8"), "button")) {
        const cls = /className=(?:"([^"]*)"|\{([^}]*)\})/.exec(o.text);
        if (!cls) problems.push(`${rel(file)}:${o.line}: no className`);
        else if (
          cls[1] !== undefined &&
          /^(primary|danger)$/.test(cls[1].trim())
        )
          problems.push(
            `${rel(file)}:${o.line}: class "${cls[1]}" is not a btn class`,
          );
      }
    expect(problems).toEqual([]);
  });

  it("F-709 step 1 QA-10: every dialog carries the shared dialog class", () => {
    const problems: string[] = [];
    for (const file of TSX)
      for (const o of openings(readFileSync(file, "utf8"), "dialog")) {
        const cls = /className=(?:"([^"]*)"|\{([^}]*)\})/.exec(o.text);
        const value = cls?.[1] ?? cls?.[2] ?? "";
        if (!/(^|[\s"'`])dialog([\s"'`]|$)/.test(value))
          problems.push(`${rel(file)}:${o.line}`);
      }
    expect(problems).toEqual([]);
  });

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
