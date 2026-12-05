// F-706, ADR 0098: feature stylesheets and components read design tokens only.
//
// What is checked:
//   1. no literal colour in apps/web/src/**/*.css (declaration values, comments and strings stripped) or in
//      string literals and fill/stroke/color attributes of .ts and .tsx files;
//   2. no `var(--name, fallback)`: a fallback hides an undefined name;
//   3. every custom property read is defined in tokens.css, in the same stylesheet, or allow-listed;
//   4. every light colour token has a dark value, and the prefers-color-scheme block equals the data-theme dark block.
//
// Exceptions, with reasons:
//   - src/tokens.css defines the colours; it is the only file allowed to hold them.
//   - CSS keywords that are not colours: transparent, currentColor, inherit, initial, unset, none; color-mix() of
//     custom properties; system colours inside @media (forced-colors).
//   - The metro map SVG is an exported file in the nf-metro palette and must look the same on GitHub; it is made
//     by the engine, outside apps/web/src.
//   - Vendor stylesheets (monaco, @xyflow/react) are imported from packages and are not under apps/web/src.
//   - Properties set by script or by React Flow (ALLOWED_EXTERNAL) are defined at run time, not in this app's stylesheets.
/// <reference types="node" />
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "../src");

const NAMED = (
  "aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood " +
  "cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod " +
  "darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon " +
  "darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray " +
  "dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green " +
  "greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon " +
  "lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon " +
  "lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen " +
  "magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue " +
  "mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy " +
  "oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred " +
  "papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon " +
  "sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue " +
  "tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen"
).split(" ");
const SYSTEM = (
  "canvas canvastext linktext visitedtext activetext buttonface buttontext buttonborder field fieldtext " +
  "highlight highlighttext selecteditem selecteditemtext mark marktext graytext accentcolor accentcolortext"
).split(" ");

const NAMED_RE = new RegExp(`(?<![\\w-])(?:${NAMED.join("|")})(?![\\w-])`, "i");
const SYSTEM_RE = new RegExp(
  `(?<![\\w-])(?:${SYSTEM.join("|")})(?![\\w-])`,
  "i",
);
const HEX_RE = /#[0-9a-f]{3,8}\b/i;
const FN_RE =
  /(?<![\w-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|light-dark)\(/i;
const FALLBACK_RE = /var\(\s*--[\w-]+\s*,/;
const NOT_COLOUR_PROPERTIES = new Set([
  "font",
  "font-family",
  "content",
  "grid-area",
  "grid-template-areas",
  "animation-name",
  "transition-property",
  "will-change",
  "anchor-name",
  "view-transition-name",
  "counter-reset",
  "counter-increment",
  "list-style-type",
]);

/** Allowed custom properties read but not declared in a stylesheet: set by script or by a vendor stylesheet. */
const XY_VARIABLES = [
  "attribution-background-color",
  "background-color",
  "background-pattern-color",
  "connectionline-stroke",
  "connectionline-stroke-width",
  "controls-box-shadow",
  "controls-button-background-color",
  "controls-button-background-color-hover",
  "controls-button-border-color",
  "controls-button-color",
  "controls-button-color-hover",
  "edge-label-background-color",
  "edge-label-color",
  "edge-stroke",
  "edge-stroke-selected",
  "edge-stroke-width",
  "handle-background-color",
  "handle-border-color",
  "minimap-background-color",
  "minimap-mask-background-color",
  "minimap-mask-stroke-color",
  "minimap-mask-stroke-width",
  "minimap-node-background-color",
  "minimap-node-stroke-color",
  "minimap-node-stroke-width",
  "node-background-color",
  "node-border",
  "node-border-radius",
  "node-boxshadow-hover",
  "node-boxshadow-selected",
  "node-color",
  "node-group-background-color",
  "resize-background-color",
  "selection-background-color",
  "selection-border",
].map((name) => `--xy-${name}`);
// the variables React Flow 13 reads (@xyflow/react/dist/style.css, without its -default and -props forms)
const ALLOWED_EXTERNAL = [
  /^--port-row$/,
  new RegExp(`^(?:${XY_VARIABLES.join("|")})$`),
];

interface Declaration {
  readonly prop: string;
  readonly value: string;
  readonly path: readonly string[];
}

const norm = (s: string): string => s.replace(/\s+/g, " ").trim();

/** Remove comments, keeping strings intact. */
export function stripCssComments(css: string): string {
  let out = "";
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < css.length && css[j] !== c) j += css[j] === "\\" ? 2 : 1;
      out += css.slice(i, j + 1);
      i = j;
    } else if (c === "/" && css[i + 1] === "*") {
      const end = css.indexOf("*/", i + 2);
      i = end < 0 ? css.length : end + 1;
      out += " ";
    } else out += c;
  }
  return out;
}

/** Declarations with the chain of preludes (selectors and at-rules) they sit in. */
export function declarations(css: string): Declaration[] {
  const text = stripCssComments(css);
  const out: Declaration[] = [];
  const path: string[] = [];
  let buf = "";
  const flush = (): void => {
    const colon = buf.indexOf(":");
    if (colon > 0 && buf.trim() !== "") {
      out.push({
        prop: buf.slice(0, colon).trim(),
        value: norm(buf.slice(colon + 1)),
        path: [...path],
      });
    }
    buf = "";
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i] as string;
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < text.length && text[j] !== c) j += text[j] === "\\" ? 2 : 1;
      buf += text.slice(i, j + 1);
      i = j;
    } else if (c === "(") {
      let depth = 1;
      let j = i + 1;
      while (j < text.length && depth > 0) {
        if (text[j] === "(") depth++;
        else if (text[j] === ")") depth--;
        j++;
      }
      buf += text.slice(i, j);
      i = j - 1;
    } else if (c === "{") {
      path.push(norm(buf));
      buf = "";
    } else if (c === "}") {
      flush();
      path.pop();
    } else if (c === ";") flush();
    else buf += c;
  }
  flush();
  return out;
}

const blankStrings = (v: string): string =>
  v.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, '""');

/** Why a declaration value is not token-only, or null. */
export function colourProblem(d: Declaration): string | null {
  const value = blankStrings(d.value);
  if (FALLBACK_RE.test(value)) return "var() fallback";
  if (NOT_COLOUR_PROPERTIES.has(d.prop)) return null;
  const v = value.replace(/url\([^)]*\)/gi, "url()");
  if (HEX_RE.test(v)) return "hex colour";
  if (FN_RE.test(v)) return "colour function";
  if (NAMED_RE.test(v)) return "named colour";
  const forced = d.path.some((p) => p.includes("forced-colors"));
  if (!forced && SYSTEM_RE.test(v))
    return "system colour outside forced-colors";
  return null;
}

const STRING_RE = /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/g;
// hex of 3, 4, 6 or 8 digits anywhere in a string, but not an HTML entity or a word part
const STRING_HEX_RE = /(?<![\w&])#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b/i;
const STYLE_VALUE_RE = /(?:^|[;{\s"'`])[a-z-]+\s*:\s*([^;}]*)/gi;
const STYLE_KEY_NAMED_RE = new RegExp(
  `\\b(?:color|background|backgroundColor|fill|stroke|border\\w*|outline\\w*)\\s*:\\s*["'\`](?:${NAMED.join("|")})["'\`]`,
  "i",
);

/** What is wrong with one line of TypeScript: a literal colour in a string, style value or paint attribute. */
export function codeLineProblems(line: string): string[] {
  const out: string[] = [];
  const code = line.replace(/\/\/.*$/, "");
  for (const m of code.matchAll(STRING_RE)) {
    const text = m[0];
    if (STRING_HEX_RE.test(text) || FN_RE.test(text)) out.push(text);
    else
      for (const v of text.matchAll(STYLE_VALUE_RE))
        if (NAMED_RE.test(v[1] as string)) out.push(`${text} (named colour)`);
  }
  if (STYLE_KEY_NAMED_RE.test(code)) out.push(`${code.trim()} (named colour)`);
  for (const m of code.matchAll(/\b(?:fill|stroke|color)="([^"]*)"/g))
    if (!["currentColor", "none"].includes(m[1] as string)) out.push(m[0]);
  return out;
}

function walk(dir: string, exts: readonly string[]): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p, exts));
    else if (exts.some((e) => name.endsWith(e))) out.push(p);
  }
  return out.sort();
}

const rel = (p: string): string => relative(SRC, p);
const CSS_FILES = walk(SRC, [".css"]);
const CODE_FILES = walk(SRC, [".ts", ".tsx"]);
const TOKENS = join(SRC, "tokens.css");
const read = (p: string): string => readFileSync(p, "utf8");

describe("F-706 scanner self-test", () => {
  it("F-706: flags hex, functions, names and fallbacks, and allows keywords, var() and color-mix of vars", () => {
    const check = (value: string, path: string[] = [".a"], prop = "color") =>
      colourProblem({ prop, value, path });
    expect(check("#fff")).toBe("hex colour");
    expect(check("1px solid #5b667c")).toBe("hex colour");
    expect(check("rgb(0 0 0 / 0.2)")).toBe("colour function");
    expect(check("hsl(10 10% 10%)")).toBe("colour function");
    expect(check("oklch(60% 0.1 200)")).toBe("colour function");
    expect(check("tomato")).toBe("named colour");
    expect(check("1px solid White")).toBe("named colour");
    expect(check("var(--a, #fff)")).toBe("var() fallback");
    expect(check("var(--a, currentColor)")).toBe("var() fallback");
    expect(check("CanvasText")).toBe("system colour outside forced-colors");
    expect(check("CanvasText", ["@media (forced-colors: active)", ".a"])).toBe(
      null,
    );
    for (const ok of [
      "transparent",
      "currentColor",
      "inherit",
      "initial",
      "unset",
      "none",
      "var(--text)",
      "1px solid var(--border)",
      "color-mix(in srgb, var(--accent) 20%, transparent)",
      "var(--red-ish)",
    ])
      expect(check(ok)).toBeNull();
    expect(check('"red"', [".a"], "content")).toBeNull();
    expect(check("red", [".a"], "animation-name")).toBeNull();
    expect(check('url("a#fff.woff2")', [".a"], "src")).toBeNull();
  });

  it("F-706: the TypeScript scanner flags hex of every length inside longer strings, named colours in style values and paint attributes", () => {
    const bad = (line: string) => Number(codeLineProblems(line).length > 0);
    expect(bad('const a = "#fff";')).toBe(1);
    expect(bad('const a = "border: 1px solid #5b667c";')).toBe(1);
    expect(bad("const a = `box-shadow: 0 0 #0008`;")).toBe(1);
    expect(bad('el.style.cssText = "color: red; margin: 0";')).toBe(1);
    expect(bad('const s = { color: "tomato" };')).toBe(1);
    expect(bad('<path fill="#123456" />')).toBe(1);
    expect(bad('<path stroke="red" />')).toBe(1);
    expect(bad('const a = "rgb(0 0 0)";')).toBe(1);
    expect(bad('<path fill="none" stroke="currentColor" />')).toBe(0);
    expect(bad('const a = "var(--text)"; // #fff')).toBe(0);
    expect(bad('const a = "&#x27; and &#39;";')).toBe(0);
    expect(bad('const a = "Red is a word, not: a style";')).toBe(0);
    expect(bad('const a = "#root";')).toBe(0);
  });

  it("F-706: the parser keeps selectors out of declarations, strips comments and tracks at-rules", () => {
    const css = `/* red */ .a:hover { color: red; /* #fff */ }
      @media (forced-colors: active) { .b { border: 1px solid CanvasText } }
      .c { content: "a;b"; margin: 0 }`;
    expect(declarations(css)).toEqual([
      { prop: "color", value: "red", path: [".a:hover"] },
      {
        prop: "border",
        value: "1px solid CanvasText",
        path: ["@media (forced-colors: active)", ".b"],
      },
      { prop: "content", value: '"a;b"', path: [".c"] },
      { prop: "margin", value: "0", path: [".c"] },
    ]);
  });
});

describe("F-706 design tokens in stylesheets (ADR 0098)", () => {
  it("F-706: there are stylesheets to check, including tokens.css", () => {
    expect(CSS_FILES.length).toBeGreaterThan(10);
    expect(CSS_FILES).toContain(TOKENS);
  });

  it("F-706: no stylesheet except tokens.css has a literal colour or a var() fallback", () => {
    const problems: string[] = [];
    for (const file of CSS_FILES) {
      if (file === TOKENS) continue;
      for (const d of declarations(read(file))) {
        const why = colourProblem(d);
        if (why) problems.push(`${rel(file)}: ${why}: ${d.prop}: ${d.value}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it("F-706: every custom property read is defined in tokens.css, in the same stylesheet, or allow-listed", () => {
    const tokenNames = new Set(
      declarations(read(TOKENS))
        .map((d) => d.prop)
        .filter((p) => p.startsWith("--")),
    );
    const problems: string[] = [];
    const reads = (text: string): string[] =>
      [...text.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1] as string);
    const known = (name: string, own: ReadonlySet<string>): boolean =>
      tokenNames.has(name) ||
      own.has(name) ||
      ALLOWED_EXTERNAL.some((r) => r.test(name));
    for (const file of CSS_FILES) {
      const text = stripCssComments(read(file));
      const own = new Set(
        declarations(text)
          .map((d) => d.prop)
          .filter((p) => p.startsWith("--")),
      );
      for (const name of reads(text))
        if (!known(name, own)) problems.push(`${rel(file)}: ${name}`);
    }
    for (const file of CODE_FILES) {
      for (const name of reads(read(file)))
        if (!known(name, new Set())) problems.push(`${rel(file)}: ${name}`);
    }
    expect([...new Set(problems)]).toEqual([]);
  });

  it("F-706: no .ts or .tsx file has a literal colour in a string or a fill, stroke or color attribute other than currentColor or none", () => {
    const problems: string[] = [];
    for (const file of CODE_FILES) {
      read(file)
        .split("\n")
        .forEach((line, i) => {
          for (const why of codeLineProblems(line))
            problems.push(`${rel(file)}:${i + 1}: ${why}`);
        });
    }
    expect(problems).toEqual([]);
  });
});

describe("F-706 tokens.css themes (ADR 0098)", () => {
  const decls = declarations(read(TOKENS));
  const block = (selector: string): Map<string, string> =>
    new Map(
      decls
        .filter(
          (d) =>
            d.path.length > 0 &&
            d.path[d.path.length - 1] === selector &&
            d.prop.startsWith("--"),
        )
        .map((d) => [d.prop, d.value]),
    );
  const light = block(":root, .theme-light");
  const dark = block('.theme-dark, :root[data-theme="dark"]');
  const media = new Map(
    decls
      .filter(
        (d) =>
          d.path.length === 2 &&
          d.path[0] === "@media (prefers-color-scheme: dark)" &&
          d.path[1] === ':root:not([data-theme="light"])' &&
          d.prop.startsWith("--"),
      )
      .map((d) => [d.prop, d.value]),
  );

  it("F-706: every light token has a dark value", () => {
    expect(light.size).toBeGreaterThan(60);
    expect([...light.keys()].filter((k) => !dark.has(k))).toEqual([]);
    expect([...dark.keys()].filter((k) => !light.has(k))).toEqual([]);
  });

  it("F-706: the prefers-color-scheme block equals the data-theme dark block", () => {
    expect(media.size).toBe(dark.size);
    expect(Object.fromEntries(media)).toEqual(Object.fromEntries(dark));
  });
});

describe("F-709 design tokens: aliases and layers (ADR 0098)", () => {
  it("F-709 step 2 ADR-0098: no stylesheet defines or reads a --color-* custom property", () => {
    const problems: string[] = [];
    for (const file of [...CSS_FILES, ...CODE_FILES])
      if (/--color-/.test(read(file))) problems.push(rel(file));
    expect(problems).toEqual([]);
  });

  it("F-709 step 3 QA-10: every z-index above 1 reads a --z-* layer token", () => {
    const problems: string[] = [];
    for (const file of CSS_FILES)
      for (const d of declarations(read(file)))
        if (
          d.prop === "z-index" &&
          !/^(auto|0|1|-1|var\(--z-[\w-]+\))$/.test(d.value.trim())
        )
          problems.push(`${rel(file)}: ${d.value}`);
    expect(problems).toEqual([]);
  });
});
