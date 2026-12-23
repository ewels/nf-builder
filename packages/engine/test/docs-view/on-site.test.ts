import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { DocsRow } from "../../src/docs-view/types";
import { docsView } from "../../src/docs-view/view";
import { stateFor } from "../edit/helpers";
import { readTree } from "../model/read-tree";
import { declaration, viewOf } from "./helpers";

interface Recorded {
  readonly processes: readonly {
    readonly name: string;
    readonly inputs: readonly { name: string; description: string }[];
    readonly outputs: readonly { emit: string; description: string }[];
  }[];
}

const recorded = JSON.parse(
  readFileSync(new URL("./nf-docs-0.4.0.json", import.meta.url), "utf8"),
) as Recorded;

/** A tuple input is one row in nf-docs, named `val(meta), path(bam)`; here each component is a row. */
const rowNames = (name: string): string[] => {
  const parts = [...name.matchAll(/(?:val|path|file|env)\((\w+)\)/g)];
  return parts.length > 0 ? parts.map((m) => m[1] as string) : [name];
};

describe("F-726 docsView: what the site shows", () => {
  it("F-726 UX-82: process rows match nf-docs 0.4.0", async () => {
    const files = readTree(new URL("./project", import.meta.url).pathname);
    const view = docsView(
      await stateFor(
        Object.fromEntries(files.map((f) => [f.path, f.text as string])),
      ),
    );
    expect(view.processes.map((p) => p.name).sort()).toEqual(
      recorded.processes.map((p) => p.name).sort(),
    );
    for (const site of recorded.processes) {
      const mine = declaration(view.processes, site.name);
      // a row no tag can name has no field, so only the others are marked
      const named = (rows: readonly DocsRow[]) =>
        new Set(rows.flatMap((r) => (r.field ? [r.name] : [])));
      const shown = (rows: readonly DocsRow[]) =>
        rows.flatMap((r) => (r.field?.onSite ? [r.name] : []));
      // (a record type's own fields show up in nf-docs' table as inputs the process doesn't have)
      const inputs = named(mine.inputs);
      expect(shown(mine.inputs), `${site.name} inputs`).toEqual(
        site.inputs
          .flatMap((i) => rowNames(i.name))
          .filter((n) => inputs.has(n)),
      );
      // nf-docs reads the unnamed typed output `file('a.txt')` as one called Path
      const outputs = named(mine.outputs);
      expect(shown(mine.outputs), `${site.name} outputs`).toEqual(
        site.outputs
          .map((o) => (o.emit === "Path" ? "" : o.emit))
          .filter((n) => outputs.has(n)),
      );
      // the rows no tag can name are in the table too
      expect(mine.inputs.length).toBeGreaterThan(0);
      for (const input of site.inputs) {
        if (input.description === "" || input.name.includes("(")) continue;
        const row = mine.inputs.find((r) => r.name === input.name);
        if (row) expect(row.field?.text).toBe(input.description);
      }
    }
  });

  it("F-726 UX-82: takes, emits, group descriptions and function tags are marked not on the site", async () => {
    const view = await viewOf({
      "main.nf": `nextflow.enable.types = true

/**
 * Doubles.
 *
 * @param a The a
 * @return The double
 */
def dbl(a: Integer) -> Integer {
    return a * 2
}

/**
 * Sub.
 *
 * @param reads The reads
 * @return out The results
 */
workflow SUB {
    take:
    reads: Channel<Path>

    main:
    x = reads

    emit:
    out: Channel<Path> = x
}
`,
      "nextflow_schema.json": JSON.stringify({
        $defs: {
          g: {
            title: "G",
            description: "About g",
            properties: { p: { type: "string" } },
          },
        },
      }),
    });
    const sub = declaration(view.workflows, "SUB");
    expect(sub.description.onSite).toBe(true);
    expect([...sub.inputs, ...sub.outputs].map((r) => r.field?.onSite)).toEqual(
      [false, false],
    );
    const dbl = declaration(view.functions, "dbl");
    expect(dbl.description.onSite).toBe(true);
    expect([...dbl.inputs, ...dbl.outputs].map((r) => r.field?.onSite)).toEqual(
      [false, false],
    );
    const group = view.groups[0];
    expect(group?.title?.onSite).toBe(true);
    expect(group?.description?.onSite).toBe(false);
    expect(group?.params[0]?.description.onSite).toBe(true);
    expect(group?.params[0]?.helpText.onSite).toBe(true);
  });
});
