import type {
  Diagnostic,
  NodeDetails,
  NodeView,
  Projection,
  WorkflowSummary,
} from "@nf-builder/engine";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { DetailsContent } from "../src/canvas/canvas-store";
import { DetailsHeaderView } from "../src/details/details-header";
import {
  ChangesDetailsView,
  DetailsBody,
  diagnosticsAt,
} from "../src/details/details-pane";
import { DiagnosticList } from "../src/details/diagnostic-list";
import { NodeDetailsView } from "../src/details/node-details";
import { readable } from "../src/details/port-list";
import { SchemaDetailsView } from "../src/details/schema-details";
import { ScriptPreview } from "../src/details/script-preview";
import { WorkflowSummaryView } from "../src/details/workflow-summary";

const range = {
  start: 0,
  end: 1,
  line: 1,
  column: 1,
  endLine: 1,
  endColumn: 2,
};

const summaryOf = (coverage: WorkflowSummary["coverage"]): WorkflowSummary => ({
  name: "WF",
  path: "main.nf",
  entry: false,
  typed: false,
  takes: [],
  emits: [],
  params: [],
  outputs: [],
  calls: [],
  modules: [],
  coverage,
});

// finds the first <button> element in a React element tree without rendering it
type Tree = {
  props?: { children?: unknown; onClick?: () => void };
  type?: unknown;
};
function findButton(node: unknown): { props: { onClick: () => void } } {
  const found = search(node);
  if (found === null) throw new Error("no button");
  return found as { props: { onClick: () => void } };
}
function search(node: unknown): Tree | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = search(child);
      if (hit) return hit;
    }
    return null;
  }
  if (typeof node !== "object" || node === null) return null;
  const el = node as Tree;
  if (el.type === "button") return el;
  return search(el.props?.children);
}

const view: NodeView = {
  id: "main.nf#/trimmed",
  appearance: "process",
  origin: "local module",
  kind: "call",
  name: "TRIM",
  kindLabel: "Typed process",
  module: null,
  path: "modules/local/trim/main.nf",
  line: null,
  inputs: [
    {
      id: "names",
      label: "names",
      type: "Channel<String>",
      connections: [
        { direction: "from", node: "n", text: "from ch_names" },
        { direction: "from", node: "m", text: "from MIX.out" },
      ],
      unconnected: null,
      argumentType: null,
    },
    {
      id: "greeting",
      label: "greeting",
      type: null,
      connections: [],
      unconnected: "inline",
      argumentType: "String",
    },
    {
      id: "extra",
      label: "extra",
      type: "Path",
      connections: [],
      unconnected: "not-connected",
      argumentType: null,
    },
  ],
  outputs: [
    {
      id: "out",
      label: "out",
      type: "Channel<String>",
      connections: [{ direction: "to", node: "o", text: "to output" }],
      unconnected: null,
      argumentType: null,
    },
    {
      id: "unused",
      label: "unused",
      type: null,
      connections: [],
      unconnected: "unused",
      argumentType: null,
    },
  ],
};

const diagnostic = (
  severity: Diagnostic["severity"],
  message: string,
): Diagnostic => ({
  path: "main.nf",
  range,
  severity,
  message,
  code: "x",
});

const details: NodeDetails = {
  node: view.id,
  declaration: {
    path: "modules/local/trim/main.nf",
    line: 12,
    description: "Trims each name.",
    ports: {
      inputs: { names: "The names to trim" },
      outputs: { out: "The trimmed names" },
    },
    directives: [
      { name: "tag", value: "name" },
      { name: "cpus", value: "2" },
    ],
    topics: [{ name: "versions", value: "tuple(task.process, 'x')" }],
    operators: [],
    preview: { title: "Script", text: "echo hi\necho there", truncated: true },
  },
  diagnostics: [diagnostic("suggestion", "Use the typed form")],
};

const ready: DetailsContent = {
  status: "ready",
  node: view.id,
  revision: 1,
  details,
};

const html = (content: DetailsContent, v: NodeView = view) =>
  renderToStaticMarkup(<NodeDetailsView view={v} details={content} />);

// the header's icon buttons, by their data-action
const headerButton = (markup: string, action: string) =>
  new RegExp(`<button[^>]*data-action="${action}"[^>]*>`).exec(markup)?.[0];
const disabled = (tag: string | undefined) => tag?.includes('disabled=""');

describe("F-206 details pane", () => {
  it("F-206 UX-30: node details show name, kind, file, description, inputs and outputs with types and connections, directives, topics, script preview and problems", () => {
    const out = html(ready);
    for (const text of [
      "TRIM",
      "Typed process",
      "modules/local/trim/main.nf:12",
      "Trims each name.",
      "Channel&lt;String&gt;",
      "from ch_names",
      "from MIX.out",
      "to output",
      "Unknown type",
      "Inline argument",
      "String",
      "Not connected",
      "Not used",
      "tag",
      "cpus",
      "versions",
      "echo hi",
      "Use the typed form",
    ])
      expect(out).toContain(text);
    for (const heading of ["Inputs", "Outputs", "Topics", "Script", "Problems"])
      expect(out).toMatch(new RegExp(`<h4[^>]*>${heading}</h4>`));
    expect(out).toContain("Showing the first lines only");
  });

  it("F-713 UX-30 ADR-0103: the head is a large kind badge, the mono name, and the kind with its origin; File and the directives are one dl in source order", () => {
    const out = html(ready);
    expect(out).toContain("kind-badge-lg");
    expect(out).toContain("kind-process");
    expect(out).toContain(
      '<p class="details-subtitle">Typed process · local module</p>',
    );
    const dl = /<dl class="details-dl">(.*?)<\/dl>/.exec(out)?.[1] ?? "";
    expect([...dl.matchAll(/<dt>(.*?)<\/dt>/g)].map((m) => m[1])).toEqual([
      "File",
      "tag",
      "cpus",
    ]);
    expect(dl).toContain(
      '<dd class="details-file">modules/local/trim/main.nf:12</dd>',
    );
    expect(out.indexOf("details-description")).toBeLessThan(
      out.indexOf("details-dl"),
    );
    expect(html(ready, { ...view, origin: null })).toContain(
      '<p class="details-subtitle">Typed process</p>',
    );
  });

  it("F-713 UX-30 ADR-0103: a port card has its connections before its description, and the status line says Valid for Nextflow 26.10 or counts problems; the list shows only with problems", () => {
    const out = html(ready);
    const card =
      /<li class="details-port">(.*?)<\/li><li class="details-port">/.exec(
        out,
      )?.[1] ?? "";
    expect(card.indexOf("details-connections")).toBeLessThan(
      card.indexOf("details-port-description"),
    );
    // a suggestion is not a problem
    expect(out).toMatch(
      /<p class="details-status" data-valid="true"><svg[^>]*>.*?<\/svg>Valid for Nextflow 26\.10<\/p>/,
    );
    const clean: DetailsContent = {
      ...ready,
      details: { ...details, diagnostics: [] },
    };
    expect(html(clean)).not.toContain(">Problems</h4>");
    expect(html(clean)).toContain("Valid for Nextflow 26.10");
    const broken: DetailsContent = {
      ...ready,
      details: {
        ...details,
        diagnostics: [diagnostic("error", "a"), diagnostic("warning", "b")],
      },
    };
    expect(html(broken)).toContain(
      '<p class="details-status" data-valid="false">2 problems</p>',
    );
    expect(html(broken)).toContain(">Problems</h4>");
    expect(html({ status: "loading", node: view.id })).not.toContain(
      "details-status",
    );
  });

  it("F-713 UX-30 ADR-0106: a script's ${...} interpolations are marked in the type colour and the rest stays plain text", () => {
    const out = renderToStaticMarkup(
      <ScriptPreview
        text={"fastqc --cores ${task.cpus} ${sample.name}\necho <hi>"}
      />,
    );
    expect(out).toBe(
      '<pre class="details-preview">fastqc --cores <span class="tk-t">${task.cpus}</span> <span class="tk-t">${sample.name}</span>\necho &lt;hi&gt;</pre>',
    );
  });

  it("F-713 UX-46 ADR-0106: a full stop before the next tuple component's name reads as a space, not a semicolon", () => {
    expect(
      readable("`id`: The sample name.; `fastq_1`: The first reads file."),
    ).toBe("`id`: The sample name. `fastq_1`: The first reads file.");
    // nf-docs' own join is kept where the description doesn't end a sentence
    expect(readable("`meta`: the sample id; `label`: the sample label")).toBe(
      "`meta`: the sample id; `label`: the sample label",
    );
  });

  it("F-713 UX-30 UX-46 ADR-0106: backtick spans in a port description render as <code>, with no other Markdown", () => {
    const withCode: DetailsContent = {
      ...ready,
      details: {
        ...details,
        declaration: {
          ...details.declaration,
          ports: {
            ...details.declaration.ports,
            inputs: { names: "`id`: The *sample* name." },
          },
        },
      },
    } as DetailsContent;
    const out = html(withCode);
    expect(out).toContain(
      '<p class="details-port-description"><code>id</code>: The *sample* name.</p>',
    );
    expect(out).not.toContain("`");
  });

  it("F-311 UX-46: a port's description is shown next to the port, in its own element, and ports without one have none", () => {
    const shown = html(ready);
    expect(shown).toContain(
      '<p class="details-port-description">The names to trim</p>',
    );
    expect(shown).toContain(
      '<p class="details-port-description">The trimmed names</p>',
    );
    expect(shown.match(/details-port-description/g)).toHaveLength(2);
    const none = html({
      ...ready,
      details: {
        ...details,
        declaration: {
          ...details.declaration,
          ports: { inputs: {}, outputs: {} },
        },
      },
    });
    expect(none).not.toContain("details-port-description");
  });

  it('F-206 UX-30: sections with nothing to show are omitted; "Loading details…" until the worker answers', () => {
    const loading = html({ status: "loading", node: view.id });
    expect(loading).toContain("Loading details…");
    expect(loading).toContain("Typed process");
    expect(loading).toContain("from ch_names");
    expect(loading).not.toContain("Problems");
    const bare = html({
      ...ready,
      details: {
        ...details,
        declaration: {
          ...details.declaration,
          description: null,
          ports: { inputs: {}, outputs: {} },
          directives: [],
          topics: [],
          preview: null,
        },
      },
    });
    for (const heading of ["Directives", "Topics", "Script", "Operators"])
      expect(bare).not.toContain(`>${heading}</h4>`);
    expect(bare).not.toContain("Loading details…");
    const unavailable = html({
      status: "unavailable",
      node: view.id,
      message: "The project changed. Select the node again.",
    });
    expect(unavailable).toContain(
      "The project changed. Select the node again.",
    );
  });

  it('F-206 UX-30 QA-12: problems show a severity word; none shows "No problems found"', () => {
    const list = renderToStaticMarkup(
      <DiagnosticList
        diagnostics={[
          diagnostic("error", "Bad"),
          diagnostic("warning", "Hmm"),
          diagnostic("suggestion", "Consider"),
        ]}
      />,
    );
    for (const word of ["Error", "Warning", "Suggestion"])
      expect(list).toContain(word);
    expect(renderToStaticMarkup(<DiagnosticList diagnostics={[]} />)).toContain(
      "No problems found",
    );
  });

  it('F-309 F-206 UX-30: a node with problems offers "Show in problems panel"; a clean node doesn\'t', () => {
    const link = "Show in problems panel";
    const withProblems = renderToStaticMarkup(
      <NodeDetailsView
        view={view}
        details={ready}
        onShowProblems={() => undefined}
      />,
    );
    expect(withProblems).toContain(link);
    // without the handler, as in the unit renders above, there is no button
    expect(html(ready)).not.toContain(link);
    const clean: DetailsContent = {
      ...ready,
      details: { ...details, diagnostics: [] },
    };
    expect(
      renderToStaticMarkup(
        <NodeDetailsView
          view={view}
          details={clean}
          onShowProblems={() => undefined}
        />,
      ),
    ).not.toContain(link);
  });

  it("F-206 UX-31: the summary shows take, emit, calls and registry modules", () => {
    const summary: WorkflowSummary = {
      name: "SHOUT",
      path: "workflows.nf",
      entry: false,
      typed: true,
      takes: [{ node: "t", name: "names", type: "Channel<String>" }],
      emits: [{ node: "e", name: "loud", type: null }],
      params: [{ node: "p", name: "greeting", type: "String" }],
      outputs: [{ node: "o", name: "greetings", type: null }],
      calls: [
        {
          node: "c",
          name: "WORDCOUNT",
          callee: "WORDCOUNT",
          kindLabel: "Legacy process · registry module nf-core/wordcount",
          module: "nf-core/wordcount",
          status: "modelled",
        },
      ],
      modules: [
        {
          module: "nf-core/wordcount",
          path: "modules/nf-core/wordcount",
          calls: ["WORDCOUNT"],
        },
      ],
      coverage: { statements: 4, modelled: 3, percent: 75 },
    };
    const out = renderToStaticMarkup(<WorkflowSummaryView summary={summary} />);
    for (const heading of ["Take", "Emit", "Calls", "Registry modules"])
      expect(out).toMatch(new RegExp(`<h4[^>]*>${heading}</h4>`));
    expect(out).not.toContain(">Parameters</h4>");
    const entry = renderToStaticMarkup(
      <WorkflowSummaryView summary={{ ...summary, entry: true }} />,
    );
    for (const heading of ["Parameters", "Outputs"])
      expect(entry).toMatch(new RegExp(`<h4[^>]*>${heading}</h4>`));
    expect(entry).not.toContain(">Take</h4>");
    for (const text of [
      "SHOUT",
      "names",
      "loud",
      "WORDCOUNT",
      "nf-core/wordcount",
    ])
      expect(out).toContain(text);
    const empty = renderToStaticMarkup(
      <WorkflowSummaryView
        summary={{
          ...summary,
          takes: [],
          emits: [],
          params: [],
          outputs: [],
          calls: [],
          modules: [],
        }}
      />,
    );
    expect(empty).not.toContain(">Registry modules</h4>");
    expect(empty).not.toContain(">Parameters</h4>");
    expect(empty).toContain('<h4>Take</h4><p class="details-none">None</p>');
    expect(empty).toContain('<h4>Emit</h4><p class="details-none">None</p>');
  });

  it("F-206 UX-32 ADR-0106: a selected node's header has disabled Edit and Code icon buttons and a More button; with no selection there are none", () => {
    const selected = renderToStaticMarkup(
      <DetailsHeaderView selected more={{ onCopy: () => undefined }} />,
    );
    expect(selected).toMatch(/<h2[^>]*>Details<\/h2>/);
    for (const [action, name] of [
      ["edit", "Edit"],
      ["code", "Code"],
    ] as const) {
      const tag = headerButton(selected, action);
      expect(tag).toContain(`aria-label="${name}"`);
      expect(tag).toContain("icon-btn");
      expect(disabled(tag)).toBe(true);
    }
    expect(headerButton(selected, "more")).toContain('aria-label="More"');
    const none = renderToStaticMarkup(<DetailsHeaderView selected={false} />);
    expect(none).toBe('<h2 class="column-title">Details</h2>');
  });

  it("F-303 UX-32: Edit is enabled for a typed process and disabled otherwise; Code stays disabled", () => {
    const editable = renderToStaticMarkup(
      <DetailsHeaderView
        selected
        edit={{ reason: null, onOpen: () => undefined }}
      />,
    );
    expect(disabled(headerButton(editable, "edit"))).toBeFalsy();
    expect(disabled(headerButton(editable, "code"))).toBe(true);
    const refused = renderToStaticMarkup(
      <DetailsHeaderView
        selected
        edit={{
          reason: "Factory nodes have no Configure form yet.",
          onOpen: () => undefined,
        }}
      />,
    );
    expect(disabled(headerButton(refused, "edit"))).toBe(true);
    // the reason is exposed to assistive technology: the button is described by a visually hidden span (ADR 0106)
    expect(headerButton(refused, "edit")).toContain(
      'aria-describedby="details-edit-reason"',
    );
    expect(refused).toContain(
      '<span id="details-edit-reason" class="visually-hidden">Factory nodes have no Configure form yet.</span>',
    );
    expect(headerButton(editable, "edit")).not.toContain("aria-describedby");
    const readOnly = renderToStaticMarkup(
      <DetailsHeaderView
        selected
        readOnly
        edit={{ reason: null, onOpen: () => undefined }}
      />,
    );
    expect(readOnly).not.toContain("<button");
  });

  it("F-304 UX-32: Code is enabled for a typed process and disabled when the node can't be edited", () => {
    const editable = renderToStaticMarkup(
      <DetailsHeaderView
        selected
        edit={{
          reason: null,
          onOpen: () => undefined,
          onCode: () => undefined,
        }}
      />,
    );
    expect(disabled(headerButton(editable, "code"))).toBeFalsy();
    const refused = renderToStaticMarkup(
      <DetailsHeaderView
        selected
        edit={{
          reason: "Open a workflow from its node.",
          onOpen: () => undefined,
          onCode: () => undefined,
        }}
      />,
    );
    expect(disabled(headerButton(refused, "code"))).toBe(true);
    expect(headerButton(refused, "code")).toContain(
      'aria-describedby="details-code-reason"',
    );
    expect(refused).toContain(
      '<span id="details-code-reason" class="visually-hidden">Open a workflow from its node.</span>',
    );
  });

  it("F-703 UX-04 UX-32 ADR-0106: read-only, the details header has no buttons while a node is selected, and More appears only when Copy or Delete is offered", () => {
    const html = renderToStaticMarkup(<DetailsHeaderView selected readOnly />);
    expect(html).not.toContain("<button");
    expect(html).toMatch(/<h2[^>]*>Details<\/h2>/);
    expect(renderToStaticMarkup(<DetailsHeaderView selected />)).not.toContain(
      'data-action="more"',
    );
  });

  it("F-714 step 4 UX-30: with no project or while one loads the body is the Nothing selected empty state with its info tile and hint", () => {
    const body = (content: Parameters<typeof DetailsBody>[0]["content"]) =>
      renderToStaticMarkup(
        <DetailsBody
          content={content}
          selected={null}
          details={{ status: "idle" }}
        />,
      );
    for (const html of [
      body({ status: "empty" }),
      body({ status: "loading" }),
    ]) {
      expect(html).toContain('class="state state-empty"');
      expect(html).toContain('class="state-tile"');
      expect(html).toMatch(/<h3 class="state-title">Nothing selected<\/h3>/);
      expect(html).toContain(
        "Select a node or an edge to see its details. Press Tab to move through nodes.",
      );
    }
  });

  it("F-601 UX-31: the entry summary links nextflow.config when the project has one, and other workflows don't", () => {
    const summary: WorkflowSummary = {
      name: "main",
      path: "main.nf",
      entry: true,
      typed: true,
      takes: [],
      emits: [],
      params: [],
      outputs: [],
      calls: [],
      modules: [],
      coverage: { statements: 0, modelled: 0, percent: null },
    };
    const link = (over: Partial<WorkflowSummary>, configPath?: string) =>
      renderToStaticMarkup(
        <WorkflowSummaryView
          summary={{ ...summary, ...over }}
          configPath={configPath}
          onOpenConfig={() => undefined}
        />,
      );
    const out = link({}, "nextflow.config");
    expect(out).toMatch(/<h4[^>]*>Configuration<\/h4>/);
    expect(out).toContain("Open nextflow.config");
    expect(link({})).not.toContain("Configuration");
    expect(link({ entry: false }, "nextflow.config")).not.toContain(
      "Configuration",
    );
  });

  it("F-206 UX-30 UX-31: a project with no selection shows the summary; a selection shows the node", () => {
    const projection = {
      workflow: {
        path: "main.nf",
        name: null,
        modelled: true,
        typed: true,
        range,
      },
      nodes: [],
      edges: [],
      statements: [],
    } as unknown as Projection;
    const content = {
      status: "ready",
      revision: 1,
      projection,
      positions: {},
      refit: true,
      notice: null,
    } as const;
    const summary = renderToStaticMarkup(
      <DetailsBody
        content={content}
        selected={null}
        details={{ status: "idle" }}
      />,
    );
    expect(summary).toContain('data-details-state="summary"');
    expect(summary).toContain("Entry workflow");
    expect(summary).not.toContain("<h4>Take</h4>");
    expect(summary).not.toContain("<h4>Emit</h4>");
    // a selection shows the node, not the summary
    const picked = renderToStaticMarkup(
      <DetailsBody
        content={{
          status: "ready",
          revision: 1,
          positions: {},
          refit: true,
          notice: null,
          projection: {
            ...projection,
            nodes: [
              {
                id: "main.nf#/:take:reads",
                kind: "take",
                name: "reads",
                label: "reads",
                range,
                inputs: [],
                outputs: [],
              },
            ],
          } as unknown as Projection,
        }}
        selected="main.nf#/:take:reads"
        details={{ status: "loading", node: "main.nf#/:take:reads" }}
      />,
    );
    expect(picked).toContain('data-details-state="loading"');
    expect(picked).toContain("reads");
    expect(picked).not.toContain('data-details-state="summary"');
    expect(picked).not.toContain("Entry workflow");
    // a named workflow with no takes or emits says so, and has no parameters or outputs sections
    const named = renderToStaticMarkup(
      <DetailsBody
        content={{
          status: "ready",
          revision: 1,
          positions: {},
          refit: true,
          notice: null,
          projection: {
            ...projection,
            workflow: { ...projection.workflow, name: "LIB" },
          },
        }}
        selected={null}
        details={{ status: "idle" }}
      />,
    );
    expect(named).toContain('<h4>Take</h4><p class="details-none">None</p>');
    expect(named).toContain('<h4>Emit</h4><p class="details-none">None</p>');
    expect(named).not.toContain("<h4>Parameters</h4>");
    expect(named).not.toContain("<h4>Outputs</h4>");
  });

  it("F-405 ADR-0004 UX-31: the summary shows 'N of M statements (P%)', 'All N statements (100%)' and 'No statements'", () => {
    const base = summaryOf({ statements: 184, modelled: 165, percent: 89 });
    const text = (c: WorkflowSummary["coverage"]) =>
      renderToStaticMarkup(
        <WorkflowSummaryView summary={{ ...base, coverage: c }} />,
      );
    const partial = text({ statements: 184, modelled: 165, percent: 89 });
    expect(partial).toMatch(/<h4[^>]*>Modelled<\/h4>/);
    expect(partial).toContain("165 of 184 statements (89%)");
    expect(partial).toContain('data-coverage="165/184"');
    expect(text({ statements: 3, modelled: 3, percent: 100 })).toContain(
      "All 3 statements (100%)",
    );
    expect(text({ statements: 0, modelled: 0, percent: null })).toContain(
      "No statements",
    );
  });

  it("F-405 LA-35: the summary shows the workflow's suggestion count and Show suggestions calls back with the first one; it shows none while diagnostics load", () => {
    const base = summaryOf({ statements: 1, modelled: 1, percent: 100 });
    const first: Diagnostic = {
      path: "main.nf",
      range,
      severity: "suggestion",
      message: "Legacy workflow",
      code: "legacy-workflow",
    };
    const shown = (suggestions: readonly Diagnostic[] | null) =>
      WorkflowSummaryView({ summary: base, suggestions });
    const html = (suggestions: readonly Diagnostic[] | null) =>
      renderToStaticMarkup(shown(suggestions));
    expect(html([first, first])).toContain("2 suggestions in this workflow");
    expect(html([first])).toContain("1 suggestion in this workflow");
    expect(html([first])).toContain("Show suggestions</button>");
    expect(html([])).toContain("No suggestions in this workflow");
    expect(html([])).not.toContain("Show suggestions");
    expect(html(null)).toContain("Checking for suggestions");
    expect(
      renderToStaticMarkup(<WorkflowSummaryView summary={base} />),
    ).not.toContain("suggestion");
    let got: Diagnostic | null = null;
    const element = WorkflowSummaryView({
      summary: base,
      suggestions: [first],
      onShowSuggestions: (d) => {
        got = d;
      },
    });
    const button = findButton(element);
    button.props.onClick();
    expect(got).toBe(first);
  });
});

describe("F-405 UX-31: which diagnostics the summary shows", () => {
  const ready = (revision: number) =>
    ({ status: "ready", revision }) as unknown as Parameters<
      typeof diagnosticsAt
    >[0];
  const list = [{ code: "x" }] as unknown as readonly Diagnostic[];

  it("F-405: diagnostics made at the projection's revision are shown", () => {
    expect(diagnosticsAt(ready(3), "ready", 3, list)).toBe(list);
  });

  it("F-405: diagnostics of another revision, or no projection, are still being pulled (null)", () => {
    expect(diagnosticsAt(ready(3), "refreshing", 2, list)).toBeNull();
    expect(diagnosticsAt(ready(3), "loading", null, list)).toBeNull();
    expect(diagnosticsAt({ status: "loading" }, "ready", 3, list)).toBeNull();
  });

  it("F-405: failed diagnostics leave the section out (undefined), whatever the revision", () => {
    expect(diagnosticsAt(ready(3), "failed", 3, list)).toBeUndefined();
    expect(diagnosticsAt(ready(3), "failed", 2, list)).toBeUndefined();
  });
});

describe("F-307 UX-51 UX-04: take and emit forms", () => {
  const base: WorkflowSummary = {
    name: "ALIGN",
    path: "a.nf",
    entry: false,
    typed: true,
    takes: [],
    emits: [],
    params: [],
    outputs: [],
    calls: [],
    modules: [],
    coverage: { statements: 0, modelled: 0, percent: null },
  };
  const add = async () => null;
  const html = (summary: WorkflowSummary, onAddPort?: typeof add) =>
    renderToStaticMarkup(
      <WorkflowSummaryView summary={summary} onAddPort={onAddPort} />,
    );

  it("F-307 UX-51 UX-04: Add take and Add emit show for a named workflow, not for the entry workflow or read-only", () => {
    const out = html(base, add);
    expect(out).toContain(">Add take<");
    expect(out).toContain(">Add emit<");
    expect(html({ ...base, entry: true }, add)).not.toContain("Add take");
    expect(html(base)).not.toContain("Add take");
    expect(html({ ...base, typed: null }, add)).not.toContain("Add emit");
  });

  it("F-710 step 5 QA-10: Open nextflow.config, Add take and Add emit carry the shared button classes", () => {
    const out = html(base, add);
    expect(out).toMatch(
      /<button[^>]*class="btn btn-ghost btn-sm[^"]*"[^>]*>Add take</,
    );
    expect(out).toMatch(
      /<button[^>]*class="btn btn-ghost btn-sm[^"]*"[^>]*>Add emit</,
    );
    const config = renderToStaticMarkup(
      <WorkflowSummaryView
        summary={{ ...base, entry: true }}
        configPath="nextflow.config"
        onOpenConfig={() => undefined}
      />,
    );
    expect(config).toMatch(
      /<button[^>]*class="btn btn-link"[^>]*>Open nextflow.config</,
    );
    expect(config).not.toContain("config-link");
  });
});

describe("F-316 UX-32 UX-51 ADR-0056: Edit and Edit workflow…", () => {
  const summary: WorkflowSummary = {
    name: "ALIGN",
    path: "a.nf",
    entry: false,
    typed: true,
    takes: [],
    emits: [],
    params: [],
    outputs: [],
    calls: [],
    modules: [],
    coverage: { statements: 0, modelled: 0, percent: null },
  };
  const html = (over: Partial<WorkflowSummary>, onEdit?: () => void) =>
    renderToStaticMarkup(
      <WorkflowSummaryView
        summary={{ ...summary, ...over }}
        onEditWorkflow={onEdit}
      />,
    );

  it("F-316 UX-32: the summary of a named workflow offers Edit workflow…, not read-only, for the entry workflow or an unparsed file", () => {
    const edit = () => undefined;
    expect(html({}, edit)).toContain(">Edit workflow…<");
    expect(html({}, edit)).toContain('data-action="edit-workflow"');
    expect(html({}, undefined)).not.toContain("Edit workflow");
    expect(html({ entry: true }, edit)).not.toContain("Edit workflow");
    expect(html({ typed: null }, edit)).not.toContain("Edit workflow");
  });

  it("F-316 UX-32: the header's Edit is enabled on a named workflow call", () => {
    const out = renderToStaticMarkup(
      <DetailsHeaderView
        selected
        edit={{ reason: null, noun: "workflow", onOpen: () => undefined }}
      />,
    );
    expect(disabled(headerButton(out, "edit"))).toBeFalsy();
  });
});

describe("F-310 details for several nodes", () => {
  const node = (id: string, name: string) => ({
    id,
    kind: "take",
    name,
    label: name,
    range,
    inputs: [],
    outputs: [],
  });
  const content = {
    status: "ready",
    revision: 1,
    positions: {},
    refit: true,
    notice: null,
    projection: {
      workflow: {
        path: "main.nf",
        name: null,
        modelled: true,
        typed: true,
        range,
      },
      nodes: [node("a", "FASTQC"), node("b", "MULTIQC")],
      edges: [],
      statements: [],
    } as unknown as Projection,
  } as const;
  const body = (over: Partial<Parameters<typeof DetailsBody>[0]> = {}) =>
    renderToStaticMarkup(
      <DetailsBody
        content={content}
        selected={null}
        details={{ status: "idle" }}
        {...over}
      />,
    );

  it("F-310 UX-30: two selected nodes show the selection summary, with Copy and Delete when offered", () => {
    const out = body({
      selection: ["a", "b"],
      onCopy: () => undefined,
      onDelete: () => undefined,
    });
    expect(out).toContain('data-details-state="selection"');
    expect(out).toContain("2 nodes selected");
    expect(out).toContain(">FASTQC<");
    expect(out).toContain(">Copy<");
    expect(out).toContain(">Delete<");
    expect(out).not.toContain('data-details-state="summary"');
  });

  it("F-310 ADR-0056: read-only offers no Delete and no Paste", () => {
    const out = body({ selection: ["a", "b"], onCopy: () => undefined });
    expect(out).not.toContain(">Delete<");
    expect(out).not.toContain("Paste");
    expect(body({ pasteNodes: 2 })).not.toContain("Paste");
  });

  it("F-310 UX-26 ADR-0106: a single node's body has no Copy or Delete buttons (they are in the header's More menu); the summary offers Paste N nodes with nothing selected", () => {
    const one = body({
      selected: "a",
      selection: ["a"],
      details: { status: "loading", node: "a" },
      onCopy: () => undefined,
      onDelete: () => undefined,
    });
    expect(one).not.toContain(">Copy<");
    expect(one).not.toContain(">Delete<");
    const summary = body({ pasteNodes: 2, onPaste: () => undefined });
    expect(summary).toContain(">Paste 2 nodes<");
    expect(body({ pasteNodes: 1, onPaste: () => undefined })).toContain(
      ">Paste 1 node<",
    );
  });
});

describe("F-506 registry details in the panes", () => {
  it("F-506 step 1 UX-32: a registry call's details show the module, its version and the upstream link above the description; a local call's don't", () => {
    const out = renderToStaticMarkup(
      <NodeDetailsView
        view={view}
        details={ready}
        registry={{
          module: "nf-core/trim",
          status: "loading",
          readOnly: false,
          onLocalCopy: () => undefined,
        }}
      />,
    );
    expect(out).toContain("Registry module");
    expect(out).toContain("nf-core/trim");
    expect(out).toContain("Make local copy");
    expect(out.indexOf("Registry module")).toBeLessThan(
      out.indexOf("Trims each name."),
    );
    expect(html(ready)).not.toContain("Registry module");
  });

  it("F-506 UX-31: the summary's registry rows show the release, local edits and the newer release", () => {
    const summary = {
      ...summaryOf({ statements: 1, modelled: 1, percent: 100 }),
      modules: [
        {
          module: "nf-core/fastqc",
          path: "modules/nf-core/fastqc",
          calls: ["FASTQC"],
        },
        { module: "nf-core/bwa", path: "modules/nf-core/bwa", calls: ["BWA"] },
      ],
    };
    const status = (over: object) => ({
      module: "nf-core/fastqc",
      path: "modules/nf-core/fastqc",
      version: "0.0.0-6d1763b",
      latest: "0.0.0-6d1763b",
      modified: false,
      update: null,
      updateBlock: null,
      tracked: true,
      nestedIn: null,
      copyBlock: null,
      upstream: "https://registry.nextflow.io/modules/nf-core/fastqc",
      snapshot: "ok",
      ...over,
    });
    const out = renderToStaticMarkup(
      <WorkflowSummaryView
        summary={summary}
        moduleStatus={
          new Map([
            ["modules/nf-core/fastqc", status({}) as never],
            [
              "modules/nf-core/bwa",
              status({
                version: null,
                modified: true,
                update: "0.0.0-new",
              }) as never,
            ],
          ])
        }
      />,
    );
    expect(out).toContain("Version 0.0.0-6d1763b");
    expect(out).toContain(
      "Unknown version · Modified locally · Update available: 0.0.0-new",
    );
    const plain = renderToStaticMarkup(
      <WorkflowSummaryView summary={summary} />,
    );
    expect(plain).not.toContain("Unknown version");
  });
});

describe("F-715 schema details", () => {
  it("F-715 step 4 FI-10: a schema tab shows the file name, Pipeline parameter schema and Groups, Parameters and Used by; a samplesheet tab shows Samplesheet schema and Columns", () => {
    const params = renderToStaticMarkup(
      <SchemaDetailsView
        path="nextflow_schema.json"
        summary={{
          kind: "params",
          title: "Pipeline parameter schema",
          groups: 2,
          entries: 5,
          required: 2,
          usedBy: ["main.nf"],
        }}
      />,
    );
    expect(params).toContain("nextflow_schema.json");
    expect(params).toContain("Pipeline parameter schema");
    expect(params).toContain("<dt>Groups</dt><dd>2</dd>");
    expect(params).toContain("<dt>Parameters</dt><dd>5, 2 required</dd>");
    expect(params).toContain("<dt>Used by</dt>");
    expect(params).toContain("main.nf");
    const rows = renderToStaticMarkup(
      <SchemaDetailsView
        path="assets/schema_input.json"
        summary={{
          kind: "rows",
          title: "Samplesheet schema",
          groups: 0,
          entries: 4,
          required: 2,
          usedBy: ["nextflow_schema.json"],
        }}
      />,
    );
    expect(rows).toContain("Samplesheet schema");
    expect(rows).toContain("<dt>Columns</dt><dd>4, 2 required</dd>");
    expect(rows).not.toContain("Groups");
    expect(rows).toContain("nextflow_schema.json");
  });
});

describe("F-411 details for the Changes tab", () => {
  it("F-411 UX-63: the Changes tab's details name the repository and give no node hint", () => {
    const html = renderToStaticMarkup(<ChangesDetailsView repo="o/n" />);
    expect(html).toContain("Changes to push to GitHub");
    expect(html).toContain("o/n");
    expect(html).not.toContain("Nothing selected");
    expect(html).not.toContain("Tab");
  });
});
