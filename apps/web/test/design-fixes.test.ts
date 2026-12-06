// F-710: static guards for the fixes the design audit found (ADR 0102).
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
const TSX = walk(SRC, ".tsx");
const CSS = walk(SRC, ".css");

const count = (source: string, text: string): number =>
  source.split(text).length - 1;

/** The class names beside `dialog` on every `<dialog` of a source. */
function dialogClasses(source: string): string[] {
  const out: string[] = [];
  for (const m of source.matchAll(/<dialog\b[^>]*?className="([^"]*)"/gs))
    out.push(...(m[1] as string).split(/\s+/).filter((c) => c !== "dialog"));
  return out;
}

/** The CSS rules of a source as selector and body, comments dropped. */
function rules(css: string): { selector: string; body: string }[] {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, "");
  return [...plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selector: (m[1] as string).trim(),
    body: m[2] as string,
  }));
}

/** The bodies of every rule that lists the selector, joined. */
function ruleBody(
  css: { selector: string; body: string }[],
  selector: string,
): string {
  return css
    .filter((r) =>
      r.selector
        .split(",")
        .map((x) => x.trim())
        .includes(selector),
    )
    .map((r) => r.body)
    .join("\n");
}

describe("F-710 dialog frame", () => {
  it("F-710 step 2 QA-10 ADR-0102: every dialog has a dialog-body and a dialog-buttons footer", () => {
    const problems: string[] = [];
    for (const file of TSX) {
      const source = readFileSync(file, "utf8");
      const dialogs = (source.match(/<dialog\s/g) ?? []).length;
      if (dialogs === 0) continue;
      if (count(source, "dialog-body") < dialogs)
        problems.push(`${rel(file)}: fewer dialog-body than <dialog`);
      // the footer is the shared DialogFooter (F-712), which renders `dialog-buttons`
      if (
        count(source, "dialog-buttons") + count(source, "<DialogFooter") <
        dialogs
      )
        problems.push(`${rel(file)}: fewer dialog-buttons than <dialog`);
    }
    expect(problems).toEqual([]);
  });

  it("F-710 step 2 ADR-0102: no dialog's own class makes the whole dialog scroll", () => {
    const own = new Set<string>();
    for (const file of TSX)
      for (const c of dialogClasses(readFileSync(file, "utf8"))) own.add(c);
    expect(own.size).toBeGreaterThan(0);
    const problems: string[] = [];
    for (const file of CSS)
      for (const r of rules(readFileSync(file, "utf8")))
        for (const sel of r.selector.split(",")) {
          const m = /^\.([\w-]+)$/.exec(sel.trim());
          if (
            m &&
            own.has(m[1] as string) &&
            /overflow(-y)?:\s*(auto|scroll)/.test(r.body)
          )
            problems.push(`${rel(file)}: ${sel.trim()}`);
        }
    expect(problems).toEqual([]);
  });

  it("F-710 step 2 ADR-0102: dialog.css pins head and footer", () => {
    const css = rules(readFileSync(join(SRC, "ui/dialog.css"), "utf8"));
    const rule = (selector: string) => ruleBody(css, selector);
    expect(rule(".dialog")).toMatch(/overflow:\s*hidden/);
    expect(rule(".dialog[open]")).toMatch(/display:\s*flex/);
    expect(rule(".dialog[open]")).toMatch(/flex-direction:\s*column/);
    expect(rule(".dialog-head")).toMatch(/flex:\s*none/);
    expect(rule(".dialog-body")).toMatch(/overflow-y:\s*auto/);
    expect(rule(".dialog-body")).toMatch(/min-height:\s*0/);
    expect(rule(".dialog-buttons")).toMatch(/flex:\s*none/);
  });

  it("F-710 step 1 UX-41: popup sections can shrink below their content", () => {
    const css = rules(readFileSync(join(SRC, "popup/popup.css"), "utf8"));
    const rule = (selector: string) => ruleBody(css, selector);
    expect(rule(".popup-section")).toMatch(/min-width:\s*0/);
    expect(rule(".directive-picker .option-label")).toMatch(
      /overflow:\s*hidden/,
    );
    expect(rule(".directive-name")).toMatch(/flex:\s*none/);
    expect(rule(".directive-summary")).toMatch(/min-width:\s*0/);
  });
});

describe("F-712 dialog frame", () => {
  const dialogSources = TSX.filter((f) =>
    /<dialog\s/.test(readFileSync(f, "utf8")),
  );

  it("F-712 step 1 ADR-0103: every <dialog> source has a DialogHead (the edit popup its own head with Close) and a footer", () => {
    const problems: string[] = [];
    for (const file of dialogSources) {
      const source = readFileSync(file, "utf8");
      const dialogs = (source.match(/<dialog\s/g) ?? []).length;
      const own = file.endsWith("popup/edit-popup.tsx");
      const heads = own
        ? count(source, "<DialogClose")
        : count(source, "<DialogHead");
      if (heads < dialogs)
        problems.push(`${rel(file)}: fewer heads than <dialog`);
      const footers =
        count(source, "<DialogFooter") +
        (own ? count(source, "dialog-buttons") : 0);
      if (footers < dialogs)
        problems.push(`${rel(file)}: fewer footers than <dialog`);
    }
    expect(dialogSources.length).toBeGreaterThan(0);
    expect(problems).toEqual([]);
  });

  it("F-712 step 1 QA-10 WCAG-2.4.3: no dialog source uses React autoFocus", () => {
    const problems: string[] = [];
    for (const file of dialogSources)
      if (/\bautoFocus\b/.test(readFileSync(file, "utf8")))
        problems.push(rel(file));
    expect(problems).toEqual([]);
  });
});
