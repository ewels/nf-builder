import type { Diagnostic } from "@nf-builder/engine";
import { NO_FILTER, problemKey, problemSections } from "@nf-builder/engine";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProblemsPanelView } from "../src/problems/problems-panel";
import { groupKey } from "../src/problems/problems-store";

const at = (line: number, column: number, start: number) => ({
  start,
  end: start + 7,
  line,
  column,
  endLine: line,
  endColumn: column + 7,
});
const warning: Diagnostic = {
  path: "main.nf",
  range: at(4, 15, 95),
  severity: "warning",
  message: "The use of `Channel` is deprecated -- use `channel` instead",
  code: "deprecated-channel",
  fix: {
    title: "Replace `Channel` with `channel`",
    path: "main.nf",
    edits: [{ start: 95, end: 102, text: "channel" }],
  },
};
const error: Diagnostic = {
  path: "lib.nf",
  range: at(2, 1, 20),
  severity: "error",
  message: "Unexpected token",
  code: "syntax",
};
const hint: Diagnostic = {
  path: "main.nf",
  range: at(3, 1, 70),
  severity: "suggestion",
  message: "Legacy workflow",
  code: "legacy-workflow",
};

const render = (
  list: Diagnostic[],
  over: Partial<Parameters<typeof ProblemsPanelView>[0]> = {},
) =>
  renderToStaticMarkup(
    <ProblemsPanelView
      sections={problemSections(list)}
      view="problems"
      applying={null}
      notice={null}
      filter={NO_FILTER}
      onFilter={() => undefined}
      collapsed={new Set()}
      onToggleGroup={() => undefined}
      onView={() => undefined}
      onClose={() => undefined}
      onGo={() => undefined}
      onFix={() => undefined}
      onDescribe={() => undefined}
      {...over}
    />,
  );

describe("problems panel", () => {
  it("F-309 UX-03 QA-12: each row shows a severity word and glyph, the message, its line and column, and the code", () => {
    const html = render([warning, error, hint]);
    expect(html).toContain('id="problems-panel"');
    expect(html).toContain('aria-label="Problems and suggestions"');
    expect(html).toContain('data-severity-icon="error"');
    expect(html).toContain('data-severity-icon="warning"');
    expect(html).toContain("Error");
    expect(html).toContain("Warning");
    expect(html).toContain(warning.message);
    expect(html).toMatch(/title="Line 4, column 15"[^>]*>4:15</);
    expect(html).toContain("deprecated-channel");
    // grouped by file in path order, each with a header; the suggestion is on the other tab
    expect(html.indexOf("lib.nf")).toBeLessThan(html.indexOf("main.nf"));
    expect(html).not.toContain("Legacy workflow");
    expect(render([warning, hint], { view: "suggestions" })).toContain(
      "Legacy workflow",
    );
  });

  it("F-309 ADR-0042: a fixable row has a button named by the fix title, with its backticked words in code, and aria-disabled (still focusable) while that fix is applying", () => {
    const idle = render([warning, error]);
    expect(idle).toMatch(
      /<button[^>]*class="[^"]*\bproblem-fix\b[^"]*"[^>]*>Replace <code>Channel<\/code> with <code>channel<\/code><\/button>/,
    );
    expect(idle.slice(idle.indexOf("problem-fix"))).not.toContain("`");
    expect(idle).not.toMatch(
      /class="[^"]*\bproblem-fix\b[^"]*"[^>]*(disabled|aria-disabled)/,
    );
    const busy = render([warning, error], { applying: problemKey(warning) });
    expect(busy).toMatch(
      /class="[^"]*\bproblem-fix\b[^"]*"[^>]*aria-disabled="true"/,
    );
    expect(busy).not.toMatch(
      /class="[^"]*\bproblem-fix\b[^"]*"[^>]*\sdisabled/,
    );
    // the syntax error has no fix button
    expect(idle.match(/class="[^"]*\bproblem-fix\b[^"]*"/g)).toHaveLength(1);
  });

  it("F-717 step 1 UX-03: the header holds Problems and Suggestions tabs with danger and info badges, a Severity radio group with All, Errors and Warnings on the Problems tab only, a Filter problems search field and an x icon button named Close problems panel", () => {
    const html = render([warning, error, hint]);
    expect(html).toMatch(/Problems <span class="badge badge-danger[^"]*">2</);
    expect(html).toMatch(/Suggestions <span class="badge badge-info[^"]*">1</);
    expect(html).toMatch(/role="radiogroup"[^>]*aria-label="Severity"/);
    for (const name of ["All", "Errors", "Warnings"])
      expect(html).toMatch(new RegExp(`role="radio"[^>]*>${name}<`));
    expect(html).toMatch(
      /<input[^>]*type="search"[^>]*aria-label="Filter problems"|<input[^>]*aria-label="Filter problems"[^>]*type="search"/,
    );
    expect(html).toContain('placeholder="Filter"');
    expect(html).toMatch(/aria-label="Close problems panel"/);
    const suggestions = render([warning, hint], { view: "suggestions" });
    expect(suggestions).not.toContain('aria-label="Severity"');
    expect(suggestions).toContain('aria-label="Filter problems"');
  });

  it("F-717 step 1 UX-03: a group head is a button with aria-expanded and aria-controls; a collapsed group renders no rows; heads have tabindex -1", () => {
    const open = render([warning, error]);
    expect(open).toMatch(
      /<button[^>]*aria-expanded="true"[^>]*class="problems-group-toggle"|<button[^>]*class="problems-group-toggle"[^>]*aria-expanded="true"/,
    );
    expect(open).toMatch(/class="problems-group-toggle"[^>]*aria-controls="/);
    expect(open).toMatch(/class="problems-group-toggle"[^>]*tabindex="-1"/);
    expect(open.match(/class="problem-row /g)).toHaveLength(2);
    const closed = render([warning, error], {
      collapsed: new Set([groupKey("problems", "lib.nf")]),
    });
    expect(closed).toMatch(
      /aria-expanded="false"[^>]*class="problems-group-toggle"|class="problems-group-toggle"[^>]*aria-expanded="false"/,
    );
    expect(closed.match(/class="problem-row /g)).toHaveLength(1);
    expect(closed).not.toContain("Unexpected token");
    // the count stays
    expect(closed).toMatch(/lib\.nf[\s\S]*problems-file-count[^>]*>1</);
    // the other tab's collapsed state is separate
    expect(
      render([warning, error], {
        collapsed: new Set([groupKey("suggestions", "lib.nf")]),
      }).match(/class="problem-row /g),
    ).toHaveLength(2);
  });

  it("F-717 step 1 UX-03 ADR-0103: a filter that matches nothing shows the empty state with the text; tab counts stay the totals", () => {
    const html = render([warning, error], {
      filter: { severity: "all", text: "zzz" },
    });
    expect(html).toContain("No problems match &quot;zzz&quot;");
    expect(html).not.toContain("problem-row");
    expect(html).toMatch(/Problems <span class="badge badge-danger[^"]*">2</);
    expect(
      render([warning], { filter: { severity: "error", text: "" } }),
    ).toContain("No errors");
    expect(
      render([error], { filter: { severity: "warning", text: "" } }),
    ).toContain("No warnings");
    // the text applies to suggestions too; the severity does not
    expect(
      render([hint], {
        view: "suggestions",
        filter: { severity: "error", text: "legacy" },
      }),
    ).toContain("Legacy workflow");
  });

  it("F-717 step 1: a fixable row's fix button is a small secondary button", () => {
    const html = render([warning, error]);
    expect(html).toMatch(
      /class="btn btn-secondary btn-sm problem-fix"[^>]*data-part="fix"|data-part="fix"[^>]*class="btn btn-secondary btn-sm problem-fix"/,
    );
  });

  it("F-703 UX-04 F-309: read-only, a fixable row has no fix button but still has its go button", () => {
    const narrow = render([warning, error], { readOnly: true });
    expect(narrow).not.toContain("problem-fix");
    expect(narrow.match(/class="problem-go"/g)).toHaveLength(2);
  });

  it("F-312 LA-54 QA-11: one action button takes the fix's place, worded from the resolved target, with its own description and a popup hint", () => {
    const field = { section: "description", row: null, part: null } as const;
    const undocumented: Diagnostic = {
      ...hint,
      code: "undocumented-process",
      message:
        "Process `P` has no doc comment -- write a description of what it does",
      open: { path: "main.nf", declaration: "P", field },
    };
    const other: Diagnostic = {
      ...undocumented,
      range: at(9, 1, 200),
      message:
        "Workflow `W` has no doc comment -- write a description of what it does",
      code: "undocumented-workflow",
    };
    const documentation = {
      [problemKey(undocumented)]: {
        kind: "popup" as const,
        at: { kind: "declaration" as const, path: "main.nf", name: "P" },
        field,
      },
      [problemKey(other)]: {
        kind: "code" as const,
        path: "main.nf",
        range: at(9, 1, 200),
      },
    };
    const html = render([undocumented, other], {
      view: "suggestions",
      documentation,
    });
    expect(html.match(/class="[^"]*\bproblem-fix\b[^"]*"/g)).toHaveLength(2);
    expect(html).toMatch(
      /class="[^"]*\bproblem-fix\b[^"]*"[^>]*aria-haspopup="dialog"[^>]*>Describe…</,
    );
    expect(html.match(/aria-haspopup/g)).toHaveLength(1);
    expect(html).toMatch(
      /class="[^"]*\bproblem-fix\b[^"]*"[^>]*>Show in code</,
    );
    // each button is described by its own row's message
    const described = [
      ...html.matchAll(
        /class="[^"]*\bproblem-fix\b[^"]*"[^>]*aria-describedby="([^"]+)"/g,
      ),
    ].map((m) => m[1]);
    expect(new Set(described).size).toBe(2);
    for (const id of described) expect(html).toContain(`id="${id}"`);
    const narrow = render([undocumented, other], {
      view: "suggestions",
      documentation,
      readOnly: true,
    });
    expect(narrow).not.toContain("problem-fix");
    expect(narrow).not.toContain("Show in code");
  });

  it('F-309 UX-03: the tabs show their counts, and an empty tab reads "No problems" or "No suggestions"', () => {
    const html = render([warning, error, hint]);
    expect(html).toMatch(/role="tablist"[^>]*aria-label="Problem kinds"/);
    expect(html).toMatch(
      /role="tab"[^>]*aria-selected="true"[^>]*>Problems <span[^>]*>2</,
    );
    expect(html).toMatch(
      /role="tab"[^>]*aria-selected="false"[^>]*>Suggestions <span[^>]*>1</,
    );
    expect(render([])).toContain("No problems");
    expect(render([], { view: "suggestions" })).toContain("No suggestions");
    expect(render([], { notice: "Applied: x" })).toMatch(
      /role="status"[^>]*>Applied: x</,
    );
    expect(render([])).toMatch(/role="status"/);
    // the notice shows backticked words in code, too
    expect(
      render([], { notice: "Applied: Replace `Channel` with `channel`" }),
    ).toContain(
      "Applied: Replace <code>Channel</code> with <code>channel</code>",
    );
  });

  it("F-309 QA-11: an empty list takes the tab stop itself, as it has no focusable content", () => {
    const empty = render([]);
    expect(empty.slice(empty.indexOf('role="tabpanel"'))).toMatch(
      /^role="tabpanel"[^>]*tabindex="0"/,
    );
  });

  it("F-309 QA-11: the list has exactly one tab stop", () => {
    const html = render([warning, error]);
    const panel = html.slice(html.indexOf('role="tabpanel"'));
    expect(panel.match(/tabindex="0"/g)).toHaveLength(1);
    expect(panel.match(/tabindex="-1"/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it("F-405 LA-35: the Suggestions tab marks registry groups with a registry tag after a Registry modules heading", () => {
    const own: Diagnostic = { ...hint, path: "z.nf" };
    const registered: Diagnostic = {
      ...hint,
      path: "modules/nf-core/fastqc/main.nf",
    };
    const registry = [
      { path: "modules/nf-core/fastqc", module: "nf-core/fastqc" },
    ];
    const html = render([registered, own, hint], {
      view: "suggestions",
      sections: problemSections([registered, own, hint], registry),
    });
    expect(html).toContain("Registry modules");
    expect(html).toContain("1 suggestion)");
    expect(html.indexOf("z.nf")).toBeLessThan(html.indexOf("Registry modules"));
    expect(html.indexOf("Registry modules")).toBeLessThan(
      html.indexOf("modules/nf-core/fastqc/main.nf"),
    );
    expect(html).toMatch(
      /class="problems-tag"[^>]*title="Registry module nf-core\/fastqc"[^>]*>registry</,
    );
    expect(render([hint], { view: "suggestions" })).not.toContain(
      "Registry modules",
    );
  });
});
