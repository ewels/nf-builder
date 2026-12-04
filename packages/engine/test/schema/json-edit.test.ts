import type { TextEdit } from "@nf-builder/lang-core";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  indentOf,
  insertMember,
  moveMember,
  printJson,
  removeMember,
  renameMember,
  setMember,
} from "../../src/schema/json-edit";
import { type JsonObject, parseJsonTree } from "../../src/schema/json-tree";

function obj(text: string, pointer: string[] = []): JsonObject {
  const r = parseJsonTree(text);
  if (!r.ok) throw new Error(r.message);
  let node = r.root;
  for (const key of pointer) {
    if (node.kind !== "object") throw new Error("not an object");
    const m = node.members.find((x) => x.key === key);
    if (m === undefined) throw new Error(`no ${key}`);
    node = m.value;
  }
  if (node.kind !== "object") throw new Error("not an object");
  return node;
}

function apply(text: string, edits: readonly TextEdit[]): string {
  let out = text;
  for (const e of [...edits].sort((a, b) => b.start - a.start))
    out = out.slice(0, e.start) + e.text + out.slice(e.end);
  return out;
}

const DOC = '{\n  "a": 1,\n  "b": {\n    "x": [1, 2]\n  },\n  "c": "z"\n}\n';

describe("F-602 json-edit", () => {
  it("FI-10 setMember replaces only the value, or appends", () => {
    const o = obj(DOC);
    expect(apply(DOC, setMember(o, "a", "2"))).toBe(
      DOC.replace('"a": 1', '"a": 2'),
    );
    expect(apply(DOC, setMember(o, "d", "true"))).toBe(
      DOC.replace('"z"\n', '"z",\n  "d": true\n'),
    );
  });

  it("FI-10 insertMember at the start, the middle, the end, into an empty and into an inline object", () => {
    const o = obj(DOC);
    expect(JSON.parse(apply(DOC, insertMember(o, 0, "n", "0")))).toEqual({
      n: 0,
      a: 1,
      b: { x: [1, 2] },
      c: "z",
    });
    expect(
      Object.keys(JSON.parse(apply(DOC, insertMember(o, 1, "n", "0")))),
    ).toEqual(["a", "n", "b", "c"]);
    expect(apply(DOC, insertMember(o, 9, "n", "0"))).toBe(
      DOC.replace('"z"\n', '"z",\n  "n": 0\n'),
    );
    expect(apply("{}", insertMember(obj("{}"), 0, "k", "1"))).toBe(
      '{\n  "k": 1\n}',
    );
    const nested = '{\n  "o": {}\n}';
    expect(apply(nested, insertMember(obj(nested, ["o"]), 0, "k", "1"))).toBe(
      '{\n  "o": {\n    "k": 1\n  }\n}',
    );
    expect(apply('{"a": 1}', insertMember(obj('{"a": 1}'), 1, "b", "2"))).toBe(
      '{"a": 1, "b": 2}',
    );
  });

  it("FI-10 removeMember takes the member, its comma and its line", () => {
    const o = obj(DOC);
    expect(apply(DOC, removeMember(o, "a"))).toBe(
      '{\n  "b": {\n    "x": [1, 2]\n  },\n  "c": "z"\n}\n',
    );
    expect(apply(DOC, removeMember(o, "c"))).toBe(
      '{\n  "a": 1,\n  "b": {\n    "x": [1, 2]\n  }\n}\n',
    );
    expect(
      apply('{\n  "a": 1\n}', removeMember(obj('{\n  "a": 1\n}'), "a")),
    ).toBe("{}");
    expect(removeMember(o, "missing")).toEqual([]);
  });

  it("FI-10 renameMember rewrites the key only", () => {
    expect(apply(DOC, renameMember(obj(DOC), "b", "bb"))).toBe(
      DOC.replace('"b"', '"bb"'),
    );
  });

  it("FI-10 moveMember reorders within an object and moves between objects, re-indenting", () => {
    const o = obj(DOC);
    for (const [key, index, order] of [
      ["a", 3, ["b", "c", "a"]],
      ["a", 2, ["b", "a", "c"]],
      ["c", 0, ["c", "a", "b"]],
      ["b", 3, ["a", "c", "b"]],
    ] as const) {
      const out = apply(DOC, moveMember(o, key, o, index));
      expect(Object.keys(JSON.parse(out)), `${key}->${index}`).toEqual(order);
      expect(JSON.parse(out).b).toEqual({ x: [1, 2] });
    }
    expect(moveMember(o, "a", o, 0)).toEqual([]);
    expect(moveMember(o, "a", o, 1)).toEqual([]);

    const two =
      '{\n  "g1": {\n    "p": {\n      "type": "string"\n    }\n  },\n  "g2": {\n    "q": 1\n  }\n}';
    const g1 = obj(two, ["g1"]);
    const g2 = obj(two, ["g2"]);
    expect(apply(two, moveMember(g1, "p", g2, 0))).toBe(
      '{\n  "g1": {},\n  "g2": {\n    "p": {\n      "type": "string"\n    },\n    "q": 1\n  }\n}',
    );
  });

  it("FI-10 any edit keeps the document valid JSON", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 3 }),
        fc.integer({ min: 0, max: 4 }),
        (i, j) => {
          const o = obj(DOC);
          const key = o.members[i % 3]?.key as string;
          const out = apply(DOC, moveMember(o, key, o, j));
          expect(Object.keys(JSON.parse(out)).sort()).toEqual(["a", "b", "c"]);
        },
      ),
    );
  });

  it("FI-10 printJson expands objects and keeps short scalar arrays inline", () => {
    expect(
      printJson({ type: "string", enum: ["a", "b"], n: {} }, "  ", 4),
    ).toBe(
      '{\n      "type": "string",\n      "enum": ["a", "b"],\n      "n": {}\n    }',
    );
    const long = Array.from({ length: 30 }, (_, i) => `value-${i}`);
    expect(printJson(long, "  ", 0).split("\n").length).toBe(32);
    expect(printJson([{ a: 1 }], "  ", 0)).toBe('[\n  {\n    "a": 1\n  }\n]');
    expect(printJson("x", "  ", 6)).toBe('"x"');
  });

  it("indentOf detects the file's indentation", () => {
    expect(indentOf('{\n    "a": 1\n}')).toBe("    ");
    expect(indentOf('{\n\t"a": 1\n}')).toBe("\t");
    expect(indentOf('{"a": 1}')).toBe("  ");
  });
});
