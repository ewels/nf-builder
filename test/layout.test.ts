import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));

/** Packages and their Role, copied verbatim from the table in docs/adr/0003-stack-and-repo-layout.md. */
const PACKAGES: Record<string, string> = {
  "packages/lang-core":
    "Model types, edit commands, the language pack interface",
  "packages/lang-2610": "Nextflow 26.10 pack (ADR 0006)",
  "packages/engine":
    "Parse, model, projection, edits, printing. No DOM; runs in a worker",
  "packages/sources": "GitHub, zip and registry clients",
  "apps/web": "The app",
  // Added by ADR 0129.
  "apps/docs": "The documentation site",
};

const isDir = (path: string): boolean =>
  existsSync(path) && statSync(path).isDirectory();
const readmeLines = (dir: string): string[] =>
  readFileSync(join(repoRoot, dir, "README.md"), "utf8")
    .trimEnd()
    .split("\n");

describe("F-001 step 3: package layout", () => {
  it.each(Object.entries(PACKAGES))(
    "F-001: %s has src/, test/ and a README of at most 10 lines stating its ADR 0003 role",
    (dir, role) => {
      expect(isDir(join(repoRoot, dir, "src")), `${dir}/src`).toBe(true);
      expect(isDir(join(repoRoot, dir, "test")), `${dir}/test`).toBe(true);
      const lines = readmeLines(dir);
      expect(lines.length).toBeLessThanOrEqual(10);
      expect(lines.join(" ")).toContain(role);
    },
  );

  it("ADR-0003: every directory under packages/ and apps/ is a package from the ADR 0003 table", () => {
    const found = ["packages", "apps"].flatMap((parent) =>
      readdirSync(join(repoRoot, parent), { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => `${parent}/${entry.name}`),
    );
    expect(found.sort()).toEqual(Object.keys(PACKAGES).sort());
  });
});

describe("ADR 0003: build-time tools", () => {
  it("ADR-0003 ADR-0019: every directory under tools/ is a build-time tool from the ADR 0003 table with src/, test/ and a README of at most 10 lines", () => {
    const tools = readdirSync(join(repoRoot, "tools"), {
      withFileTypes: true,
    })
      .filter((entry) => entry.isDirectory())
      .map((entry) => `tools/${entry.name}`);
    const allowed = [
      "tools/corpus",
      "tools/oracle",
      "tools/registry-snapshot",
      "tools/spec-extract",
    ];
    for (const dir of tools) {
      expect(allowed, dir).toContain(dir);
      expect(isDir(join(repoRoot, dir, "src")), `${dir}/src`).toBe(true);
      expect(isDir(join(repoRoot, dir, "test")), `${dir}/test`).toBe(true);
      const lines = readmeLines(dir);
      expect(lines.length).toBeLessThanOrEqual(10);
      expect(lines.join(" ")).toContain("Build-time tool");
    }
  });
});

describe("F-001 and ADR 0003: root scripts and compiler settings", () => {
  it("F-001: pnpm check runs typecheck, lint, unit tests and architecture rules, then the ADR and features checks (F-003)", () => {
    const { scripts } = JSON.parse(
      readFileSync(join(repoRoot, "package.json"), "utf8"),
    );
    const order = [
      "typecheck",
      "lint",
      "test",
      "arch",
      "check:adr",
      "check:features",
    ].map((name) => (scripts.check as string).indexOf(`run ${name}`));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("ADR-0003: TypeScript is strict with noUncheckedIndexedAccess", () => {
    const { compilerOptions } = JSON.parse(
      readFileSync(join(repoRoot, "tsconfig.base.json"), "utf8"),
    );
    expect(compilerOptions.strict).toBe(true);
    expect(compilerOptions.noUncheckedIndexedAccess).toBe(true);
  });
});
