import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CHAINS, generate300, LINKS } from "../e2e/bench/canvas-300.ts";
import { REPO_ROOT } from "../scripts/check-common.ts";

describe("canvas-300 generator", () => {
  it("F-702 QA-05: generate300 emits CHAINS x LINKS calls and the oracle case holds it byte for byte", () => {
    const files = generate300();
    expect(CHAINS * LINKS).toBeGreaterThanOrEqual(300);
    expect(files[0]?.text.match(/^ {4}c\d+_\d+ = /gm)).toHaveLength(
      CHAINS * LINKS,
    );
    const dir = join(REPO_ROOT, "tools/oracle/cases/f702-canvas-300");
    for (const file of files)
      expect(readFileSync(join(dir, file.path), "utf8")).toBe(file.text);
  });
});
