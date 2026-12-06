import type {
  ConfigRow,
  ConfigView,
  OptionRow,
  ScopeCard,
  SelectorCard,
} from "@nf-builder/engine";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  ConfigEditorView,
  READ_ONLY_BANNER,
} from "../src/config/config-editor";

const range = {
  start: 0,
  end: 0,
  line: 1,
  column: 1,
  endLine: 1,
  endColumn: 1,
};
const opt = (label: string, over: Partial<OptionRow> = {}): OptionRow => ({
  kind: "option",
  key: `row:${label}`,
  option: ["process", label],
  label,
  class: "option",
  types: ["String"],
  valueKind: "string",
  value: { kind: "string", value: "x" },
  code: null,
  occurrences: 1,
  range,
  nameRange: range,
  diagnostics: [],
  ...over,
});
const card = (scope: string, over: Partial<ScopeCard> = {}): ScopeCard => ({
  key: `scope:/:${scope}`,
  scope,
  known: true,
  form: "generic",
  pinned: [],
  rows: [],
  selectors: [],
  profiles: [],
  plugins: [],
  range,
  ...over,
});
const sel = (
  written: string,
  count: number | null,
  over: Partial<SelectorCard> = {},
): SelectorCard => ({
  key: `sel:${written}`,
  selector: { kind: "withLabel", pattern: written },
  written: `withLabel: ${written}`,
  range,
  rows: [],
  match: { count, processes: [], note: null },
  ...over,
});
const viewOf = (
  items: ConfigView["items"],
  over: Partial<ConfigView> = {},
): ConfigView => ({
  path: "nextflow.config",
  status: "modelled",
  editable: true,
  context: { profile: null, selector: null },
  items,
  ...over,
});
const html = (
  view: ConfigView,
  over: Partial<Parameters<typeof ConfigEditorView>[0]> = {},
) =>
  renderToStaticMarkup(
    <ConfigEditorView
      view={view}
      toggled={[]}
      selected={null}
      onSelect={() => undefined}
      onToggle={() => undefined}
      onOpen={() => undefined}
      {...over}
    />,
  );

describe("F-601 config editor", () => {
  it("F-601 FI-01: each top-level scope is a collapsible card in source order", () => {
    const out = html(
      viewOf([
        { kind: "scope", card: card("manifest") },
        { kind: "scope", card: card("process") },
        { kind: "scope", card: card("docker") },
      ]),
    );
    const names = [
      ...out.matchAll(/<h3[^>]*><button[^>]*>(?:<svg.*?<\/svg>)?([^<]+)</g),
    ].map((m) => m[1]);
    expect(names).toEqual(["manifest", "process", "docker"]);
    expect(out).toContain('aria-expanded="true"');
    const closed = html(viewOf([{ kind: "scope", card: card("process") }]), {
      toggled: ["scope:/:process"],
    });
    expect(closed).toContain('aria-expanded="false"');
  });

  it("F-601 FI-02 F-318: cards show the options that are set; pinned names that aren't set are not drawn", () => {
    const out = html(
      viewOf([
        {
          kind: "scope",
          card: card("process", {
            form: "process",
            pinned: ["cpus", "memory"],
            rows: [
              opt("memory", {
                value: { kind: "memory", amount: 8, unit: "GB" },
                valueKind: "memory",
              }),
            ],
          }),
        },
        {
          kind: "scope",
          card: card("wave", { rows: [opt("strategy")] }),
        },
      ]),
    );
    expect(out).not.toContain('data-option="cpus"');
    expect(out).not.toContain("is-unset");
    expect(out).toContain("8.GB");
    expect(out).toContain('data-option="strategy"');
  });

  it("F-601 FI-02 F-318: set rows keep their source order, pinned or not", () => {
    const out = html(
      viewOf([
        {
          kind: "scope",
          card: card("process", {
            form: "process",
            pinned: ["cpus", "memory", "time"],
            rows: [opt("ext"), opt("time"), opt("cpus")],
          }),
        },
      ]),
    );
    const order = [...out.matchAll(/data-option="([^"]+)"/g)].map((m) => m[1]);
    expect(order).toEqual(["ext", "time", "cpus"]);
  });

  it("F-601 FI-03 QA-12: an unknown option shows Unknown option with the glyph and its value as code", () => {
    const out = html(
      viewOf([
        {
          kind: "scope",
          card: card("process", {
            rows: [
              opt("memmory", {
                class: "unknown",
                value: null,
                code: "'4 GB'",
                valueKind: "code",
              }),
            ],
          }),
        },
      ]),
    );
    expect(out).toContain("Unknown option");
    expect(out).toContain("▲");
    expect(out).toContain("&#x27;4 GB&#x27;");
  });

  it("F-601 FI-06: selector cards read used by 1 process, used by no process or Can't evaluate this pattern", () => {
    const out = html(
      viewOf([
        {
          kind: "scope",
          card: card("process", {
            form: "process",
            selectors: [sel("a", 1), sel("b", 0), sel("c", null), sel("d", 3)],
          }),
        },
      ]),
    );
    expect(out).toContain("used by 1 process<");
    expect(out).toContain("used by no process");
    expect(out).toContain("Can&#x27;t evaluate this pattern");
    expect(out).toContain("used by 3 processes");
    expect(out).toContain("withLabel: a");
  });

  it("F-601 FI-06: a process card with more than 20 selectors shows each collapsed to its summary line", () => {
    const many = Array.from({ length: 21 }, (_, i) =>
      sel(`l${i}`, 1, { rows: [opt("memory")] }),
    );
    const out = html(
      viewOf([
        {
          kind: "scope",
          card: card("process", { form: "process", selectors: many }),
        },
      ]),
    );
    expect(out).toContain("withLabel: l0");
    expect(out).not.toContain('data-option="memory"');
    const open = html(
      viewOf([
        {
          kind: "scope",
          card: card("process", { form: "process", selectors: many }),
        },
      ]),
      { toggled: ["sel:l0"] },
    );
    expect(open).toContain('data-option="memory"');
    const few = html(
      viewOf([
        {
          kind: "scope",
          card: card("process", {
            form: "process",
            selectors: many.slice(0, 20),
          }),
        },
      ]),
    );
    expect(few).toContain('data-option="memory"');
  });

  it("F-601 FI-05: an include row links its file; a missing one says why; an external one doesn't link", () => {
    const rows: ConfigRow[] = [
      {
        kind: "include",
        key: "include:1",
        range,
        source: "'conf/extra.config'",
        target: { kind: "file", path: "conf/extra.config" },
      },
      {
        kind: "include",
        key: "include:2",
        range,
        source: "'nope.config'",
        target: { kind: "missing", message: "nope.config doesn't exist" },
      },
      {
        kind: "include",
        key: "include:3",
        range,
        source: "params.cfg",
        target: { kind: "external" },
      },
    ];
    const out = html(viewOf(rows as unknown as ConfigView["items"]));
    expect(out).toContain("Open conf/extra.config");
    expect(out).toContain("nope.config doesn&#x27;t exist");
    expect(out).toContain("External source, not checked");
    expect(out.match(/Open /g)).toHaveLength(1);
  });

  it("F-601: a view that isn't editable shows the banner; the rows are read-only either way for now", () => {
    const banner = html(
      viewOf(
        [{ kind: "scope", card: card("process", { rows: [opt("cpus")] }) }],
        {
          editable: false,
        },
      ),
    );
    expect(banner).toContain(READ_ONLY_BANNER);
    expect(READ_ONLY_BANNER).toBe(
      "This file has errors. Fix them in Code; the form is read-only until then.",
    );
    expect(
      html(viewOf([{ kind: "scope", card: card("process") }])),
    ).not.toContain(READ_ONLY_BANNER);
  });

  it("F-601 FI-01: profiles hold nested cards, and plugins list their ids", () => {
    const out = html(
      viewOf([
        {
          kind: "scope",
          card: card("profiles", {
            form: "profiles",
            profiles: [
              {
                key: "profile:/:test",
                name: "test",
                range,
                items: [
                  {
                    kind: "scope",
                    card: card("docker", { key: "scope:/test:docker" }),
                  },
                ],
              },
            ],
          }),
        },
        {
          kind: "scope",
          card: card("plugins", {
            form: "plugins",
            plugins: [
              {
                key: "plugin:1",
                id: "nf-schema@2.5.1",
                name: "nf-schema",
                version: "2.5.1",
                range,
              },
            ],
          }),
        },
      ]),
    );
    expect(out).toContain("test");
    expect(out).toContain("docker");
    expect(out).toContain("nf-schema");
    expect(out).toContain("2.5.1");
  });
});

const schemaNode = (name: string, kind: "scope" | "option" = "scope") => ({
  kind,
  name,
  path: [name],
  description: "",
  docsUrl: null,
  types: [],
  valueKind: null,
  children: [],
});
const editing = (
  over: Partial<
    NonNullable<Parameters<typeof ConfigEditorView>[0]["edit"]>
  > = {},
): NonNullable<Parameters<typeof ConfigEditorView>[0]["edit"]> => ({
  editable: true,
  schema: {
    version: "26.10",
    pluginsKey: "",
    forms: { scopes: [], maps: {} },
    scopes: [schemaNode("process"), schemaNode("docker")],
  },
  pending: [],
  onSet: async () => undefined,
  onRemove: async () => undefined,
  onRemovePlugin: async () => undefined,
  onDiscard: () => undefined,
  onEditInCode: () => undefined,
  ask: () => undefined,
  ...over,
});

describe("F-318 config cards", () => {
  it("F-318 FI-02: a manifest card shows only set options and Add option…", () => {
    const out = html(
      viewOf([
        {
          kind: "scope",
          card: card("manifest", {
            form: "generic",
            pinned: ["name", "version", "description"],
            rows: [opt("name")],
          }),
        },
      ]),
      {
        edit: editing({
          schema: {
            version: "26.10",
            pluginsKey: "",
            forms: { scopes: [], maps: {} },
            scopes: [schemaNode("manifest")],
          },
        }),
      },
    );
    expect(out.match(/data-option="/g)).toHaveLength(1);
    expect(out).toContain('data-option="name"');
    expect(out).not.toContain("is-unset");
    expect(out).toContain("Add option…");
  });

  it("F-318 FI-02: a set pinned option has Remove", () => {
    const out = html(
      viewOf([
        {
          kind: "scope",
          card: card("process", {
            form: "process",
            pinned: ["cpus"],
            rows: [
              opt("cpus", {
                value: { kind: "integer", value: 2 },
                valueKind: "integer",
              }),
            ],
          }),
        },
      ]),
      { edit: editing() },
    );
    expect(out).toContain('aria-label="Remove process.cpus"');
  });

  it("F-318 FI-02: a card with nothing set says No options set", () => {
    const out = html(viewOf([{ kind: "scope", card: card("manifest") }]), {
      edit: editing(),
    });
    expect(out).toContain("No options set");
  });
});

describe("F-601 config editor editing", () => {
  it("F-601 FI-03: an editable form offers Add scope, and each card its own Add button", () => {
    const out = html(
      viewOf([
        {
          kind: "scope",
          card: card("process", { form: "process", pinned: ["cpus"] }),
        },
        { kind: "scope", card: card("docker") },
        { kind: "scope", card: card("profiles", { form: "profiles" }) },
        { kind: "scope", card: card("plugins", { form: "plugins" }) },
        { kind: "scope", card: card("params", { form: "params" }) },
      ]),
      { edit: editing() },
    );
    for (const label of [
      "Add scope…",
      "Add selector…",
      "Add profile…",
      "Add plugin…",
      "Add parameter…",
    ])
      expect(out, label).toContain(label);
    expect(out.match(/Add option…/g)).toHaveLength(2);
    expect(out).not.toMatch(
      /<button[^>]*disabled=""[^>]*>(?:<svg.*?<\/svg>)?Add scope…/,
    );
  });

  it("F-601 FI-02: a file with errors keeps every field and button disabled", () => {
    const out = html(
      viewOf(
        [
          {
            kind: "scope",
            card: card("process", {
              form: "process",
              pinned: ["cpus"],
              rows: [opt("memory")],
            }),
          },
        ],
        { editable: false },
      ),
      { edit: editing() },
    );
    // an add button is a plus icon, then the label
    const add = (label: string) =>
      new RegExp(`<button[^>]*disabled=""[^>]*>(?:<svg.*?</svg>)?${label}`);
    expect(out).toMatch(add("Add scope…"));
    expect(out).toMatch(add("Add selector…"));
    expect(out).not.toContain("Remove");
    for (const input of out.match(/<input[^>]*config-row-value[^>]*>/g) ?? [])
      expect(input).toContain("disabled");
  });

  it("F-601: a dynamic value is read-only code with Edit in code and Set a value; an unknown option has Remove but no Set a value", () => {
    const out = html(
      viewOf([
        {
          kind: "scope",
          card: card("process", {
            rows: [
              opt("memory", {
                value: null,
                code: "{ 2.GB * task.attempt }",
                valueKind: "memory",
              }),
              opt("memmory", {
                class: "unknown",
                value: null,
                code: "'4 GB'",
                valueKind: "string",
              }),
            ],
          }),
        },
      ]),
      { edit: editing() },
    );
    expect(out).toContain("{ 2.GB * task.attempt }");
    expect(out.match(/Edit in code/g)).toHaveLength(2);
    expect(out.match(/Set a value/g)).toHaveLength(1);
    expect(out).toContain('aria-label="Remove process.memmory"');
    expect(out).toContain('aria-label="Remove process.memory"');
  });

  it("F-601 FI-02: pending rows show under their card, with a Discard button", () => {
    const out = html(viewOf([{ kind: "scope", card: card("docker") }]), {
      edit: editing({
        pending: [
          {
            key: "pending:::docker.enabled",
            context: { profile: null, selector: null },
            option: ["docker", "enabled"],
            valueKind: "boolean",
          },
        ],
      }),
    });
    expect(out).toContain('data-option="enabled"');
    expect(out).toContain('aria-label="Discard docker.enabled"');
    expect(out).toContain('role="combobox"');
  });

  it("F-601 FI-02 QA-12: an applied edit and a refusal show in a status line", () => {
    const out = html(viewOf([]), { notice: "Set process.memory" });
    expect(out).toMatch(/<p[^>]*role="status"[^>]*>Set process.memory</);
  });
});

describe("F-715 config form on form rows", () => {
  const plain = (over: Partial<OptionRow> = {}) =>
    opt("cpus", {
      value: { kind: "integer", value: 2 },
      valueKind: "integer",
      ...over,
    });
  const view = (rows: ConfigRow[]) =>
    viewOf([
      {
        kind: "scope",
        card: card("process", { form: "process", pinned: ["cpus"], rows }),
      },
    ]);

  it("F-715 step 5 FI-01 FI-02: option rows are form rows with a mono label and a × named Remove <option>; a card keeps collapsing with a chevron", () => {
    const out = html(view([plain()]), { edit: editing() });
    expect(out).toMatch(
      /<li class="config-row"[^>]*data-option="cpus"[^>]*><div class="form-row">/,
    );
    expect(out).toContain('<code class="config-row-label">cpus</code>');
    expect(out).toMatch(
      /<button[^>]*class="icon-btn icon-btn-sm"[^>]*aria-label="Remove process.cpus"[^>]*><svg/,
    );
    // the toggle is a chevron then the title, in the card head
    expect(out).toMatch(
      /<div class="config-card-head"><h3 class="config-card-title"><button[^>]*aria-expanded="true"><svg[^>]*><path[^>]*><\/path><\/svg>process<\/button>/,
    );
    expect(out).not.toContain("▾");
  });

  it("F-715 step 5 FI-02: Add scope…, Add option… and the other add buttons are ghost .btn-add buttons with a plus, in the toolbar and in the card head", () => {
    const out = html(
      viewOf([
        {
          kind: "scope",
          card: card("process", { form: "process", pinned: ["cpus"] }),
        },
        { kind: "scope", card: card("plugins", { form: "plugins" }) },
      ]),
      { edit: editing() },
    );
    const buttons = out.match(/<button[^>]*btn-add[^>]*>.*?<\/button>/g) ?? [];
    expect(buttons.length).toBeGreaterThanOrEqual(4);
    for (const b of buttons) {
      expect(b).toContain("btn btn-ghost btn-sm btn-add config-add");
      expect(b).toContain("<svg");
    }
    const toolbar = out.slice(
      out.indexOf('class="config-toolbar"'),
      out.indexOf('class="config-notice"'),
    );
    expect(toolbar).toContain("Add scope…");
    // every other add button is inside a card head, not its body
    const body = out.match(/<div class="config-card-body">.*?<\/div>/g) ?? [];
    for (const b of body) expect(b).not.toContain("btn-add");
    expect(out).toMatch(
      /<div class="config-card-head">.*?<span class="config-card-actions">.*?Add option….*?<\/span>/,
    );
  });

  it("F-715 step 5: plugin rows and pending rows use × icon buttons named Remove plugin <id> and Discard <option>", () => {
    const out = html(
      viewOf([
        {
          kind: "scope",
          card: card("plugins", {
            form: "plugins",
            plugins: [
              {
                key: "plugin:1",
                id: "nf-schema@2.5.1",
                name: "nf-schema",
                version: "2.5.1",
                range,
              },
            ],
          }),
        },
        { kind: "scope", card: card("docker") },
      ]),
      {
        edit: editing({
          pending: [
            {
              key: "pending:::docker.enabled",
              context: { profile: null, selector: null },
              option: ["docker", "enabled"],
              valueKind: "boolean",
            },
          ],
        }),
      },
    );
    for (const name of [
      "Remove plugin nf-schema@2.5.1",
      "Discard docker.enabled",
    ])
      expect(out).toMatch(
        new RegExp(`<button[^>]*aria-label="${name}"[^>]*><svg`),
      );
    expect(out).not.toContain(">Remove<");
    expect(out).not.toContain(">Discard<");
  });
});
