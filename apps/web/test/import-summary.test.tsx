import type { ImportPlan } from "@nf-builder/sources";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  ImportSummaryView,
  SKIP_HELP,
  SKIP_LABELS,
} from "../src/import/import-summary";

const plan = (over: Partial<ImportPlan> = {}): ImportPlan => ({
  files: [],
  summary: {
    source: "nf-core/fetchngs",
    stripped: null,
    files: 155,
    bytes: 2_287_680,
    skipped: [
      { reason: "binary", count: 4, bytes: 336_000, paths: ["a.png", "b.png"] },
    ],
    ignore: "work/\n",
    ignoreProblems: [],
  },
  breaches: [],
  hasNextflow: true,
  ...over,
});
const render = (p: ImportPlan) =>
  renderToStaticMarkup(
    <ImportSummaryView
      summary={p.summary}
      ignore={p.summary.ignore}
      onIgnoreChange={() => undefined}
      breaches={p.breaches}
      hasNextflow={p.hasNextflow}
    />,
  );

describe("F-401 import summary", () => {
  it("F-712 step 3 F-401 UX-61 IO-12: the summary shows badges for files and skipped, the size, skipped files grouped by reason with help and mono paths, lists skipped paths, has a labelled ignore list, and shows breaches and the .nf warning", () => {
    const html = render(plan());
    expect(html).toMatch(/<span class="badge badge-success">155 files<\/span>/);
    expect(html).toMatch(/<span class="badge badge-warning">4 skipped<\/span>/);
    expect(html).toContain("2.3 MB");
    expect(html).not.toContain("Import summary");
    expect(html.replaceAll("&#x27;", "'")).toContain(SKIP_LABELS.binary);
    expect(html).toContain(SKIP_HELP.binary);
    expect(html).toMatch(
      /class="mono import-skipped-paths">a\.png, b\.png and 2 more</,
    );
    expect(html).toMatch(/<label[^>]*>Ignore list<\/label>/);
    expect(html).not.toContain("No Nextflow scripts");
    const bad = render(
      plan({
        hasNextflow: false,
        breaches: [{ limit: "files", actual: 25_000, max: 20_000 }],
      }),
    );
    expect(bad).toContain("No Nextflow scripts (.nf) found.");
    expect(bad).toContain("25,000 files is over the limit of 20,000");
  });

  it("F-319 UX-61: skip labels are in plain words, each with a sentence of help", () => {
    const labels = Object.entries(SKIP_LABELS);
    expect(Object.fromEntries(labels)).toEqual({
      ignored: "Matched the ignore list",
      "too-large": "Larger than the size limits, too big to keep",
      "binary-too-large": "Binary files over 10 MB",
      binary: "Binary files aren't added to an open project yet",
      "unsafe-path": "Paths that aren't safe to write",
      duplicate: "Same path twice",
      unsupported: "Compressed in a way the browser can't read",
    });
    for (const reason of Object.keys(SKIP_LABELS))
      expect(SKIP_HELP[reason as keyof typeof SKIP_HELP], reason).toMatch(
        /^[A-Z].*\.$/,
      );
    const html = render(plan());
    expect(html).toContain(
      "Binary files aren&#x27;t added to an open project yet: 4 files",
    );
    expect(html).not.toContain("Binary or non-UTF-8");
  });

  it("F-407: copy without binary skips: the ignore-list help no longer says binary files are always skipped", () => {
    const html = render(plan({ summary: { ...plan().summary, skipped: [] } }));
    expect(html).not.toContain("Images and other binary files");
    expect(html).toContain(
      "Text files over 1 MB and binary files over 10 MB are always skipped.",
    );
    expect(html).not.toContain("aren&#x27;t imported yet");
  });
});
