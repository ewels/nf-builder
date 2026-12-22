// One glob matcher for ignore lists (IO-12) and the file search (UX-16, ADR-0130). It never backtracks.

// `?` is one character but a slash; `*` any run but a slash; `**` any run; a `**` followed by a slash is zero or more folders.
type Token =
  | { readonly kind: "char"; readonly ch: string }
  | { readonly kind: "one" | "star" | "globstar" | "folders" }
  | {
      readonly kind: "class";
      readonly negated: boolean;
      /** Inclusive ranges; a single member is a range of one. */
      readonly ranges: readonly (readonly [string, string])[];
    }
  | {
      readonly kind: "alt";
      readonly options: readonly (readonly Token[])[];
    };

export type GlobTokens = readonly Token[];

/** Zero or more folders: put it in front to match from any folder down. */
export const ANY_FOLDER: Token = { kind: "folders" };

/** The class opening at `start`, with the offset of its `]`; null when it is never closed. */
function classAt(
  pattern: string,
  start: number,
): { readonly token: Token; readonly end: number } | null {
  let i = start + 1;
  const negated = pattern.charAt(i) === "!" || pattern.charAt(i) === "^";
  if (negated) i += 1;
  const ranges: [string, string][] = [];
  const member = (): string => {
    if (pattern.charAt(i) === "\\" && i + 1 < pattern.length) i += 1;
    const ch = pattern.charAt(i);
    i += 1;
    return ch;
  };
  // a `]` straight after the opening is a member, not the end
  while (i < pattern.length && (pattern.charAt(i) !== "]" || !ranges.length)) {
    const low = member();
    let high = low;
    if (
      pattern.charAt(i) === "-" &&
      i + 1 < pattern.length &&
      pattern.charAt(i + 1) !== "]"
    ) {
      i += 1;
      high = member();
    }
    ranges.push([low, high]);
  }
  if (pattern.charAt(i) !== "]") return null;
  return { token: { kind: "class", negated, ranges }, end: i };
}

/**
 * The tokens of a pattern. `extended` adds classes (`[a-z]`, `[!x]`), `\` escapes and `{a,b}` alternatives; without it
 * those characters are literal. Unclosed brackets and braces, and braces without a comma, are literal.
 */
export function globTokens(
  pattern: string,
  options: { readonly extended?: boolean } = {},
): GlobTokens {
  const extended = options.extended === true;
  const top: Token[] = [];
  // the braces still open, innermost last, each with its options so far
  const open: Token[][][] = [];
  const current = (): Token[] => open.at(-1)?.at(-1) ?? top;
  const literal = (ch: string) => current().push({ kind: "char", ch });
  /** A brace that turned out not to be alternatives goes back to the characters it was written as. */
  const unbrace = (alternatives: Token[][], closed: boolean) => {
    literal("{");
    alternatives.forEach((option, i) => {
      if (i > 0) literal(",");
      const into = current();
      for (const token of option) into.push(token);
    });
    if (closed) literal("}");
  };
  for (let i = 0; i < pattern.length; i += 1) {
    const ch = pattern.charAt(i);
    if (ch === "*") {
      let end = i;
      while (pattern.charAt(end + 1) === "*") end += 1;
      const run = end - i + 1;
      if (run === 1) current().push({ kind: "star" });
      else if (pattern.charAt(end + 1) === "/") {
        current().push({ kind: "folders" });
        end += 1;
      } else current().push({ kind: "globstar" });
      i = end;
    } else if (ch === "?") current().push({ kind: "one" });
    else if (!extended) literal(ch);
    else if (ch === "\\" && i + 1 < pattern.length) {
      i += 1;
      literal(pattern.charAt(i));
    } else if (ch === "[") {
      const found = classAt(pattern, i);
      if (found === null) literal(ch);
      else {
        current().push(found.token);
        i = found.end;
      }
    } else if (ch === "{") open.push([[]]);
    else if (ch === "," && open.length > 0) open.at(-1)?.push([]);
    else if (ch === "}" && open.length > 0) {
      const alternatives = open.pop() as Token[][];
      if (alternatives.length === 1) unbrace(alternatives, true);
      else current().push({ kind: "alt", options: alternatives });
    } else literal(ch);
  }
  while (open.length > 0) unbrace(open.pop() as Token[][], false);
  return top;
}

const inClass = (
  token: Extract<Token, { kind: "class" }>,
  ch: string,
): boolean =>
  ch !== "/" &&
  token.ranges.some(([low, high]) => ch >= low && ch <= high) !== token.negated;

/** The path offsets reachable after `tokens`, starting from the offsets in `from`. */
function advance(
  tokens: GlobTokens,
  from: Uint8Array,
  path: string,
): Uint8Array {
  const n = path.length;
  let reach = from;
  for (const token of tokens) {
    const next = new Uint8Array(n + 1);
    if (token.kind === "alt") {
      for (const option of token.options) {
        const end = advance(option, reach, path);
        for (let q = 0; q <= n; q += 1) if (end[q] === 1) next[q] = 1;
      }
      reach = next;
      continue;
    }
    let open = false;
    for (let q = 0; q <= n; q += 1) {
      switch (token.kind) {
        case "char":
          if (q > 0 && reach[q - 1] === 1 && path.charAt(q - 1) === token.ch)
            next[q] = 1;
          break;
        case "one":
          if (q > 0 && reach[q - 1] === 1 && path.charAt(q - 1) !== "/")
            next[q] = 1;
          break;
        case "class":
          if (q > 0 && reach[q - 1] === 1 && inClass(token, path.charAt(q - 1)))
            next[q] = 1;
          break;
        case "star":
          if (reach[q] === 1) open = true;
          if (open) next[q] = 1;
          if (path.charAt(q) === "/") open = false;
          break;
        case "globstar":
          if (reach[q] === 1) open = true;
          if (open) next[q] = 1;
          break;
        case "folders":
          if (open && path.charAt(q - 1) === "/") next[q] = 1;
          if (reach[q] === 1) {
            open = true;
            next[q] = 1;
          }
          break;
      }
    }
    reach = next;
  }
  return reach;
}

/**
 * Whether the tokens match the whole path. Instead of backtracking, it keeps the set of path offsets reachable after each
 * token (for alternatives, the union over the options), so the work is tokens times path length however many wildcards
 * or braces the pattern has.
 */
export function globMatches(tokens: GlobTokens, path: string): boolean {
  const start = new Uint8Array(path.length + 1);
  start[0] = 1;
  return advance(tokens, start, path)[path.length] === 1;
}
