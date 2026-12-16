// pnpm gen:design [--check] [--pdf]: keeps the design references in step with the app's tokens. From
// apps/web/src/tokens.css it writes
//   - the YAML front matter of DESIGN.md (design.md format: colors, typography, rounded, spacing, motion, components);
//     the Markdown body below it is hand-written and kept as it is;
//   - docs/design/style-guide.html, the style guide: an A4 landscape book (scripts/design-book.ts) whose specimens use
//     the app's own stylesheets, with the screenshots in docs/design/screens/;
//   - docs/design/token-reference.html, every token in both themes, for lookup;
//   - with --pdf, docs/design/style-guide.pdf, printed from the style guide by Chromium.
// --check compares DESIGN.md's front matter and both HTML pages with what would be written (the PDF is not compared).

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { stringify } from "yaml";
import { isMain, REPO_ROOT } from "./check-common.ts";
import { designBook } from "./design-book.ts";

export interface Token {
  readonly name: string;
  readonly value: string;
  readonly note: string;
}

export interface Tokens {
  readonly light: readonly Token[];
  readonly dark: ReadonlyMap<string, string>;
  readonly shared: ReadonlyMap<string, Token>;
}

const TOKENS = "apps/web/src/tokens.css";
const DESIGN = "DESIGN.md";
const GUIDE = "docs/design/style-guide.html";
const PDF = "docs/design/style-guide.pdf";
const REFERENCE = "docs/design/token-reference.html";
const SCREENS = "docs/design/screens";

/** The declarations of the first rule whose selector list is exactly `selector` (whitespace ignored). */
function block(css: string, selector: string): Token[] {
  const want = selector.replace(/\s+/g, "");
  const rule = /([^{}]+)\{([^{}]*)\}/g;
  for (let m = rule.exec(css); m !== null; m = rule.exec(css)) {
    const sel = (m[1] ?? "")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\s+/g, "");
    if (sel !== want) continue;
    const out: Token[] = [];
    const decl =
      /(--[a-z0-9-]+)\s*:\s*([^;]+);[ \t]*(?:\/\*\s*([\s\S]*?)\s*\*\/)?/g;
    const body = m[2] ?? "";
    for (let d = decl.exec(body); d !== null; d = decl.exec(body))
      out.push({
        name: (d[1] as string).slice(2),
        value: (d[2] as string).replace(/\s+/g, " ").trim(),
        note: (d[3] ?? "").replace(/\s+/g, " "),
      });
    return out;
  }
  throw new Error(`${TOKENS}: no rule for ${selector}`);
}

export function readTokens(css: string): Tokens {
  const light = block(css, ":root, .theme-light");
  const dark = block(css, '.theme-dark, :root[data-theme="dark"]');
  const shared = block(css, ":root, .theme-light, .theme-dark");
  return {
    light,
    dark: new Map(dark.map((t) => [t.name, t.value])),
    shared: new Map(shared.map((t) => [t.name, t])),
  };
}

const isColour = (value: string) => /^(#|rgb|hsl)/.test(value);
const px = (tokens: Tokens, name: string): string => {
  const t = tokens.shared.get(name);
  if (!t) throw new Error(`${TOKENS}: --${name} is missing`);
  return t.value;
};

/** The design.md front matter: tokens read from the CSS, and component recipes written on them. */
export function frontMatter(tokens: Tokens): string {
  const colours: Record<string, unknown> = {};
  const light = tokens.light.filter((t) => isColour(t.value));
  colours.primary = light.find((t) => t.name === "accent")?.value;
  for (const t of light) colours[t.name] = t.value;
  const dark: Record<string, string> = {};
  for (const t of light) {
    const v = tokens.dark.get(t.name);
    if (v !== undefined) dark[t.name] = v;
  }
  colours.dark = dark;
  const ui = "Inter";
  const mono = "JetBrains Mono";
  const type = (
    family: string,
    size: string,
    weight: string,
    extra: Record<string, string> = {},
  ) => ({
    fontFamily: family,
    fontSize: px(tokens, `text-${size}`),
    fontWeight: Number(px(tokens, `weight-${weight}`)),
    lineHeight: px(tokens, `leading-${size}`),
    ...extra,
  });
  const typography = {
    display: type(ui, "2xl", "semibold"),
    title: type(ui, "xl", "semibold"),
    heading: type(ui, "lg", "semibold"),
    "body-md": type(ui, "md", "regular"),
    "body-sm": type(ui, "sm", "regular"),
    "label-md": type(ui, "md", "medium"),
    "label-xs": type(ui, "xs", "semibold"),
    "label-caps": type(ui, "xs", "semibold", {
      letterSpacing: px(tokens, "tracking-caps"),
    }),
    "code-md": type(mono, "md", "regular"),
    "code-sm": type(mono, "sm", "regular"),
  };
  const rounded = {
    sm: px(tokens, "radius-1"),
    md: px(tokens, "radius-2"),
    lg: px(tokens, "radius-3"),
    full: px(tokens, "radius-full"),
  };
  const spacing: Record<string, string> = {};
  for (const [name, t] of tokens.shared)
    if (/^(space|control)-/.test(name) || name === "hit-min")
      spacing[name] = t.value;
  const motion = {
    fast: {
      duration: px(tokens, "motion-fast"),
      timingFunction: px(tokens, "ease-out"),
    },
    medium: {
      duration: px(tokens, "motion-medium"),
      timingFunction: px(tokens, "ease-out"),
    },
  };
  const c = (name: string) => `{colors.${name}}`;
  const control = {
    rounded: "{rounded.sm}",
    height: px(tokens, "control-md"),
  };
  const components: Record<string, Record<string, string>> = {
    "button-primary": {
      backgroundColor: c("accent"),
      textColor: c("text-on-accent"),
      typography: "{typography.label-md}",
      padding: px(tokens, "space-3"),
      ...control,
    },
    "button-primary-hover": { backgroundColor: c("accent-hover") },
    "button-secondary": {
      backgroundColor: c("surface"),
      textColor: c("text"),
      typography: "{typography.label-md}",
      padding: px(tokens, "space-3"),
      ...control,
    },
    "button-ghost": {
      textColor: c("accent-text"),
      typography: "{typography.label-md}",
      ...control,
    },
    "button-danger": {
      backgroundColor: c("danger"),
      textColor: c("text-on-accent"),
      ...control,
    },
    "text-field": {
      backgroundColor: c("surface"),
      textColor: c("text"),
      typography: "{typography.body-md}",
      padding: "10px",
      ...control,
    },
    "text-field-code": {
      backgroundColor: c("surface"),
      textColor: c("text"),
      typography: "{typography.code-md}",
      ...control,
    },
    "list-option-active": {
      backgroundColor: c("selection-subtle"),
      textColor: c("text"),
    },
    "row-selected": {
      backgroundColor: c("accent-subtle"),
      textColor: c("accent-text"),
    },
    card: {
      backgroundColor: c("surface"),
      textColor: c("text"),
      rounded: "{rounded.md}",
    },
    dialog: {
      backgroundColor: c("surface"),
      textColor: c("text"),
      rounded: "{rounded.lg}",
    },
    "record-block": {
      backgroundColor: c("surface-2"),
      textColor: c("text"),
      rounded: "{rounded.sm}",
    },
    "section-label": {
      textColor: c("text-muted"),
      typography: "{typography.label-caps}",
    },
    hint: { textColor: c("text-subtle"), typography: "{typography.body-sm}" },
  };
  for (const tone of ["info", "warning", "success", "danger"])
    components[`badge-${tone}`] = {
      backgroundColor: c(`${tone}-subtle`),
      textColor: c(`${tone}-text`),
      typography: "{typography.label-xs}",
      rounded: "{rounded.sm}",
      height: "18px",
    };
  for (const kind of [
    "process",
    "workflow",
    "param",
    "factory",
    "operator",
    "output",
    "code",
  ])
    components[`node-${kind}-header`] = {
      backgroundColor: c(`kind-${kind}-bg`),
      textColor: c(`kind-${kind}-fg`),
      typography: "{typography.label-caps}",
    };
  const doc = {
    version: "alpha",
    name: "nf-builder",
    description:
      "A quiet, dense, legible editor for Nextflow pipelines: neutral surfaces, one teal accent for what you can act on, one blue for focus and selection, and colour reserved for meaning.",
    colors: colours,
    typography,
    rounded,
    spacing,
    motion,
    components,
  };
  return `# Generated by \`pnpm gen:design\` from ${TOKENS}: edit the tokens there, never here.\n${stringify(doc, { lineWidth: 0 })}`;
}

/** DESIGN.md with its front matter replaced (or added). */
export function withFrontMatter(design: string, front: string): string {
  const body = design.startsWith("---\n")
    ? design.slice(design.indexOf("\n---\n", 4) + 5)
    : design;
  return `---\n${front}---\n${body.startsWith("\n") ? body : `\n${body}`}`;
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const GROUPS: readonly [string, RegExp][] = [
  ["Surfaces", /^(bg|surface|canvas|overlay)/],
  ["Lines", /^border/],
  ["Text", /^text/],
  ["Accent", /^accent/],
  ["Focus and selection", /^(focus|selection)/],
  ["Status", /^(danger|warning|success|info)/],
  ["Node kinds", /^kind-/],
  ["Edges", /^edge/],
  ["Brand", /^brand/],
  ["Code", /^code-/],
];

function colourTables(tokens: Tokens): string {
  const colours = tokens.light.filter((t) => isColour(t.value));
  return GROUPS.map(([title, re]) => {
    const rows = colours
      .filter((t) => re.test(t.name))
      .map((t) => {
        const dark = tokens.dark.get(t.name) ?? t.value;
        return `<tr><td><span class="sw" style="background:${esc(t.value)}"></span><span class="sw" style="background:${esc(dark)}"></span></td><td><code>--${t.name}</code></td><td><code>${esc(t.value)}</code></td><td><code>${esc(dark)}</code></td><td>${esc(t.note)}</td></tr>`;
      })
      .join("\n");
    return `<h3>${title}</h3>\n<table class="tokens"><thead><tr><th>Light, dark</th><th>Token</th><th>Light</th><th>Dark</th><th>Use</th></tr></thead><tbody>\n${rows}\n</tbody></table>`;
  }).join("\n");
}

function sharedTable(
  tokens: Tokens,
  re: RegExp,
  sample: (t: Token) => string,
): string {
  const rows = [...tokens.shared.values()]
    .filter((t) => re.test(t.name))
    .map(
      (t) =>
        `<tr><td>${sample(t)}</td><td><code>--${t.name}</code></td><td><code>${esc(t.value)}</code></td><td>${esc(t.note)}</td></tr>`,
    )
    .join("\n");
  return `<table class="tokens"><tbody>\n${rows}\n</tbody></table>`;
}

const KINDS = [
  "process",
  "workflow",
  "param",
  "factory",
  "operator",
  "output",
  "code",
];

const COMPONENTS = `<div class="row">
  <button type="button" class="btn btn-primary">Apply</button>
  <button type="button" class="btn btn-secondary">Cancel</button>
  <button type="button" class="btn btn-ghost btn-add">+ Add input</button>
  <button type="button" class="btn btn-danger">Delete project</button>
  <button type="button" class="btn btn-secondary" disabled>Disabled</button>
  <button type="button" class="btn btn-secondary btn-sm">Small</button>
</div>
<div class="row">
  <input type="text" aria-label="Name" value="FASTQC" class="mono">
  <input type="text" aria-label="Empty" placeholder="e.g. reads">
  <input type="text" aria-label="Invalid" value="1reads" aria-invalid="true">
  <input type="text" aria-label="Disabled" value="Disabled" disabled>
</div>
<div class="row">
  <div class="seg" role="radiogroup" aria-label="Value mode"><button type="button" role="radio" aria-checked="false">String</button><button type="button" role="radio" aria-checked="true">File</button><button type="button" role="radio" aria-checked="false">Files</button><button type="button" role="radio" aria-checked="false">Expr</button></div>
  <label><input type="checkbox" checked> Optional</label>
  <kbd>Ctrl</kbd><kbd>K</kbd>
</div>
<div class="row">
  <span class="badge badge-info">Info</span><span class="badge badge-warning">Preview</span><span class="badge badge-success">Valid</span><span class="badge badge-danger">2 errors</span><span class="badge badge-neutral">record</span>
</div>
<div class="row">
  <div class="listbox-demo" role="listbox" aria-label="Types"><div class="option" role="option" aria-selected="true"><span class="option-label">Path</span></div><div class="option" role="option" aria-selected="false"><span class="option-label">String</span></div><div class="option" role="option" aria-selected="false"><span class="option-label">Integer</span></div></div>
  <div class="card card-demo"><strong>Card</strong><span>Radius 6, border, surface.</span></div>
</div>
<div class="row">${KINDS.map((k) => `<span class="kind-${k} node-head">${k}</span>`).join("")}</div>`;

export function styleGuide(tokens: Tokens, screens: readonly string[]): string {
  const pairs = [
    ...new Set(screens.map((s) => s.replace(/-(light|dark)\.png$/, ""))),
  ].sort();
  const screenFigures = pairs
    .map(
      (p) =>
        `<figure><img src="screens/${p}-light.png" alt="${p}, light"><img src="screens/${p}-dark.png" alt="${p}, dark"><figcaption>${esc(p.replace(/^\d+-/, "").replace(/-/g, " "))}</figcaption></figure>`,
    )
    .join("\n");
  const themed = (inner: string) =>
    `<div class="pair"><div class="theme-light panel">${inner}</div><div class="theme-dark panel">${inner}</div></div>`;
  return `<!DOCTYPE html>
<!-- Generated by pnpm gen:design from ${TOKENS}. Do not edit: change the tokens or scripts/gen-design.ts. -->
<html lang="en-GB" data-theme="light">
<head>
<meta charset="utf-8">
<title>nf-builder token reference</title>
<link rel="stylesheet" href="../../apps/web/src/tokens.css">
<link rel="stylesheet" href="../../apps/web/src/ui/base.css">
<link rel="stylesheet" href="../../apps/web/src/ui/button.css">
<link rel="stylesheet" href="../../apps/web/src/styles.css">
<link rel="stylesheet" href="../../apps/web/src/ui/controls.css">
<style>
html, body { height: auto; }
body { max-width: 1180px; margin: 0 auto; padding: 32px 40px 64px; background: var(--surface); }
h1 { font-size: var(--text-2xl); line-height: var(--leading-2xl); margin: 0 0 4px; }
h2 { font-size: var(--text-xl); line-height: var(--leading-xl); margin: 40px 0 12px; padding-top: 16px; border-top: 1px solid var(--border); }
h2, h3 { break-after: avoid; }
h3 { font-size: var(--text-lg); margin: 24px 0 8px; }
p.lead { color: var(--text-muted); margin: 0 0 16px; }
table.tokens { width: 100%; border-collapse: collapse; font-size: var(--text-sm); break-inside: auto; }
table.tokens td, table.tokens th { text-align: left; padding: 4px 8px; border-bottom: 1px solid var(--border); vertical-align: middle; }
table.tokens tr { break-inside: avoid; }
table.tokens th { color: var(--text-muted); font-weight: var(--weight-medium); }
.sw { display: inline-block; width: 22px; height: 22px; border-radius: var(--radius-1); border: 1px solid var(--border-strong); margin-right: 4px; vertical-align: middle; }
.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; break-inside: avoid; }
.panel { padding: 16px; border-radius: var(--radius-2); border: 1px solid var(--border); background: var(--surface); color: var(--text); display: flex; flex-direction: column; gap: 12px; }
.row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.row > input { width: 140px; }
.listbox-demo { width: 160px; padding: 4px; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-2); box-shadow: var(--shadow-3); }
.card-demo { display: flex; flex-direction: column; padding: 8px 12px; gap: 2px; font-size: var(--text-sm); }
.node-head { padding: 2px 8px; border-radius: var(--radius-1); background: var(--kind-bg); color: var(--kind-fg); border-left: 3px solid var(--kind-edge); font-size: var(--text-xs); font-weight: var(--weight-semibold); letter-spacing: var(--tracking-caps); text-transform: uppercase; }
.bar { display: inline-block; height: 12px; background: var(--accent); border-radius: 2px; vertical-align: middle; }
.radius { display: inline-block; width: 40px; height: 28px; border: 2px solid var(--accent); background: var(--accent-subtle); }
.shadow { display: inline-block; width: 64px; height: 32px; background: var(--surface); border-radius: var(--radius-2); }
figure { margin: 0 0 24px; break-inside: avoid; }
figure img { width: calc(50% - 6px); border: 1px solid var(--border); border-radius: var(--radius-1); }
figure img + img { margin-left: 8px; }
figcaption { font-size: var(--text-sm); color: var(--text-muted); text-transform: capitalize; }
@page { size: A4 landscape; margin: 12mm; }
@media print { body { padding: 0; max-width: none; } h2.page { break-before: page; } figure img { max-height: 78mm; width: auto; } }
</style>
</head>
<body>
<h1>nf-builder token reference</h1>
<p class="lead">The tokens and shared components of the app, rendered from its own stylesheets, with screenshots of the app as it is. The rules are in <code>DESIGN.md</code> at the root of the repository; this page is generated by <code>pnpm gen:design</code>.</p>

<h2>Colour</h2>
<p class="lead">Every colour is a token. Text pairs meet WCAG AA (4.5:1) in both themes; control edges and the focus ring meet 3:1. Teal (<code>--accent</code>) is what you can act on; blue (<code>--focus</code>, <code>--selection</code>) is focus and selection. They never swap.</p>
${colourTables(tokens)}

<h2>Type</h2>
<p class="lead">Inter for the interface, JetBrains Mono for anything the user would type into code: names, types, expressions, paths. Both are self-hosted.</p>
${sharedTable(tokens, /^(text-|font-)/, (t) => (t.name.startsWith("text-") ? `<span style="font-size:var(--${t.name});line-height:var(--leading-${t.name.slice(5)})">Aligns reads</span>` : `<span style="font-family:var(--${t.name})">Aligns reads 0O1l</span>`))}

<h2>Space, size and shape</h2>
<h3>Space (4 px grid)</h3>
${sharedTable(tokens, /^space-/, (t) => `<span class="bar" style="width:var(--${t.name})"></span>`)}
<h3>Controls and shell</h3>
${sharedTable(tokens, /^(control-|hit-min|header-|tabs-|status-|column-)/, () => "")}
<h3>Radius</h3>
${sharedTable(tokens, /^radius-/, (t) => `<span class="radius" style="border-radius:var(--${t.name})"></span>`)}
<h3>Elevation</h3>
${themed(`<div class="row">${[1, 2, 3, 4].map((n) => `<span class="shadow" style="box-shadow:var(--shadow-${n})"></span><code>--shadow-${n}</code>`).join("")}</div>`)}
<h3>Motion and layers</h3>
${sharedTable(tokens, /^(motion-|ease-|z-)/, () => "")}

<h2 class="page">Components</h2>
<p class="lead">The shared controls in <code>apps/web/src/ui/</code>, in both themes. Reuse them; don't restyle a native control in a feature.</p>
${themed(COMPONENTS)}

<h2 class="page">Screens</h2>
<p class="lead">The app at 1440 by 900, light and dark (<code>docs/design/screens/</code>).</p>
${screenFigures}
</body>
</html>
`;
}

function screenFiles(root: string): string[] {
  const dir = join(root, SCREENS);
  return existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => f.endsWith(".png"))
        .sort()
    : [];
}

export function genDesign(opts: { check?: boolean; repoRoot?: string }): {
  status: 0 | 1;
  message: string;
} {
  const root = opts.repoRoot ?? REPO_ROOT;
  const tokens = readTokens(readFileSync(join(root, TOKENS), "utf8"));
  const designPath = join(root, DESIGN);
  const design = existsSync(designPath) ? readFileSync(designPath, "utf8") : "";
  const screens = screenFiles(root);
  const outputs: [string, string][] = [
    [DESIGN, withFrontMatter(design, frontMatter(tokens))],
    [GUIDE, designBook(tokens, screens, "../../apps/web/src/")],
    [REFERENCE, styleGuide(tokens, screens)],
  ];
  if (opts.check) {
    const stale = outputs
      .filter(
        ([file, text]) =>
          !existsSync(join(root, file)) ||
          readFileSync(join(root, file), "utf8") !== text,
      )
      .map(([file]) => file);
    return stale.length === 0
      ? {
          status: 0,
          message:
            "gen:design: DESIGN.md, the style guide and the token reference match the tokens",
        }
      : {
          status: 1,
          message: `${stale.join(", ")} differ from ${TOKENS}; run pnpm gen:design (never hand-edit DESIGN.md's front matter or the generated pages)`,
        };
  }
  for (const [file, text] of outputs) writeFileSync(join(root, file), text);
  return {
    status: 0,
    message: `gen:design: wrote ${outputs.map(([f]) => f).join(", ")}`,
  };
}

/** Prints the style guide to PDF with Chromium (PW_CHROMIUM_EXECUTABLE, if set, names the browser). */
async function printPdf(root: string): Promise<void> {
  const { chromium } = await import("@playwright/test");
  const executablePath = process.env.PW_CHROMIUM_EXECUTABLE;
  const browser = await chromium.launch(
    executablePath ? { executablePath } : {},
  );
  try {
    const page = await browser.newPage({ deviceScaleFactor: 2 });
    await page.goto(`file://${join(root, GUIDE)}`);
    await page.evaluate("document.fonts.ready");
    // Chromium writes blurred box shadows into a PDF as soft masks, which some viewers draw as grey boxes. Elements
    // marked data-raster (the elevation specimen) print as a picture of themselves; every other blurred shadow is dropped.
    const rasters = page.locator("[data-raster]");
    while ((await rasters.count()) > 0) {
      const png = (
        await rasters.first().screenshot({ animations: "disabled" })
      ).toString("base64");
      await page.evaluate(`(() => {
        const box = document.querySelector("[data-raster]");
        const img = document.createElement("img");
        img.src = "data:image/png;base64,${png}";
        img.style.cssText = "display:block;width:" + box.offsetWidth + "px;height:" + box.offsetHeight + "px;margin:" + getComputedStyle(box).margin;
        box.replaceWith(img);
      })()`);
    }
    await page.evaluate(`for (const el of document.querySelectorAll(".page *")) {
      const shadows = getComputedStyle(el).boxShadow;
      if (shadows === "none") continue;
      const blurred = shadows.split(/,(?![^(]*\\))/).some((s) => {
        const lengths = s.replace(/rgba?\\([^)]*\\)/g, "").match(/-?[\\d.]+px/g) ?? [];
        return parseFloat(lengths[2] ?? "0") > 0;
      });
      if (blurred) el.style.boxShadow = "none";
    }`);
    await page.emulateMedia({ media: "print" });
    // Each page of the book has a fixed size: content that doesn't fit would be cut off in the PDF.
    const overflowing =
      (await page.evaluate(`[...document.querySelectorAll(".page")].flatMap((p, i) => {
      const body = p.querySelector(".page-body") ?? p;
      return body.scrollHeight > body.clientHeight + 1 || body.scrollWidth > body.clientWidth + 1
        ? [(i + 1) + " (" + (p.querySelector("h1")?.textContent ?? "") + ")"] : [];
    })`)) as string[];
    if (overflowing.length > 0) {
      throw new Error(
        `content overflows page ${overflowing.join(", ")} of ${GUIDE}: shorten it or split the page`,
      );
    }
    await page.pdf({
      path: join(root, PDF),
      format: "A4",
      landscape: true,
      printBackground: true,
    });
  } finally {
    await browser.close();
  }
}

/** Exit codes: 0 ok, 1 differs or failed, 2 usage. */
export async function main(argv: readonly string[]): Promise<number> {
  const args = argv[0] === "--" ? argv.slice(1) : argv;
  const unknown = args.filter((a) => a !== "--check" && a !== "--pdf");
  if (unknown.length > 0) {
    console.error("usage: pnpm gen:design [--check] [--pdf]");
    return 2;
  }
  try {
    const { status, message } = genDesign({ check: args.includes("--check") });
    (status === 0 ? console.log : console.error)(message);
    if (status === 0 && args.includes("--pdf") && !args.includes("--check")) {
      await printPdf(REPO_ROOT);
      console.log(`gen:design: wrote ${PDF}`);
    }
    return status;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
}

if (isMain(import.meta)) process.exitCode = await main(process.argv.slice(2));
