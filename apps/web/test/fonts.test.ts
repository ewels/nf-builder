/// <reference types="node" />
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const src = join(dirname(fileURLToPath(import.meta.url)), "../src");
const fonts = join(src, "fonts");
const source = readFileSync(join(fonts, "SOURCE.md"), "utf8");
const tokens = readFileSync(join(src, "tokens.css"), "utf8");

const FONTS = [
  { file: "InterVariable.woff2", licence: "OFL-Inter.txt", family: "Inter" },
  {
    file: "JetBrainsMono-Variable.woff2",
    licence: "OFL-JetBrainsMono.txt",
    family: "JetBrains Mono",
  },
];

describe("F-706 self-hosted fonts (ADR 0098)", () => {
  for (const { file, licence } of FONTS) {
    it(`F-706 QA-30: ${file} matches the SHA-256 in SOURCE.md and has its OFL licence beside it`, () => {
      const sha = createHash("sha256")
        .update(readFileSync(join(fonts, file)))
        .digest("hex");
      const row = source.split("\n").find((l) => l.includes(`\`${file}\``));
      expect(row).toBeDefined();
      expect(row).toContain(sha);
      expect(existsSync(join(fonts, licence))).toBe(true);
      expect(readFileSync(join(fonts, licence), "utf8")).toContain(
        "SIL Open Font License",
      );
    });
  }

  it("F-706 QA-30: tokens.css declares both faces with font-display swap from ./fonts/, and keeps system fallbacks", () => {
    for (const { file, family } of FONTS) {
      const face = tokens
        .split("@font-face")
        .find((b) => b.includes(`font-family: "${family}"`));
      expect(face).toBeDefined();
      expect(face).toContain(`url("./fonts/${file}")`);
      expect(face).toContain("font-display: swap");
    }
    expect(tokens).toMatch(/--font-ui:[^;]*system-ui/);
    expect(tokens).toMatch(/--font-mono:[^;]*ui-monospace/);
  });
});
