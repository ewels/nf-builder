import { projectPathProblem } from "@nf-builder/lang-core";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { readBackup } from "../../src/backup/read-backup";
import { zipBackup } from "../../src/backup/zip-backup";
import { readZip } from "../../src/zip/read-zip";

const segment = fc
  .string({
    unit: fc.constantFrom(..."abcxyz09_-é日本 ".split("")),
    minLength: 1,
    maxLength: 6,
  })
  .filter((s) => s !== "." && s !== ".." && s !== "__MACOSX");
const path = fc
  .array(segment, { minLength: 1, maxLength: 3 })
  .map((s) => s.join("/"))
  .filter((p) => projectPathProblem(p) === null);
const project = fc.record({
  name: fc.string({ maxLength: 12 }),
  files: fc.uniqueArray(fc.tuple(path, fc.string({ maxLength: 30 })), {
    selector: ([p]) => p,
    maxLength: 5,
  }),
});

describe("backup round trip", () => {
  it("F-406 property: any list of project names and safe paths round-trips through zipBackup and readBackup", () => {
    fc.assert(
      fc.property(fc.array(project, { minLength: 1, maxLength: 4 }), (list) => {
        const inputs = list.map((p, i) => ({
          meta: {
            id: `i${i}`,
            name: p.name,
            languageVersion: "26.10",
            createdAt: i,
            updatedAt: i,
            openedAt: i,
          },
          // a path that is a file and a folder prefix at once can't be zipped, so drop prefix collisions
          files: p.files
            .filter(([a]) => !p.files.some(([b]) => b.startsWith(`${a}/`)))
            .map(([a, text]) => ({ path: a, text })),
        }));
        const { bytes } = zipBackup(inputs, {
          now: new Date("2026-11-28T10:00:00Z"),
        });
        const zip = readZip(bytes);
        if (!zip.ok) throw new Error(zip.message);
        const back = readBackup(zip);
        if (back === null || "ok" in back) throw new Error("not a backup");
        expect(back.unlisted).toEqual([]);
        expect(back.projects.map((p) => p.entry.name)).toEqual(
          inputs.map((p) => p.meta.name),
        );
        back.projects.forEach((p, i) => {
          const want = new Map(inputs[i]?.files.map((f) => [f.path, f.text]));
          expect(p.files.length).toBe(want.size);
          for (const f of p.files) expect(f.text).toBe(want.get(f.path));
        });
      }),
    );
  });
});
