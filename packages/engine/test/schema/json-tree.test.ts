import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  type JsonNode,
  type JsonObject,
  jsonValueOf,
  nodeAt,
  parseJsonTree,
} from "../../src/schema/json-tree";

function parse(text: string): JsonNode {
  const r = parseJsonTree(text);
  if (!r.ok) throw new Error(r.message);
  return r.root;
}

/** Every member's key, value and span ranges slice back to the right source text. */
function checkRanges(text: string, node: JsonNode): void {
  if (node.kind === "scalar") return;
  if (node.kind === "array") {
    for (const item of node.items) checkRanges(text, item);
    return;
  }
  for (const m of node.members) {
    expect(JSON.parse(text.slice(m.keyRange.start, m.keyRange.end))).toBe(
      m.key,
    );
    expect(m.valueRange).toEqual(m.value.range);
    expect(text.slice(m.span.start, m.span.end)).toMatch(/,?$/);
    expect(m.span.start).toBe(m.keyRange.start);
    checkRanges(text, m.value);
  }
}

describe("F-602 json-tree", () => {
  it("FI-10 a __proto__ key is data, as in JSON.parse", () => {
    const text = '{"__proto__": "x", "a": 1}';
    expect(jsonValueOf(parse(text))).toEqual(JSON.parse(text));
    expect(Object.keys(jsonValueOf(parse(text)) as object)).toEqual([
      "__proto__",
      "a",
    ]);
  });

  it("FI-10 member ranges round-trip, and values equal JSON.parse (fixed cases)", () => {
    const text =
      '{\n  "a": 1,\n  "b": [true, null, "x\\ny"],\n  "c": { "d": -1.5e2 },\n  "e": {}\n}\n';
    const root = parse(text) as JsonObject;
    expect(jsonValueOf(root)).toEqual(JSON.parse(text));
    checkRanges(text, root);
    const b = root.members[1];
    expect(text.slice(b?.span.start, b?.span.end)).toBe(
      '"b": [true, null, "x\\ny"],',
    );
    expect(root.memberIndent).toBe("  ");
    expect(root.lineIndent).toBe("");
  });

  it("FI-10 member ranges round-trip, and values equal JSON.parse (arbitrary values)", () => {
    fc.assert(
      fc.property(fc.jsonValue(), fc.constantFrom(0, 2, 4), (value, space) => {
        const text = JSON.stringify(value, null, space || undefined);
        const root = parse(text);
        expect(jsonValueOf(root)).toEqual(JSON.parse(text));
        checkRanges(text, root);
      }),
    );
  });

  it("invalid JSON gives message and offset", () => {
    expect(parseJsonTree('{"a": 1,}')).toMatchObject({ ok: false, offset: 8 });
    expect(parseJsonTree('{"a": ')).toMatchObject({
      ok: false,
      message: "Unexpected end of JSON",
    });
    expect(parseJsonTree("{} x")).toMatchObject({ ok: false, offset: 3 });
    expect(parseJsonTree("")).toMatchObject({ ok: false });
    expect(parseJsonTree(`"a\nb"`)).toMatchObject({ ok: false });
    expect(parseJsonTree(`"a\\qb"`)).toMatchObject({ ok: false });
    expect(parseJsonTree(`"abc`)).toMatchObject({ ok: false, offset: 0 });
    expect(parseJsonTree("// c\n{}")).toMatchObject({ ok: false });
  });

  it("nodeAt follows an Ajv instancePath", () => {
    const root = parse('{"a/b": [10, {"c~d": true}]}');
    expect(nodeAt(root, "")).toBe(root);
    expect(nodeAt(root, "/a~1b/0")).toMatchObject({
      kind: "scalar",
      value: 10,
    });
    expect(nodeAt(root, "/a~1b/1/c~0d")).toMatchObject({ value: true });
    expect(nodeAt(root, "/a~1b/2")).toBeNull();
    expect(nodeAt(root, "/zz")).toBeNull();
  });
});
