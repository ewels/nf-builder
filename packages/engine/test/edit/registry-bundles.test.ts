import { describe, expect, it } from "vitest";
import { bundleOf, olderBundleOf } from "./registry-bundles";

describe("registry bundle fixtures", () => {
  it("F-507: the 0.0.0-ce17375 fixture differs from 0.0.0-6d1763b only in main.nf's 3-line licence header and meta.yml's version line", () => {
    const older = olderBundleOf("nf-core/fastqc");
    const latest = bundleOf("nf-core/fastqc");
    expect(older.version).toBe("0.0.0-ce17375");
    expect(older.files.map((f) => f.path)).toEqual(
      latest.files.map((f) => f.path),
    );
    const text = (b: typeof older, path: string) =>
      (b.files.find((f) => f.path === path) as { text: string }).text;
    expect(text(latest, "main.nf").split("\n").slice(3).join("\n")).toBe(
      text(older, "main.nf"),
    );
    expect(text(latest, "main.nf").startsWith("// Copyright")).toBe(true);
    expect(text(latest, "meta.yml")).toBe(
      text(older, "meta.yml").replace(
        'version: "0.0.0-ce17375"',
        'version: "0.0.0-6d1763b"',
      ),
    );
    for (const f of latest.files)
      if (f.path !== "main.nf" && f.path !== "meta.yml")
        expect(older.files.find((o) => o.path === f.path)).toEqual(f);
  });
});
