import type { DraftLints } from "@nf-builder/engine";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CodeTab } from "../src/popup/code-tab";

const problem = {
  source: "internal" as const,
  message: "Unexpected token.",
  line: 3,
  column: 1,
  endLine: 3,
  endColumn: 2,
};
const base = {
  path: "main.nf",
  name: "GREET",
  text: "process GREET {\n}",
  span: { start: 0, end: 16 },
  check: "valid" as const,
  problems: [],
  message: null,
  lints: { draft: [], calls: [], refused: null } as DraftLints,
  showWhole: false,
  onToggleWhole: () => undefined,
  onChange: () => undefined,
  onFormat: () => undefined,
};

describe("F-304 code tab", () => {
  it("F-304 UX-43: Format is enabled while the code parses and disabled while it doesn't", () => {
    const ok = renderToStaticMarkup(<CodeTab {...base} />);
    expect(ok).toMatch(/<button(?![^>]*disabled)[^>]*>Format<\/button>/);
    const invalid = renderToStaticMarkup(
      <CodeTab
        {...base}
        check="invalid"
        problems={[problem]}
        message={problem.message}
      />,
    );
    expect(invalid).toMatch(/<button[^>]*disabled[^>]*>Format<\/button>/);
  });

  it("F-304 UX-43: Show whole file is a toggle button with aria-pressed", () => {
    const off = renderToStaticMarkup(<CodeTab {...base} />);
    expect(off).toMatch(
      /<button[^>]*aria-pressed="false"[^>]*>Show whole file/,
    );
    const on = renderToStaticMarkup(<CodeTab {...base} showWhole />);
    expect(on).toMatch(/<button[^>]*aria-pressed="true"[^>]*>Show whole file/);
  });

  it("F-304 step 2 UX-44: the status line shows the first problem", () => {
    const html = renderToStaticMarkup(
      <CodeTab
        {...base}
        check="invalid"
        problems={[problem]}
        message={problem.message}
      />,
    );
    expect(html).toMatch(/role="status"[^>]*>Unexpected token\./);
  });

  it("F-317 QA-11 UX-43: the tab says how to show help at the cursor from the keyboard", () => {
    const html = renderToStaticMarkup(<CodeTab {...base} />);
    expect(html).toContain(
      "Ctrl+K then Ctrl+I shows help for the code at the cursor.",
    );
  });
});

describe("F-321 code tab draft lints", () => {
  const range = {
    start: 0,
    end: 1,
    line: 3,
    column: 5,
    endLine: 3,
    endColumn: 6,
  };
  const draftError = {
    path: "main.nf",
    range,
    severity: "error" as const,
    message: "`nam` is not defined",
    code: "undefined-name",
  };
  const call = (message: string) => ({
    path: "main.nf",
    line: 6,
    column: 5,
    severity: "error" as const,
    code: "type-mismatch",
    message,
  });
  const lints = (partial: Partial<DraftLints>): DraftLints => ({
    draft: [],
    calls: [],
    refused: null,
    ...partial,
  });
  const status = (props: object) =>
    renderToStaticMarkup(<CodeTab {...base} {...props} />);

  it("F-321 step 2 UX-43: the status line names the file and line of a call the draft would break, before the draft's own problems", () => {
    const html = status({
      lints: lints({ draft: [draftError], calls: [call("wrong type")] }),
    });
    expect(html).toContain(
      "Apply would break the call in main.nf, line 6: wrong type",
    );
    expect(html).not.toContain("Line 3:");
    expect(
      status({ lints: lints({ calls: [call("one"), call("two")] }) }),
    ).toContain("line 6: one (and 1 more)");
  });

  it("F-321 step 1 UX-43: with only draft errors the line reads Line n; warnings count, suggestions don't", () => {
    expect(status({ lints: lints({ draft: [draftError] }) })).toContain(
      "Line 3: `nam` is not defined",
    );
    expect(
      status({
        lints: lints({
          draft: [{ ...draftError, severity: "suggestion" as const }],
        }),
      }),
    ).not.toContain("Line 3");
  });

  it("F-321 ADR-0069: a refusal Apply would give shows as a line", () => {
    expect(
      status({ lints: lints({ refused: "A pipe feeds GREET." }) }),
    ).toContain("Apply would refuse this: A pipe feeds GREET.");
  });

  it("F-321 UX-44: a parse message wins over the lints", () => {
    const html = status({
      check: "invalid",
      message: "Unexpected token.",
      lints: lints({ calls: [call("wrong type")] }),
    });
    expect(html).toContain("Unexpected token.");
    expect(html).not.toContain("Apply would break");
  });
});
