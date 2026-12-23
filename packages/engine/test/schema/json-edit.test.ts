import type { TextEdit } from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import {
  insertMember,
  printJson,
  removeMember,
  withEndings,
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

  it("FI-10 printJson expands objects and keeps short scalar arrays inline", () => {
    expect(
      printJson({ type: "string", enum: ["a", "b"], n: {} }, "  ", "    "),
    ).toBe(
      '{\n      "type": "string",\n      "enum": ["a", "b"],\n      "n": {}\n    }',
    );
    const long = Array.from({ length: 30 }, (_, i) => `value-${i}`);
    expect(printJson(long, "  ", "").split("\n").length).toBe(32);
    expect(printJson([{ a: 1 }], "  ", "")).toBe('[\n  {\n    "a": 1\n  }\n]');
    expect(printJson("x", "  ", "      ")).toBe('"x"');
  });

  it("FI-10 printJson indents with the file's own step, so a tab file stays tabs", () => {
    expect(printJson({ a: { b: 1 } }, "\t", "\t")).toBe(
      '{\n\t\t"a": {\n\t\t\t"b": 1\n\t\t}\n\t}',
    );
  });

  it("FI-10 withEndings follows the file's first line break", () => {
    expect(withEndings('{\r\n  "a": 1\r\n}', "x\ny")).toBe("x\r\ny");
    expect(withEndings('{\n  "a": 1\n}', "x\ny")).toBe("x\ny");
    expect(withEndings("{}", "x\ny")).toBe("x\ny");
  });
});

describe("F-721 json-edit", () => {
  it("F-721: removeMember undoes insertMember", () => {
    const texts = [DOC, DOC.replace(/\n/g, "\r\n"), '{ "a": 1, "b": 2 }', "{}"];
    for (const text of texts) {
      const o = obj(text);
      for (let at = 0; at <= o.members.length; at++) {
        const after = apply(text, insertMember(o, at, "n", "0"));
        const next = obj(after);
        const index = next.members.findIndex((m) => m.key === "n");
        expect(apply(after, removeMember(next, index))).toBe(text);
      }
    }
  });
});
