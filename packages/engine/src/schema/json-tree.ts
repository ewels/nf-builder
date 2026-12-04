// A strict JSON parser that keeps source ranges (F-602, FI-10): the schema builder splices the user's file at member
// level, so it needs the offsets of every key, value and member. Values equal what JSON.parse gives. Lines end at "\n".

/** UTF-16 offsets; `end` is exclusive. */
export interface JsonRange {
  readonly start: number;
  readonly end: number;
}

export interface JsonScalar {
  readonly kind: "scalar";
  readonly value: string | number | boolean | null;
  readonly range: JsonRange;
}

export interface JsonMember {
  readonly key: string;
  readonly keyRange: JsonRange;
  readonly valueRange: JsonRange;
  readonly value: JsonNode;
  /** From the key to the end of the value, plus the comma that follows it when there is one. */
  readonly span: JsonRange;
}

export interface JsonObject {
  readonly kind: "object";
  readonly members: readonly JsonMember[];
  readonly range: JsonRange;
  /** The whole text, so edits can copy a member's bytes. */
  readonly source: string;
  /** One level of indentation, detected from the file (two spaces by default). */
  readonly unit: string;
  /** Leading whitespace of the line holding the opening brace. */
  readonly lineIndent: string;
  /** Leading whitespace of the first member's line; null when the members share the brace's line (or there are none). */
  readonly memberIndent: string | null;
}

export interface JsonArray {
  readonly kind: "array";
  readonly items: readonly JsonNode[];
  readonly range: JsonRange;
}

export type JsonNode = JsonObject | JsonArray | JsonScalar;

export type JsonParse =
  | { readonly ok: true; readonly root: JsonNode }
  | { readonly ok: false; readonly message: string; readonly offset: number };

class JsonSyntaxError extends Error {
  constructor(
    message: string,
    readonly offset: number,
  ) {
    super(message);
  }
}

/** The leading whitespace of the first indented line, two spaces when no line is indented. */
export function indentOf(text: string): string {
  const match = /\n([ \t]+)\S/.exec(text);
  return match?.[1] === undefined ? "  " : unitOf(match[1]);
}

function unitOf(first: string): string {
  return first.startsWith("\t") ? "\t" : first;
}

const NUMBER = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
const ESCAPE = /\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4})/y;

export function parseJsonTree(text: string): JsonParse {
  const unit = indentOf(text);
  let pos = 0;

  const fail = (message: string, offset = pos): never => {
    throw new JsonSyntaxError(message, offset);
  };
  const skip = (): void => {
    while (
      pos < text.length &&
      (text[pos] === " " ||
        text[pos] === "\n" ||
        text[pos] === "\t" ||
        text[pos] === "\r")
    )
      pos++;
  };
  const lineIndentAt = (offset: number): string => {
    const lineStart = text.lastIndexOf("\n", offset - 1) + 1;
    return /^[ \t]*/.exec(text.slice(lineStart, offset))?.[0] ?? "";
  };
  const string = (): { value: string; range: JsonRange } => {
    const start = pos;
    pos++;
    for (;;) {
      const ch = text[pos];
      if (ch === undefined) return fail("Unterminated string", start);
      if (ch === '"') break;
      if (ch.charCodeAt(0) < 0x20) return fail("Control character in string");
      if (ch === "\\") {
        ESCAPE.lastIndex = pos;
        const m = ESCAPE.exec(text);
        if (m === null) return fail("Bad escape sequence");
        pos += m[0].length;
      } else pos++;
    }
    pos++;
    const range = { start, end: pos };
    return {
      value: JSON.parse(text.slice(start, pos)) as string,
      range,
    };
  };
  const value = (): JsonNode => {
    skip();
    const ch = text[pos];
    if (ch === "{") return object();
    if (ch === "[") return array();
    if (ch === '"') {
      const s = string();
      return { kind: "scalar", value: s.value, range: s.range };
    }
    for (const [word, v] of [
      ["true", true],
      ["false", false],
      ["null", null],
    ] as const) {
      if (text.startsWith(word, pos)) {
        const range = { start: pos, end: pos + word.length };
        pos = range.end;
        return { kind: "scalar", value: v, range };
      }
    }
    NUMBER.lastIndex = pos;
    const m = NUMBER.exec(text);
    if (m === null)
      return fail(
        pos >= text.length ? "Unexpected end of JSON" : "Unexpected token",
      );
    const range = { start: pos, end: pos + m[0].length };
    pos = range.end;
    return { kind: "scalar", value: Number(m[0]), range };
  };
  const object = (): JsonObject => {
    const start = pos;
    pos++;
    const members: JsonMember[] = [];
    let memberIndent: string | null = null;
    skip();
    if (text[pos] === "}") {
      pos++;
    } else {
      for (;;) {
        skip();
        if (text[pos] !== '"') fail("Expected a property name");
        if (members.length === 0 && text.slice(start, pos).includes("\n"))
          memberIndent = lineIndentAt(pos);
        const key = string();
        skip();
        if (text[pos] !== ":") fail("Expected ':'");
        pos++;
        const node = value();
        const valueRange = rangeOf(node);
        members.push({
          key: key.value,
          keyRange: key.range,
          valueRange,
          value: node,
          span: { start: key.range.start, end: valueRange.end },
        });
        skip();
        if (text[pos] === ",") {
          pos++;
          const last = members[members.length - 1] as JsonMember;
          members[members.length - 1] = {
            ...last,
            span: { start: last.span.start, end: pos },
          };
          continue;
        }
        if (text[pos] === "}") {
          pos++;
          break;
        }
        fail("Expected ',' or '}'");
      }
    }
    return {
      kind: "object",
      members,
      range: { start, end: pos },
      source: text,
      unit,
      lineIndent: lineIndentAt(start),
      memberIndent,
    };
  };
  const array = (): JsonArray => {
    const start = pos;
    pos++;
    const items: JsonNode[] = [];
    skip();
    if (text[pos] === "]") {
      pos++;
    } else {
      for (;;) {
        items.push(value());
        skip();
        if (text[pos] === ",") {
          pos++;
          continue;
        }
        if (text[pos] === "]") {
          pos++;
          break;
        }
        fail("Expected ',' or ']'");
      }
    }
    return { kind: "array", items, range: { start, end: pos } };
  };

  try {
    const root = value();
    skip();
    if (pos < text.length) fail("Unexpected content after the JSON value");
    return { ok: true, root };
  } catch (error) {
    if (error instanceof JsonSyntaxError)
      return { ok: false, message: error.message, offset: error.offset };
    throw error;
  }
}

function rangeOf(node: JsonNode): JsonRange {
  return node.range;
}

/** The node an Ajv `instancePath` ("/a/0/b", with ~0 and ~1 escapes) points at, or null. */
export function nodeAt(root: JsonNode, pointer: string): JsonNode | null {
  if (pointer === "") return root;
  let node: JsonNode = root;
  for (const raw of pointer.slice(1).split("/")) {
    const token = raw.replace(/~1/g, "/").replace(/~0/g, "~");
    if (node.kind === "object") {
      const member: JsonMember | undefined = node.members.find(
        (m) => m.key === token,
      );
      if (member === undefined) return null;
      node = member.value;
    } else if (node.kind === "array") {
      const item: JsonNode | undefined = node.items[Number(token)];
      if (item === undefined || !/^\d+$/.test(token)) return null;
      node = item;
    } else return null;
  }
  return node;
}

/** The plain value of a node, as JSON.parse would give it. */
export function jsonValueOf(node: JsonNode): unknown {
  if (node.kind === "scalar") return node.value;
  if (node.kind === "array") return node.items.map(jsonValueOf);
  const out: Record<string, unknown> = {};
  for (const m of node.members) out[m.key] = jsonValueOf(m.value);
  return out;
}
