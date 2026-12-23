// The style guide: an A4 landscape book for people, printed to PDF by `pnpm gen:design --pdf`, and an HTML page agents can
// screenshot and compare with the app. Its specimens use the app's own stylesheets and class names, so they look as the
// app does; its token values come from apps/web/src/tokens.css. The layout and words are written here.
import type { Tokens } from "./gen-design.ts";

const STYLESHEETS = [
  "tokens.css",
  "ui/base.css",
  "ui/button.css",
  "styles.css",
  "ui/dialog.css",
  "ui/controls.css",
  "ui/field.css",
  "ui/state.css",
  "ui/ui.css",
  "popup/popup.css",
  "canvas/canvas.css",
];

const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const svg = (path: string, size = 14, stroke = 1.5) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"></path></svg>`;

// The app's own icon paths (apps/web/src/glyphs.tsx and the ui icons).
const ICON = {
  grip: svg("M6 4h.01M10 4h.01M6 8h.01M10 8h.01M6 12h.01M10 12h.01", 16, 2.5),
  plus: svg("M8 3v10M3 8h10"),
  chevron: svg("M3 6l5 5 5-5", 16),
  remove: svg("M4 4l8 8M12 4l-8 8"),
  check: svg("M3 8.5l3 3 7-7"),
  warning: svg("M8 2.5l6 11H2zM8 7v3M8 12h.01"),
  info: svg("M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM8 7.5V11M8 5h.01"),
  error: svg("M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM6 6l4 4M10 6l-4 4"),
};
const GLYPH: Record<string, string> = {
  process: "M4 4h8v8H4z",
  workflow: "M3 4h5v3H3zM8 9h5v3H8zM5.5 7v2.5H8",
  param: "M4 4h8M4 8h8M4 12h5",
  factory: "M3 12V6l3 2V6l3 2V4h4v8z",
  operator: "M3 6h10M3 10h10M10 3l3 3-3 3",
  output: "M3 8h8M8 5l3 3-3 3M13 3v10",
};

/** WCAG contrast ratio of two #rgb or #rrggbb colours, or null for anything else. */
export function contrast(a: string, b: string): number | null {
  const lum = (hex: string) => {
    const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
    if (!m) return null;
    const h =
      (m[1] ?? "").length === 3
        ? [...(m[1] ?? "")].map((c) => c + c).join("")
        : (m[1] ?? "");
    const [r, g, bl] = [0, 2, 4].map((i) => {
      const v = Number.parseInt(h.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (bl ?? 0);
  };
  const la = lum(a);
  const lb = lum(b);
  if (la === null || lb === null) return null;
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 10) / 10;
}

interface Swatch {
  readonly name: string;
  readonly role: string;
  /** Token to measure contrast against (text and control colours). */
  readonly on?: string;
}

const COLOUR_GROUPS: readonly { title: string; swatches: readonly Swatch[] }[] =
  [
    {
      title: "Surfaces and lines",
      swatches: [
        { name: "bg", role: "App ground" },
        { name: "surface", role: "Cards, dialogs" },
        { name: "surface-2", role: "Raised rows, footers" },
        { name: "surface-sunken", role: "Hover, tracks" },
        { name: "canvas-bg", role: "The graph" },
        { name: "border", role: "Dividers" },
        { name: "border-strong", role: "Control edges", on: "surface" },
      ],
    },
    {
      title: "Text",
      swatches: [
        { name: "text", role: "Body, labels", on: "surface" },
        { name: "text-muted", role: "Secondary text", on: "surface" },
        { name: "text-subtle", role: "Hints, placeholders", on: "surface" },
        { name: "text-disabled", role: "Disabled controls only" },
      ],
    },
    {
      title: "Accent and selection",
      swatches: [
        { name: "accent", role: "What you can act on", on: "surface" },
        { name: "accent-hover", role: "Primary, hovered" },
        { name: "accent-subtle", role: "Chosen card" },
        {
          name: "accent-text",
          role: "Text on accent-subtle",
          on: "accent-subtle",
        },
        { name: "focus", role: "Focus ring", on: "surface" },
        { name: "selection", role: "Selected node, edge" },
        { name: "selection-subtle", role: "Active option" },
      ],
    },
    {
      title: "Status",
      swatches: [
        { name: "danger", role: "Errors, destructive", on: "surface" },
        { name: "warning", role: "Warnings", on: "surface" },
        { name: "success", role: "Saved, valid", on: "surface" },
        { name: "info", role: "Suggestions, notes", on: "surface" },
      ],
    },
    {
      title: "Status backgrounds",
      swatches: [
        { name: "danger-subtle", role: "Error background" },
        { name: "danger-text", role: "Text on it", on: "danger-subtle" },
        { name: "warning-subtle", role: "Warning background" },
        { name: "warning-text", role: "Text on it", on: "warning-subtle" },
        { name: "success-subtle", role: "Success background" },
        { name: "info-subtle", role: "Info background" },
      ],
    },
  ];

const KINDS = [
  "process",
  "workflow",
  "param",
  "factory",
  "operator",
  "output",
] as const;

export function designBook(
  tokens: Tokens,
  screens: readonly string[],
  cssBase: string,
): string {
  const light = new Map(tokens.light.map((t) => [t.name, t.value]));
  const shared = (name: string) => tokens.shared.get(name)?.value ?? "";
  const value = (scheme: "light" | "dark", name: string) =>
    (scheme === "light"
      ? light.get(name)
      : (tokens.dark.get(name) ?? light.get(name))) ?? "";
  let pageNo = 0;
  const pages: string[] = [];
  const contents: [string, number][] = [];

  const page = (
    section: string,
    title: string,
    lead: string,
    body: string,
    opts: { theme?: "dark"; toc?: boolean; cls?: string } = {},
  ) => {
    pageNo += 1;
    if (opts.toc !== false) contents.push([title, pageNo]);
    pages.push(`<section class="page${opts.theme === "dark" ? " theme-dark" : " theme-light"}${opts.cls ? ` ${opts.cls}` : ""}" id="p${pageNo}">
<header class="page-head"><p class="eyebrow">${esc(section)}</p><h1>${esc(title)}</h1>${lead ? `<p class="lead">${lead}</p>` : ""}</header>
<div class="page-body">${body}</div>
<footer class="folio"><span>nf-builder design reference</span><span>${esc(section)}</span><span>${pageNo}</span></footer>
</section>`);
  };

  const swatches = (scheme: "light" | "dark") =>
    `<div class="swatch-grid">${COLOUR_GROUPS.map(
      (g) =>
        `<div class="swatch-col"><h3 class="caps">${esc(g.title)}</h3>${g.swatches
          .map((s) => {
            const ratio = s.on
              ? contrast(value(scheme, s.name), value(scheme, s.on))
              : null;
            return `<div class="swatch"><span class="chip-colour" style="background:var(--${s.name})"></span><span class="swatch-text"><code>--${s.name}</code><span>${esc(s.role)}</span><span class="swatch-value">${esc(value(scheme, s.name))}${ratio ? ` · ${ratio}:1${s.on === "surface" ? "" : ` on ${s.on}`}` : ""}</span></span></div>`;
          })
          .join("")}${
          g.title === "Status"
            ? `<h3 class="caps gap">Node kinds</h3><div class="kind-stack">${KINDS.map((k) => `<span class="kind-${k} kind-chip">${svg(GLYPH[k] ?? "", 12)}${k}</span>`).join("")}</div>`
            : ""
        }</div>`,
    ).join("")}</div>
`;

  const node = (
    kind: string,
    word: string,
    title: string,
    inPort: string,
    outPort: string,
    extra = "",
  ) =>
    `<div class="node-wrap"><div class="canvas-node kind-${kind} is-${kind === "param" ? "params" : kind} is-card${extra}"><div class="canvas-node-header"><div class="canvas-node-strip"><span class="canvas-glyph kind-${kind}">${svg(GLYPH[kind] ?? "")}</span><span class="canvas-node-kind">${word}</span><span class="canvas-node-title">${esc(title)}</span></div></div><div class="canvas-ports"><div class="canvas-port-row"><span class="canvas-port is-input">${esc(inPort)}</span><span class="canvas-port is-output">${esc(outPort)}</span></div></div></div>${inPort ? '<span class="handle handle-l"></span>' : ""}<span class="handle handle-r${kind === "param" ? " is-value" : ""}"></span></div>`;

  const placed = (x: number, y: number, html: string) =>
    `<div class="placed" style="left:${x}px;top:${y}px">${html}</div>`;
  const edge = ([x1, y1]: number[], [x2, y2]: number[], cls: string) =>
    `<path class="${cls}" d="M${x1} ${y1} C${(x1 ?? 0) + 50} ${y1}, ${(x2 ?? 0) - 50} ${y2}, ${x2} ${y2}"/>`;

  const field = (value: string, placeholder: string, attrs = "", mono = true) =>
    `<span class="popup-field"><input type="text" ${mono ? 'class="popup-mono" ' : ""}placeholder="${esc(placeholder)}" value="${esc(value)}" ${attrs}></span>`;

  const suggest = (value: string, placeholder = "Type", cls = "") =>
    `<span class="popup-field"><span class="suggest-field is-mono"><span class="combobox"><input type="text" role="combobox" class="${cls}" placeholder="${placeholder}" value="${esc(value)}"></span><span class="select-chevron">${ICON.chevron}</span></span></span>`;

  const note = (items: readonly string[]) =>
    `<ul class="notes">${items.map((i) => `<li>${i}</li>`).join("")}</ul>`;

  const card = (
    title: string,
    body: string,
    notes: readonly string[] = [],
    cls = "",
  ) =>
    `<article class="spec${cls ? ` ${cls}` : ""}"><h2>${esc(title)}</h2><div class="spec-body">${body}</div>${notes.length ? note(notes) : ""}</article>`;

  // ---------------------------------------------------------------- cover
  pageNo += 1;
  const coverNo = pageNo;
  pages.push("<!--cover-->");

  // ---------------------------------------------------------------- principles
  page(
    "Principles",
    "A quiet, dense, legible editor",
    "nf-builder is a working tool for people who write pipelines all day. It should feel like an editor, not a marketing site: neutral surfaces and thin lines, with colour spent only on meaning.",
    `<div class="principles">
${[
  [
    "Quiet",
    "Neutral cool greys carry the structure. Colour marks what you can act on, what is selected, what is wrong and what kind a node is. Nothing else.",
    `<div class="mini row"><span class="mini-surface" style="background:var(--bg)"></span><span class="mini-surface" style="background:var(--surface)"></span><span class="mini-surface" style="background:var(--surface-2)"></span><span class="mini-surface" style="background:var(--surface-sunken)"></span><button type="button" class="btn btn-primary btn-sm">Apply</button></div>`,
  ],
  [
    "Dense",
    `13 px body text, 32 px controls, a 4 px grid. Show more of the pipeline and less chrome; never pad a form to fill space.`,
    `<div class="mini row"><button type="button" class="btn btn-secondary btn-sm">24</button><button type="button" class="btn btn-secondary">32</button><button type="button" class="btn btn-secondary btn-lg">40</button></div>`,
  ],
  [
    "Legible",
    "Every text pair meets WCAG AA in both themes; control edges and the focus ring meet 3:1. Identifiers, types and values are in JetBrains Mono.",
    `<div class="mini row"><span class="ratio">${contrast(value("light", "text"), value("light", "surface"))}:1 <small>text</small></span><span class="ratio">${contrast(value("light", "text-subtle"), value("light", "surface"))}:1 <small>hints</small></span><code class="mono-sample">Channel&lt;Path&gt;</code></div>`,
  ],
  [
    "Two colours, two jobs",
    "Teal is what you can act on. Blue is where the keyboard is and what is selected. They never swap roles.",
    `<div class="mini row"><button type="button" class="btn btn-primary btn-sm">Add input</button><span class="sel-demo">selected</span><span class="focus-demo">focused</span></div>`,
  ],
  [
    "Native to Nextflow",
    "Typed processes, records, topics and workflow outputs get real forms, never a “kept as written” fallback. Nextflow’s own words, in mono.",
    `<div class="mini row"><span class="badge badge-neutral">record</span><code class="mono-sample">Record</code><code class="mono-sample">Path?</code><code class="mono-sample">topic: versions</code></div>`,
  ],
  [
    "Code is the truth",
    "Every form edit is a code edit the user can see in the Code tab and undo in one step. Forms reflect the code; they never hold state the code lacks.",
    `<div class="mini row"><span class="popup-field"><input type="text" class="popup-mono" value="FASTQC"></span><span class="arrow">→</span><code class="mono-sample">process FASTQC {</code></div>`,
  ],
]
  .map(
    ([t, d, v], i) =>
      `<div class="principle"><span class="principle-n">${i + 1}</span><h2>${t}</h2><p>${d}</p>${v}</div>`,
  )
  .join("")}
</div>`,
  );

  // ---------------------------------------------------------------- colour
  page(
    "Foundations",
    "Colour, light",
    "Every colour is a token in <code>apps/web/src/tokens.css</code>. Contrast ratios are against <code>--surface</code> unless stated.",
    swatches("light"),
  );
  page(
    "Foundations",
    "Colour, dark",
    "Dark is a second palette, not an inversion: the same roles, tuned for a dark ground. Check every change in both.",
    swatches("dark"),
    { theme: "dark" },
  );

  // ---------------------------------------------------------------- type
  const typeRow = (name: string, sample: string, use: string) =>
    `<div class="type-row"><span class="type-meta"><code>--text-${name}</code><span>${esc(shared(`text-${name}`))} / ${esc(shared(`leading-${name}`))}</span></span><span class="type-sample" style="font-size:var(--text-${name});line-height:var(--leading-${name})${name === "xl" || name === "2xl" || name === "lg" ? ";font-weight:var(--weight-semibold)" : ""}${name === "xs" ? ";text-transform:uppercase;letter-spacing:var(--tracking-caps);font-weight:var(--weight-semibold)" : ""}">${sample}</span><span class="type-use">${use}</span></div>`;
  page(
    "Foundations",
    "Type",
    "Inter for the interface. JetBrains Mono for anything the user would type into code. Both are self-hosted. Weights 400, 500 and 600; never bold.",
    `<div class="two-col wide-left"><div>
${typeRow("2xl", "Build Nextflow pipelines", "Welcome page only")}
${typeRow("xl", "New project", "Dialog titles")}
${typeRow("lg", "Inputs and outputs", "Section and pane headings")}
${typeRow("md", "Default body and control text", "Body, fields, buttons")}
${typeRow("sm", "Hints, ports, metadata", "Hints, table cells")}
${typeRow("xs", "Section labels", "Pane section labels, badges")}
<div class="type-row"><span class="type-meta"><code>--font-mono</code><span>12.5 / 20 in editors</span></span><span class="type-sample mono-big">FASTQC(ch_reads) &gt;= 1</span><span class="type-use">Names, types, values, paths</span></div>
</div><div class="side">
<h3 class="caps">Rules</h3>
${note([
  "Sentence case for every heading, button and menu item. Upper case only for small pane section labels.",
  "Mono for code: process and variable names, types, values, expressions, paths, directives.",
  "Ligatures are off in code, so <code>&gt;=</code> stays two characters.",
  "Medium (500) for labels, tabs and buttons; semibold (600) for headings and node names.",
  "Numbers that line up (counts, sizes) use tabular figures.",
])}
<div class="weights"><span style="font-weight:400">Regular 400</span><span style="font-weight:500">Medium 500</span><span style="font-weight:600">Semibold 600</span></div>
</div></div>`,
  );

  // ---------------------------------------------------------------- space and shape
  const spaces = [...tokens.shared.values()].filter((t) =>
    /^space-\d+$/.test(t.name),
  );
  page(
    "Foundations",
    "Space, shape and depth",
    "A 4 px grid, three control heights, four radii and four shadows, each used by role.",
    `<div class="three-col">
<div><h3 class="caps">Space</h3>${spaces
      .map(
        (t) =>
          `<div class="space-row"><code>--${t.name}</code><span class="space-bar" style="width:var(--${t.name})"></span><span>${esc(t.value)}</span></div>`,
      )
      .join("")}
<h3 class="caps gap">Controls</h3><div class="row bottom"><button type="button" class="btn btn-secondary btn-sm">24 sm</button><button type="button" class="btn btn-secondary">32 md</button><button type="button" class="btn btn-secondary btn-lg">40 lg</button></div>
<p class="small">Pointer targets are at least 24 px, 44 px under a coarse pointer.</p></div>
<div><h3 class="caps">Radius</h3><div class="row radius-row">${[
      ["1", "4", "Inputs, buttons, chips"],
      ["2", "6", "Nodes, cards, menus"],
      ["3", "10", "Dialogs, popup"],
      ["full", "pill", "Operators, chips"],
    ]
      .map(
        ([n, v, u]) =>
          `<div class="radius-item"><span class="radius-box" style="border-radius:var(--radius-${n})"></span><code>--radius-${n}</code><span>${v}</span><span class="small">${u}</span></div>`,
      )
      .join("")}</div>
<h3 class="caps gap">Motion</h3>${note([
      `<code>--motion-fast</code> ${esc(shared("motion-fast"))}: hover, press, small changes.`,
      `<code>--motion-medium</code> ${esc(shared("motion-medium"))}: panels and popovers.`,
      "Both are 0 under reduced motion. Nothing moves on its own.",
    ])}</div>
<div><h3 class="caps">Elevation</h3><div class="shadow-grid" data-raster>${[
      ["1", "Nodes"],
      ["2", "Canvas toolbars"],
      ["3", "Menus, lists, toasts"],
      ["4", "Dialogs, popup"],
    ]
      .map(
        ([n, u]) =>
          `<div class="shadow-card" style="box-shadow:var(--shadow-${n})"><code>--shadow-${n}</code><span>${u}</span></div>`,
      )
      .join("")}</div>
<h3 class="caps gap">Focus</h3><div class="row"><button type="button" class="btn btn-secondary is-focus">Focused button</button><span class="popup-field"><input type="text" class="is-focus-input" value="sample.csv"></span></div>
<p class="small">The focus ring shows on keyboard focus only, on every interactive element.</p></div>
</div>`,
  );

  // ---------------------------------------------------------------- buttons
  const btnRow = (variant: string, label: string) =>
    `<span class="matrix-label">${variant}</span>${[
      "",
      " is-hover",
      " is-focus",
      "",
    ]
      .map(
        (s, i) =>
          `<button type="button" class="btn btn-${variant.toLowerCase()}${s}"${i === 3 ? " disabled" : ""}>${label}</button>`,
      )
      .join("")}`;
  page(
    "Components",
    "Buttons",
    "Native <code>&lt;button&gt;</code> elements with one of five variants. One primary per dialog or region, last in the footer.",
    `<div class="two-col">
${card(
  "Variants and states",
  `<div class="matrix" data-raster><span></span><span class="matrix-head">Rest</span><span class="matrix-head">Hover</span><span class="matrix-head">Focus</span><span class="matrix-head">Disabled</span>
${btnRow("Primary", "Create")}${btnRow("Secondary", "Cancel")}${btnRow("Ghost", "Back")}${btnRow("Danger", "Delete")}</div>`,
  [
    "Primary: the one action that finishes the task (Apply, Create project).",
    "Secondary: everything else in a footer. Ghost: low-weight actions in toolbars and section heads.",
    "Danger: destructive confirmations only. A disabled danger button stays red and faded.",
    "Disabled buttons that need a reason stay focusable with <code>aria-disabled</code> and a tooltip.",
  ],
)}
${card(
  "Add buttons, links and sizes",
  `<div class="popup-section-head demo-head"><h3>Inputs</h3><button type="button" class="btn btn-ghost btn-sm popup-add">${ICON.plus}Add record</button><button type="button" class="btn btn-ghost btn-sm popup-add">${ICON.plus}Add input</button></div>
<div class="row gap-top"><button type="button" class="btn btn-link">Open configuration</button><button type="button" class="btn btn-primary btn-sm">Small 24</button><button type="button" class="btn btn-primary">Medium 32</button><button type="button" class="btn btn-primary btn-lg">Large 40</button></div>
<div class="row gap-top"><span class="dialog-buttons demo-footer"><span class="hint">Applies as one undo step</span><button type="button" class="btn btn-secondary">Cancel</button><button type="button" class="btn btn-primary">Apply</button></span></div>`,
  [
    "“Add …” buttons sit in the section head, ghost, in the accent colour, with a plus. Never an empty trailing row to type into.",
    "Labels are verbs in sentence case: Add input, Apply, Create project.",
    "Dialog footers: a hint on the left, actions on the right, primary last.",
  ],
)}
</div>`,
  );

  // ---------------------------------------------------------------- fields
  page(
    "Components",
    "Fields and pickers",
    "Every field has a placeholder that shows the shape of an answer. Never a native <code>&lt;select&gt;</code> or <code>&lt;datalist&gt;</code>: they can’t follow the theme.",
    `<div class="three-col">
${card(
  "Text field",
  `<div class="field-states">
<label>Rest, with placeholder</label>${field("", "e.g. reads")}
<label>Focus</label><span class="popup-field"><input type="text" class="is-focus-input" value="sample_sheet.csv"></span>
<label>Invalid</label><span class="popup-field"><input type="text" class="popup-mono" aria-invalid="true" value="1reads"></span><span class="field-error">Start with a letter or an underscore</span>
<label>Read-only and disabled</label><span class="row nowrap">${field("results/", "", "readonly", false)}<span class="popup-field"><input type="text" disabled value="locked"></span></span>
</div>`,
  [
    "32 px, strong edge, 10 px padding; mono for code.",
    "Errors sit under the field and set <code>aria-invalid</code>.",
  ],
)}
${card(
  "Suggest field",
  `<label class="lbl">Type</label>${suggest("Pa", "Type", "is-focus-input")}
<div class="listbox is-inline demo-list"><div class="option-group">Standard types</div><div class="option is-active"><span class="option-label"><mark>Pa</mark>th</span><span class="option-desc">A file or directory</span></div><div class="option"><span class="option-label">Map</span><span class="option-desc">Keys to values</span></div><div class="option-group">Records in this project</div><div class="option"><span class="option-label">Sample</span><span class="option-desc">main.nf</span></div></div>`,
  [
    "Free text with suggestions: types, stage names, operators, factories. Always accepts what you typed.",
    "Anchored to the field in the top layer; closes when the page scrolls.",
  ],
)}
${card(
  "Select and segmented control",
  `<label class="lbl">Nextflow version</label><button type="button" class="select-trigger" aria-haspopup="listbox" aria-expanded="false"><span class="select-label">26.10</span><span class="select-chevron">${ICON.chevron}</span></button>
<label class="lbl gap">Value mode</label><div class="seg" role="radiogroup"><button type="button" role="radio" aria-checked="false">String</button><button type="button" role="radio" aria-checked="true">File</button><button type="button" role="radio" aria-checked="false">Files</button><button type="button" role="radio" aria-checked="false">Expr</button></div>
<label class="lbl gap">Value</label>${field("*.fq.gz", "e.g. *.fq.gz")}
<div class="notice notice-warning demo-notice">${ICON.warning}<span class="notice-body">Written as plain text: <code>$</code> isn’t replaced. Switch to Expr to insert a value.</span></div>`,
  [
    "Select for a fixed set; segmented control for under five plain choices.",
    "Hints are notes under the field, never blocking.",
  ],
)}
</div>`,
  );

  // ---------------------------------------------------------------- declarations and records
  page(
    "Components",
    "Declarations and records",
    "Inputs, outputs, takes, emits, params and directives are lists of one-line rows. Records are first-class: a block, its fields as rows.",
    `<div class="two-col">
${card(
  "Record input",
  `<div class="popup-section-head demo-head"><h3>Inputs</h3><button type="button" class="btn btn-ghost btn-sm popup-add">${ICON.plus}Add record</button><button type="button" class="btn btn-ghost btn-sm popup-add">${ICON.plus}Add input</button></div>
<div class="decl-row decl-pair"><span class="grip">${ICON.grip}</span><div class="decl-cells"><div class="record-block">
<div class="record-field record-columns record-field-in"><span>Field</span><span>Type</span><span class="record-tag">record</span></div>
<div class="record-fields">
${[
  ["id", "String", false, "The sample name."],
  ["fastq_1", "Path", false, "The first reads file."],
  ["fastq_2", "Path", true, "The second reads file, when paired-end."],
]
  .map(
    ([n, t, opt, d]) =>
      `<div class="record-field record-field-in">${field(String(n), "e.g. reads")}${suggest(String(t))}<label class="popup-check"><input type="checkbox"${opt ? " checked" : ""}>Optional</label><button type="button" class="icon-btn" aria-label="Remove field">${ICON.remove}</button><div class="record-field-description">${field(String(d), "Description (optional)", "", false)}</div></div>`,
  )
  .join("")}
</div><button type="button" class="btn btn-ghost btn-sm popup-add record-add">${ICON.plus}Add field</button></div></div><span class="popup-row-actions"><button type="button" class="icon-btn" aria-label="Remove input">${ICON.remove}</button></span></div>`,
  [
    "Accent left edge and a <code>record</code> tag. Each field: name, type, Optional, and a description written to its <code>@param</code> tag.",
    "Renaming a field renames its uses in the script.",
  ],
)}
${card(
  "One-line rows",
  `<div class="popup-section-head demo-head"><h3>Outputs</h3><button type="button" class="btn btn-ghost btn-sm popup-add">${ICON.plus}Add output</button></div>
${[
  ["html", "*.html"],
  ["zip", "*.zip"],
]
  .map(
    ([n, v]) =>
      `<div class="decl-row decl-pair one-line"><span class="grip">${ICON.grip}</span><div class="decl-cells">${field(n ?? "", "e.g. reads")}${suggest("Path")}${field(v ?? "", "e.g. *.html")}</div><span class="popup-row-actions"><button type="button" class="icon-btn" aria-label="Remove">${ICON.remove}</button></span></div>`,
  )
  .join("")}
<div class="popup-section-head demo-head gap"><h3>Params</h3><button type="button" class="btn btn-ghost btn-sm popup-add">${ICON.plus}Add param</button></div>
<div class="decl-row decl-pair one-line"><span class="grip">${ICON.grip}</span><div class="decl-cells">${field("outdir", "e.g. outdir")}${suggest("String")}${field("", "no default")}</div><span class="popup-row-actions"><button type="button" class="icon-btn" aria-label="Remove">${ICON.remove}</button></span></div>`,
  [
    "One row per declaration: grip, name, type or value, Remove. A description, when there is one, sits on a quiet second line.",
    "Reorder by drag or Alt+Up and Alt+Down. Add appends a row and focuses its name.",
  ],
)}
</div>`,
  );

  // ---------------------------------------------------------------- directives and menus
  page(
    "Components",
    "Directives and lists",
    "Long lists are searchable and grouped, with the useful few first.",
    `<div class="two-col wide-left">
${card(
  "Directive picker",
  `<div class="directive-picker demo-picker"><span class="combobox"><input type="text" placeholder="Search directives" value=""></span><div class="listbox is-inline"><div class="option-group">Common</div>${[
    ["container", "Execute the process script in a container", false],
    [
      "label",
      "Annotate a process with a mnemonic identifier of your choice",
      false,
    ],
    [
      "tag",
      "Associate each task with a custom label in the log and reports",
      true,
    ],
    [
      "conda",
      "Define the process dependencies using the Conda package manager",
      true,
    ],
  ]
    .map(
      ([n, s, added], i) =>
        `<div class="option${i === 0 ? " is-active" : ""}"><span class="option-label"><span class="directive-name">${n}${added ? '<span class="directive-present">added</span>' : ""}</span><span class="directive-summary">${s}</span></span></div>`,
    )
    .join("")}<div class="option-group">All directives</div>${[
    ["accelerator", "Request hardware accelerators"],
  ]
    .map(
      ([n, s]) =>
        `<div class="option"><span class="option-label"><span class="directive-name">${n}</span><span class="directive-summary">${s}</span></span></div>`,
    )
    .join("")}</div></div>`,
  [
    "Anchored to its button; one-line summaries; ones already set are marked.",
    "Common first, from nf-core modules. Resources belong in config.",
  ],
)}
${card(
  "Listbox anatomy",
  `<div class="listbox is-inline demo-list"><div class="option-group">This project</div><div class="option is-active"><span class="option-label">FASTQC</span><span class="option-desc">modules/local/fastqc</span></div><div class="option"><span class="option-label">MULTIQC</span><span class="option-desc">modules/local/multiqc</span></div><div class="option-group">Registry</div><div class="option"><span class="option-label">fastqc</span><span class="option-desc">nf-core 1.2.0</span></div><div class="option" aria-disabled="true"><span class="option-label">fastq_align_bowtie2</span><span class="option-desc">subworkflow</span></div></div>`,
  [
    "28 px options; the active option in the selection tint for keyboard and pointer alike.",
    "Group labels in small caps. Matches are marked, not coloured only.",
    "Keys: arrows, Home and End, type to find, Enter picks, Escape closes and returns focus.",
  ],
)}
</div>`,
  );

  // ---------------------------------------------------------------- canvas
  page(
    "Components",
    "Canvas",
    "Nodes are neutral cards; the kind is a word and a colour in the header strip only, so the graph reads in greyscale.",
    `<div class="canvas-demo">
${placed(20, 24, node("param", "params", "params", "", "input"))}
${placed(20, 176, node("factory", "factory", "channel.fromList", "", "out"))}
${placed(310, 100, node("process", "process", "FASTQC", "record(id, fastq_1, fastq_2)", "out"))}
${placed(330, 214, `<div class="node-wrap pill-wrap"><div class="canvas-node kind-operator is-chain is-pill"><span class="canvas-glyph kind-operator">${svg(GLYPH.operator ?? "")}</span><span class="canvas-pill-prefix">operator</span><span class="canvas-node-title">collect</span></div><span class="handle handle-l"></span><span class="handle handle-r"></span></div>`)}
${placed(600, 24, node("workflow", "workflow", "QC", "reads", "html", " is-workflow"))}
${placed(600, 190, node("output", "output", "reports", "path", "", " is-selected-demo"))}
<svg class="edges" viewBox="0 0 840 290" aria-hidden="true">
${edge([240, 52], [310, 128], "edge-value")}
${edge([240, 204], [310, 128], "edge-queue")}
${edge([530, 128], [600, 52], "edge-queue")}
${edge([240, 204], [330, 229], "edge-queue")}
${edge([490, 229], [600, 218], "edge-selected")}
</svg>
</div>
<div class="three-col gap-top">
${note(["220 px cards; kind word and name in the header strip; ports in two columns.", "Workflows carry an offset edge in their kind colour; operators are pills."])}
${note(["Queue channels: circle handles and solid lines. Value channels: diamonds and dashed lines.", "Edge type shows on hover: <code>Channel&lt;Path&gt; · FASTQC.out</code>."])}
${note(["Selected: 2 px <code>--selection</code> ring and edge. Errors: danger border plus a badge.", "Fit shows the whole graph down to a 50% zoom floor, clear of the toolbars."])}
</div>`,
  );

  // ---------------------------------------------------------------- feedback
  page(
    "Components",
    "Feedback and chrome",
    "Status is a word plus colour, and an icon where it can be. Never colour alone.",
    `<div class="three-col">
${card(
  "Toasts",
  `<div class="toast-stack"><div class="toast" data-tone="success"><span class="toast-text">Included FASTQC as FASTQC_2 and added a call to the entry workflow.</span><button type="button" class="icon-btn" aria-label="Dismiss">${ICON.remove}</button></div>
<div class="toast" data-tone="error"><span class="toast-text">Couldn’t add FASTQC: the workflow file has a syntax error. Nothing was changed.</span><button type="button" class="btn btn-link toast-action">Open code</button></div></div>`,
  [
    "Bottom centre, at most three, never take focus. Every action is also reachable another way.",
    "Say what happened and what to do next.",
  ],
)}
${card(
  "Notices",
  `<div class="notice notice-info demo-notice">${ICON.info}<span class="notice-body">Editing needs a window at least 1024 px wide. You can look, select and export.</span></div>
<div class="notice notice-warning demo-notice">${ICON.warning}<span class="notice-body">This browser may clear these projects when it needs space. Export a backup to keep them safe.</span></div>
<div class="problem-demo">${ICON.error}<span><strong>Error</strong> <code>reads</code> is not defined</span><span class="small mono">main.nf 12:5</span></div>`,
  [
    "Tinted backgrounds use the matching <code>-text</code> token for text.",
    "Problems pair an icon and the word Error or Warning.",
  ],
)}
${card(
  "Badges, tabs, chips, keys",
  `<div class="row"><span class="badge badge-danger">2 errors</span><span class="badge badge-warning">1 warning</span><span class="badge badge-info">Suggestion</span><span class="badge badge-success">Saved</span><span class="badge badge-neutral">typed</span></div>
<div role="tablist" class="popup-tabs demo-subtabs"><button class="subtab" type="button" role="tab" aria-selected="true">Configure</button><button class="subtab" type="button" role="tab" aria-selected="false">Code</button><button class="subtab" type="button" role="tab" aria-selected="false">Docs</button></div>
<div class="row"><span class="chip">nf-schema@2.5.1</span><span class="chip">nf-validation</span><kbd>Ctrl</kbd><kbd>K</kbd></div>`,
  [
    "Status badges pair a count and a word.",
    "Tab strips scroll sideways rather than wrap or overflow.",
  ],
)}
</div>`,
  );

  // ---------------------------------------------------------------- voice
  const said = (dont: string, doIt: string, why: string) =>
    `<tr><td class="dont-cell">${dont}</td><td class="do-cell">${doIt}</td><td class="small">${why}</td></tr>`;
  page(
    "Content",
    "Voice and placeholders",
    "British English, sentence case, no emoji. Use Nextflow’s own words and the user’s names, in mono.",
    `<div class="two-col wide-left"><div>
<table class="said"><thead><tr><th>Not this</th><th>This</th><th>Why</th></tr></thead><tbody>
${said("Error: operation failed", "Couldn’t add FASTQC: the workflow file has a syntax error. Nothing was changed.", "What happened, and that nothing broke")}
${said("Nullable", "Optional", "Name the thing as Nextflow users say it")}
${said("Raw", "Edit in code", "Buttons are verbs")}
${said("Add Input", "Add input", "Sentence case")}
${said("Color, initialize", "Colour, initialise", "British English")}
${said("Success!", "Saved", "Plain status words, no exclamation marks")}
</tbody></table></div>
<div class="side"><h3 class="caps">Placeholders</h3>
<div class="ph-grid">
<span class="small">Name</span>${field("", "e.g. reads")}
<span class="small">Value</span>${field("", "e.g. *.fq.gz")}
<span class="small">Type</span>${suggest("", "Type")}
<span class="small">Optional</span>${field("", "Description (optional)", "", false)}
<span class="small">Default</span>${field("", "no default")}
</div>
${note([
  "A placeholder shows the shape of an answer without looking like one.",
  "A type field says Type: an example type looks like a chosen default.",
  "Placeholders are hints, never the label.",
])}</div></div>`,
  );

  // ---------------------------------------------------------------- do and don't
  const pair = (title: string, dont: string, doIt: string, why: string) =>
    `<div class="pair"><h2>${esc(title)}</h2><div class="pair-grid"><div class="dont"><span class="verdict">Don’t</span>${dont}</div><div class="do"><span class="verdict">Do</span>${doIt}</div></div><p class="small">${why}</p></div>`;
  page(
    "Rules",
    "Do and don’t",
    "The design lint test (<code>apps/web/test/design-lint.test.ts</code>) enforces what it can: defined custom properties, colours and fonts only in <code>tokens.css</code>, no native select or datalist.",
    `<div class="pairs">
${pair("Pickers", `<span class="native-select">Path <span>▾</span></span>`, suggest("Path"), "Native selects ignore the theme and differ per browser. Use Select, Combobox or the suggest field.")}
${pair(
  "Adding rows",
  `<div class="decl-row one-line ghost-row"><div class="decl-cells">${field("", "")}${field("", "")}</div></div>`,
  `<div class="popup-section-head demo-head"><h3>Outputs</h3><button type="button" class="btn btn-ghost btn-sm popup-add">${ICON.plus}Add output</button></div>`,
  "No empty trailing rows to type into: an Add button in the section head.",
)}
${pair("Status", `<span class="dot-only"></span><span class="dot-only warn"></span>`, `<span class="badge badge-danger">2 errors</span><span class="badge badge-warning">1 warning</span>`, "Never colour as the only signal: a word, a count, an icon or a shape too.")}
${pair("Headings in forms", `<h3 class="upper-demo">INPUTS AND OUTPUTS</h3>`, `<h3 class="sentence-demo">Inputs and outputs</h3>`, "Sentence case. Upper case only for small pane section labels.")}
${pair("Colour", `<code class="code-bad">color: #0b7262;</code>`, `<code class="code-good">color: var(--accent);</code>`, "Every colour is a token. Add a token before using a value twice.")}
${pair("Kept as written", `<div class="notice notice-info demo-notice">${ICON.info}<span class="notice-body">This input is kept as written.</span></div>`, `<span class="badge badge-neutral">record</span><span class="small">A real form, with its fields as rows</span>`, "New Nextflow syntax gets a real form, not a fallback.")}
</div>`,
  );

  // ---------------------------------------------------------------- screens
  const screenNotes: Record<string, readonly string[]> = {
    "01-welcome": [
      "Welcome: one hero, three ways to start, the stored projects most recently opened first.",
    ],
    "02-new-project": [
      "New project: route cards of equal height; the chosen card in the accent tint.",
    ],
    "03-builder": [
      "The rail opens each part of the project as a full page; the current one is tinted.",
      "Palette, canvas and details in three columns; nothing spills into a neighbour.",
      "Colour only in node header strips, the selection, the accent actions and status.",
      "The whole graph fits on open, clear of the floating toolbars.",
      "The details pane is quiet: labels, mono values, one line each.",
    ],
    "04-popup-process": [
      "Header: kind badge, name in mono, the file and the process style.",
      "Configure, Code and Docs tabs; title, tabs and footer stay put while the body scrolls.",
      "A record input as a block, its fields as rows with Optional and a description.",
      "Add buttons in the section heads; no empty rows.",
    ],
    "05-popup-type-suggestions": [
      "The type field is a suggest field: free text, with the standard types and the project’s records as suggestions.",
      "The list is anchored to the field and floats above the dialog in the top layer.",
      "The active option is in the selection tint.",
    ],
    "06-popup-directive-picker": [
      "Add directive opens a compact list anchored to the button, not a dialog.",
      "Common first (container, label, tag, conda), then every directive with a one-line summary.",
      "Directives already set are marked “added”.",
    ],
    "07-popup-params": [
      "Params: one line per param with a type and a default.",
    ],
    "08-palette-search": [
      "Palette search: this project first, then the language, then the registry.",
    ],
    "09-split-view": [
      "Split view: graph and code side by side; the selected node’s lines highlighted.",
    ],
    "10-problems-panel": [
      "Problems: grouped by file, severity icon and word, location and rule.",
    ],
    "11-config-form": ["Config page: scope cards with form rows."],
    "12-schema-builder": [
      "Params page: groups as cards, parameters as fixed-column rows.",
    ],
    "13-module-code": ["Code: Monaco themed from the tokens, no ligatures."],
    "14-metro-map": [
      "Metro map page: the drawing, its status in the page bar and the settings in a strip at the foot.",
    ],
    "15-read-only": [
      "Read-only below 1024 px: editing controls removed, not disabled, and a note says why.",
    ],
    "18-samplesheets": [
      "Samplesheets page: the schemas at the left, the columns of the chosen one beside them.",
    ],
    "19-github": [
      "GitHub page: the changed files and the commit form at the left, the chosen file’s diff beside them.",
    ],
    "21-docs-site": [
      "Docs site page in Split: the preview is edited in place, and the code shows the field in use.",
    ],
    "20-settings": [
      "Project settings: one card per subject, the destructive one last.",
    ],
  };
  const KEY: Record<string, "light" | "dark"> = {
    "03-builder": "light",
    "04-popup-process": "dark",
    "05-popup-type-suggestions": "light",
    "06-popup-directive-picker": "dark",
  };
  const names = [
    ...new Set(screens.map((s) => s.replace(/-(light|dark)\.png$/, ""))),
  ].sort();
  const title = (n: string) => {
    const t = n.replace(/^\d+-/, "").replace(/-/g, " ");
    return t.charAt(0).toUpperCase() + t.slice(1);
  };
  let firstScreen = true;
  const screenPage = (lead: string, body: string) => {
    page(
      "Screens",
      firstScreen ? "The app, as it is" : "The app, continued",
      firstScreen ? lead : "",
      body,
      {
        toc: firstScreen,
        cls: "screens-page",
      },
    );
    firstScreen = false;
  };
  const LEAD =
    "Captured from a production build at 1440 by 900 (read-only at 900). Compare new work with these, and recapture them after a visible change.";
  for (const n of names.filter((x) => x in KEY)) {
    const scheme = KEY[n] ?? "light";
    screenPage(
      LEAD,
      `<div class="screen-one"><img src="screens/${n}-${scheme}.png" alt="${esc(title(n))}, ${scheme}"><div class="screen-notes"><h2>${esc(title(n))}</h2><p class="small">${scheme === "dark" ? "Dark" : "Light"} theme</p>${note(screenNotes[n] ?? [])}</div></div>`,
    );
  }
  const rest = names.filter((x) => !(x in KEY));
  for (let i = 0; i < rest.length; i += 2) {
    screenPage(
      LEAD,
      `<div class="screens">${rest
        .slice(i, i + 2)
        .map((n, j) => {
          const scheme = j === 1 ? "dark" : "light";
          return `<figure><img src="screens/${n}-${scheme}.png" alt="${esc(title(n))}, ${scheme}"><figcaption>${esc((screenNotes[n] ?? [n]).join(" "))} <span class="small">${scheme === "dark" ? "Dark" : "Light"}.</span></figcaption></figure>`;
        })
        .join("")}</div>`,
    );
  }

  // ---------------------------------------------------------------- cover (needs the contents)
  pages[coverNo - 1] = `<section class="page cover theme-light" id="p1">
<div class="cover-text"><p class="eyebrow">Design reference</p><h1 class="cover-title">nf-builder</h1>
<p class="cover-lead">How the interface looks, reads and behaves: principles, foundations, components, content and the screens as they are.</p>
<ol class="toc">${contents.map(([t, n]) => `<li><span>${esc(t)}</span><span class="toc-dots"></span><span>${n}</span></li>`).join("")}</ol>
<p class="cover-foot">The rules are in <code>DESIGN.md</code> at the root of the repository; every token is in <code>apps/web/src/tokens.css</code>. This book is generated by <code>pnpm gen:design</code> and its specimens use the app’s own stylesheets.</p></div>
<div class="cover-art"><img class="cover-shot light" src="screens/03-builder-light.png" alt="The builder, light"><img class="cover-shot dark" src="screens/04-popup-process-dark.png" alt="The edit popup, dark"></div>
</section>`;

  return `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>nf-builder style guide</title>
<!-- Generated by \`pnpm gen:design\` (scripts/design-book.ts) from apps/web/src/tokens.css: never edit by hand. -->
${STYLESHEETS.map((s) => `<link rel="stylesheet" href="${cssBase}${s}">`).join("\n")}
<style>
${BOOK_CSS}
</style>
</head>
<body>
${pages.join("\n")}
</body>
</html>
`;
}

const BOOK_CSS = `
@page { size: A4 landscape; margin: 0; }
html, body { height: auto; }
body { background: var(--surface-sunken); margin: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.page { zoom: 1.1; width: calc(297mm / 1.1); height: calc(210mm / 1.1); padding: 11mm 13mm 8mm; display: flex; flex-direction: column; overflow: hidden; position: relative; background: var(--surface); color: var(--text); break-after: page; font-size: var(--text-md); line-height: var(--leading-md); }
@media screen { .page { margin: 24px auto; box-shadow: var(--shadow-3); border-radius: var(--radius-2); } }
@media print { .page { margin: 0; } }
.page.theme-dark { background: var(--bg); }
.page-head { margin-bottom: 7mm; max-width: 210mm; }
.eyebrow { margin: 0 0 4px; font-size: var(--text-xs); font-weight: var(--weight-semibold); letter-spacing: var(--tracking-caps); text-transform: uppercase; color: var(--accent-text); }
.page h1 { margin: 0 0 6px; font-size: 26px; line-height: 32px; font-weight: var(--weight-semibold); letter-spacing: -0.01em; }
.lead { margin: 0; color: var(--text-muted); font-size: 14px; line-height: 22px; }
.page-body { flex: 1; min-height: 0; }
.folio { display: flex; justify-content: space-between; padding-top: 4mm; border-top: 1px solid var(--border); font-size: var(--text-xs); color: var(--text-subtle); }
code, .mono { font-family: var(--font-mono); font-size: 0.92em; font-variant-ligatures: none; }
.caps { margin: 0 0 8px; font-size: var(--text-xs); font-weight: var(--weight-semibold); letter-spacing: var(--tracking-caps); text-transform: uppercase; color: var(--text-muted); }
.small { font-size: var(--text-sm); color: var(--text-subtle); }
.row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.row.bottom { align-items: flex-end; }
.row.nowrap { flex-wrap: nowrap; }
.gap { margin-top: 16px; }
.gap-top { margin-top: 12px; }
.two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 8mm; height: 100%; }
.two-col.wide-left { grid-template-columns: 1.6fr 1fr; }
.three-col { display: grid; grid-template-columns: repeat(3, 1fr); gap: 7mm; }
.side { padding-left: 6mm; border-left: 1px solid var(--border); }
.notes { margin: 0; padding-left: 16px; color: var(--text-muted); font-size: var(--text-sm); line-height: var(--leading-sm); }
.notes li { margin-bottom: 5px; }
.notes li::marker { color: var(--accent); }

/* cover */
.cover { flex-direction: row; gap: 9mm; padding: 13mm; background: var(--surface); }
.cover-text { flex: 0 0 88mm; display: flex; flex-direction: column; }
.cover-title { font-size: 48px !important; line-height: 56px !important; margin: 0 0 10px !important; letter-spacing: -0.02em !important; }
.cover-lead { font-size: 16px; line-height: 24px; color: var(--text-muted); margin: 0 0 7mm; }
.toc { list-style: none; margin: 0; padding: 0; font-size: var(--text-md); }
.toc li { display: flex; gap: 8px; padding: 2px 0; }
.toc-dots { flex: 1; border-bottom: 1px dotted var(--border-strong); transform: translateY(-4px); }
.cover-foot { margin-top: auto; padding-top: 5mm; font-size: var(--text-sm); color: var(--text-subtle); }
.cover-art { flex: 1; position: relative; background: var(--accent-subtle); border-radius: var(--radius-3); overflow: hidden; }
.cover-shot { position: absolute; width: 125mm; border-radius: var(--radius-2); box-shadow: var(--shadow-4); border: 1px solid var(--border); }
.cover-shot.light { left: 8mm; top: 10mm; }
.cover-shot.dark { left: 22mm; top: 68mm; }

/* principles */
.principles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5mm; }
.principle { border: 1px solid var(--border); border-radius: var(--radius-2); padding: 12px 14px; background: var(--surface); display: flex; flex-direction: column; }
.principle h2 { margin: 6px 0 4px; font-size: var(--text-lg); line-height: var(--leading-lg); font-weight: var(--weight-semibold); }
.principle p { margin: 0 0 12px; color: var(--text-muted); font-size: var(--text-sm); line-height: var(--leading-sm); flex: 1; }
.principle-n { width: 22px; height: 22px; border-radius: var(--radius-full); background: var(--accent-subtle); color: var(--accent-text); font-size: var(--text-xs); font-weight: var(--weight-semibold); display: grid; place-items: center; }
.mini { padding: 8px; background: var(--surface-2); border-radius: var(--radius-1); min-height: 52px; }
.mini-surface { width: 24px; height: 24px; border: 1px solid var(--border); border-radius: var(--radius-1); }
.ratio { font-weight: var(--weight-semibold); font-variant-numeric: tabular-nums; }
.ratio small { font-weight: 400; color: var(--text-subtle); }
.mono-sample { padding: 2px 6px; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-1); }
.sel-demo { padding: 4px 8px; border: 2px solid var(--selection); border-radius: var(--radius-2); background: var(--surface); font-size: var(--text-sm); }
.focus-demo { padding: 4px 8px; border: 1px solid var(--border-strong); border-radius: var(--radius-1); box-shadow: var(--focus-ring); background: var(--surface); font-size: var(--text-sm); }
.arrow { color: var(--text-subtle); }

/* colour */
.swatch-grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 5mm; }
.swatch { display: flex; gap: 10px; align-items: flex-start; margin-bottom: 7px; }
.chip-colour { flex: none; width: 30px; height: 30px; border-radius: var(--radius-2); border: 1px solid var(--border); }
.swatch-text { display: flex; flex-direction: column; font-size: var(--text-sm); line-height: 16px; }
.swatch-text code { color: var(--text); }
.swatch-text span { color: var(--text-muted); }
.swatch-value { color: var(--text-subtle) !important; font-family: var(--font-mono); font-size: 11px; }
.kind-stack { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; margin-bottom: 6px; }
.kind-chip { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: var(--radius-1); background: var(--kind-bg); color: var(--kind-fg); border-left: 3px solid var(--kind-edge); font-size: var(--text-xs); font-weight: var(--weight-semibold); letter-spacing: var(--tracking-caps); text-transform: uppercase; }

/* type */
.type-row { display: grid; grid-template-columns: 34mm 1fr 38mm; gap: 12px; align-items: baseline; padding: 9px 0; border-bottom: 1px solid var(--border); }
.type-meta { display: flex; flex-direction: column; font-size: var(--text-xs); color: var(--text-subtle); }
.type-use { font-size: var(--text-sm); color: var(--text-muted); }
.mono-big { font-family: var(--font-mono); font-size: 16px; font-variant-ligatures: none; }
.weights { display: flex; gap: 16px; margin-top: 16px; font-size: 18px; }

/* space */
.space-row { display: grid; grid-template-columns: 24mm auto 1fr; gap: 10px; align-items: center; font-size: var(--text-sm); padding: 2px 0; color: var(--text-muted); }
.space-bar { height: 10px; background: var(--accent); border-radius: 2px; }
.radius-row { gap: 14px; align-items: flex-start; }
.radius-item { display: flex; flex-direction: column; gap: 2px; font-size: var(--text-sm); width: 22mm; }
.radius-box { width: 52px; height: 40px; border: 1px solid var(--border-strong); background: var(--surface-2); margin-bottom: 4px; }
.shadow-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; padding: 12px 14px 30px; margin: -8px 0 -24px; background: var(--surface); }
.shadow-card { padding: 12px; border-radius: var(--radius-2); background: var(--surface); display: flex; flex-direction: column; font-size: var(--text-sm); color: var(--text-muted); }
.btn.is-focus { box-shadow: var(--focus-ring); }
input.is-focus-input { border-color: var(--focus) !important; box-shadow: 0 0 0 1px var(--focus); }

/* specimen cards */
.spec { border: 1px solid var(--border); border-radius: var(--radius-2); padding: 14px 16px; display: flex; flex-direction: column; gap: 12px; min-height: 0; }
.spec > h2 { margin: 0; font-size: var(--text-lg); line-height: var(--leading-lg); font-weight: var(--weight-semibold); }
.spec-body { display: flex; flex-direction: column; gap: 8px; }
.spec .notes { margin-top: auto; padding-top: 10px; border-top: 1px solid var(--border); }
.matrix { background: var(--surface); padding: 6px; margin: -6px; display: grid; grid-template-columns: 22mm repeat(4, auto); gap: 10px 12px; align-items: center; justify-content: start; }
.matrix-head { font-size: var(--text-xs); color: var(--text-subtle); }
.matrix-label { font-size: var(--text-sm); color: var(--text-muted); }
.btn-primary.is-hover { background: var(--accent-hover); }
.btn-secondary.is-hover { border-color: var(--border-hover); background: var(--surface-2); }
.btn-ghost.is-hover { background: var(--surface-sunken); }
.btn-danger.is-hover { filter: brightness(0.92); }
.demo-head { margin: 0; }
.demo-footer { display: flex; align-items: center; gap: 8px; width: 100%; padding: 10px 12px; background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--radius-1); }
.demo-footer .hint { margin-right: auto; font-size: var(--text-sm); color: var(--text-subtle); }
.field-states { display: grid; grid-template-columns: 1fr; gap: 4px; }
.field-states label, .lbl { font-size: var(--text-sm); color: var(--text-muted); margin-top: 4px; display: block; }
.field-states .popup-field input, .spec-body > .popup-field input, .ph-grid input { width: 100%; }
.field-error { font-size: var(--text-sm); color: var(--danger-text); }
.demo-list { position: static !important; display: block; border: 1px solid var(--border); border-radius: var(--radius-2); box-shadow: var(--shadow-3); background: var(--surface); max-height: none; }
.demo-notice { display: flex; gap: 8px; align-items: flex-start; }
.select-like { cursor: default; }
.suggest-field { width: 100%; }
.demo-picker { position: static !important; display: block !important; width: 100%; max-height: none; border: 1px solid var(--border); border-radius: var(--radius-2); box-shadow: var(--shadow-3); background: var(--surface); padding: 6px; }
.demo-picker .listbox, .demo-picker { max-height: none !important; overflow: visible; }
.one-line .decl-cells { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; }
.decl-row { margin-top: 6px; }

/* canvas */
.canvas-demo { position: relative; width: 840px; height: 290px; margin: 0 auto; background-color: var(--canvas-bg); background-image: radial-gradient(var(--canvas-dot) 1px, transparent 1px); background-size: 16px 16px; border: 1px solid var(--border); border-radius: var(--radius-2); }
.placed { position: absolute; z-index: 1; }
.node-wrap { position: relative; width: 220px; }
.node-wrap .canvas-node { height: 56px; }
.pill-wrap { width: 160px; }
.pill-wrap .canvas-node.is-pill { height: 30px; }
.handle { position: absolute; top: 50%; width: 9px; height: 9px; margin-top: -4.5px; border-radius: 50%; background: var(--surface); border: 2px solid var(--edge); z-index: 2; }
.handle-l { left: -5px; }
.handle-r { right: -5px; }
.handle.is-value { border-radius: 1px; transform: rotate(45deg); border-color: var(--edge-value); }
.edges { position: absolute; inset: 0; width: 100%; height: 100%; }
.edges path { fill: none; stroke-width: 1.5; }
.edge-queue { stroke: var(--edge); }
.edge-value { stroke: var(--edge-value); stroke-dasharray: 5 4; }
.edge-selected { stroke: var(--selection); stroke-width: 2.5 !important; }
.is-selected-demo { box-shadow: 0 0 0 2px var(--selection); }

/* feedback */
.toast-stack { display: flex; flex-direction: column; gap: 8px; }
.toast-stack .toast { position: static; width: 100%; max-width: none; }
.problem-demo { display: grid; grid-template-columns: auto 1fr auto; gap: 8px; align-items: center; padding: 6px 8px; border-radius: var(--radius-1); background: var(--surface-2); color: var(--danger); font-size: var(--text-sm); }
.problem-demo span:not(.small) { color: var(--text); }
.demo-tabs, .demo-subtabs { position: static; }
kbd { font-family: var(--font-mono); font-size: 11px; padding: 1px 5px; border: 1px solid var(--border-strong); border-bottom-width: 2px; border-radius: var(--radius-1); background: var(--surface); }

/* voice */
.said { width: 100%; border-collapse: collapse; font-size: var(--text-sm); }
.said th { text-align: left; font-size: var(--text-xs); color: var(--text-subtle); font-weight: var(--weight-semibold); text-transform: uppercase; letter-spacing: var(--tracking-caps); padding: 6px 8px; border-bottom: 1px solid var(--border-strong); }
.said td { padding: 9px 8px; border-bottom: 1px solid var(--border); vertical-align: top; }
.dont-cell { color: var(--danger-text); text-decoration: line-through; text-decoration-color: var(--danger); }
.do-cell { color: var(--success-text); }
.ph-grid { display: grid; grid-template-columns: 22mm 1fr; gap: 8px 10px; align-items: center; margin-bottom: 14px; }

/* do and don't */
.pairs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6mm 7mm; }
.pair h2 { margin: 0 0 6px; font-size: var(--text-md); font-weight: var(--weight-semibold); }
.pair-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.pair .do, .pair .dont { min-height: 70px; padding: 26px 10px 10px; border-radius: var(--radius-1); position: relative; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; background: var(--surface-2); }
.pair .dont { border-top: 3px solid var(--danger); }
.pair .do { border-top: 3px solid var(--success); }
.verdict { position: absolute; top: 6px; left: 10px; font-size: var(--text-xs); font-weight: var(--weight-semibold); text-transform: uppercase; letter-spacing: var(--tracking-caps); }
.dont .verdict { color: var(--danger-text); }
.do .verdict { color: var(--success-text); }
.pair p { margin: 6px 0 0; }
.native-select { display: inline-flex; gap: 20px; padding: 2px 6px; border: 1px solid var(--text-subtle); border-radius: 2px; background: var(--surface); font-family: system-ui, sans-serif; font-size: 13px; }
.ghost-row { width: 100%; margin: 0; }
.ghost-row .decl-cells { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.ghost-row input { width: 100%; }
.dot-only { width: 10px; height: 10px; border-radius: 50%; background: var(--danger); }
.dot-only.warn { background: var(--warning); }
.upper-demo, .sentence-demo { margin: 0; font-size: var(--text-md); font-weight: var(--weight-semibold); }
.code-bad, .code-good { font-size: 11px; white-space: nowrap; }

/* screens */
.screen-one { display: grid; grid-template-columns: 1fr 52mm; gap: 7mm; align-items: start; height: 100%; }
.screen-one img { width: 100%; max-height: 100%; object-fit: contain; object-position: top left; border: 1px solid var(--border); border-radius: var(--radius-2); box-shadow: var(--shadow-2); }
.screen-notes h2 { margin: 0; font-size: var(--text-lg); font-weight: var(--weight-semibold); }
.screen-notes p { margin: 2px 0 12px; }
.screen-notes .notes { font-size: var(--text-md); line-height: var(--leading-md); }
.screens { display: grid; grid-template-columns: 1fr 1fr; gap: 7mm; }
.screens figure { margin: 0; }
.screens img { width: 100%; border: 1px solid var(--border); border-radius: var(--radius-2); box-shadow: var(--shadow-2); display: block; }
.screens figcaption { margin-top: 8px; font-size: var(--text-sm); color: var(--text-muted); }
`;
