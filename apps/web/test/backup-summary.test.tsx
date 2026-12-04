import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  BackupReportDialog,
  BackupSummaryView,
} from "../src/import/backup-summary";
import type { BackupSummary, RestoredBackup } from "../src/workspace/types";

const summary: BackupSummary = {
  createdAt: "2026-11-28T10:00:00.000Z",
  projects: [
    {
      name: "One",
      languageVersion: "26.10",
      files: 1,
      bytes: 10,
      problem: null,
    },
    {
      name: "Old",
      languageVersion: "1.0",
      files: 2,
      bytes: 20,
      problem: "needs Nextflow 1.0, which this version doesn't have",
    },
  ],
  skipped: [
    { reason: "binary-too-large", count: 1, bytes: 5, paths: ["One/a.png"] },
  ],
  unlisted: 2,
  droppedSources: 1,
};

describe("F-406 backup summary", () => {
  it("F-406 UX-60: lists each project with version and files, the problem of one that can't be restored, and the skipped files", () => {
    const html = renderToStaticMarkup(<BackupSummaryView backup={summary} />);
    expect(html).toContain("One");
    expect(html).toContain("Nextflow 26.10, 1 file");
    expect(html).toContain("Nextflow 1.0, 2 files");
    expect(html).toContain("needs Nextflow 1.0");
    expect(html).toContain("Skipped files (1)");
    expect(html).toContain("One/a.png");
    expect(html).toContain("2 files aren&#x27;t in the backup&#x27;s manifest");
    expect(html).toContain("source wasn&#x27;t recognised");
  });

  it("F-406 ADR-0045: the report says restored projects were added as new projects, and lists what was skipped", () => {
    const report: RestoredBackup = {
      projects: [
        {
          id: "x",
          name: "One",
          languageVersion: "26.10",
          createdAt: 1,
          updatedAt: 1,
          openedAt: 1,
        },
      ],
      skipped: [
        {
          name: "Old",
          reason: "needs Nextflow 1.0, which this version doesn't have",
        },
      ],
      files: summary.skipped,
      unlisted: ["stray.txt"],
      droppedSources: [],
    };
    const html = renderToStaticMarkup(
      <BackupReportDialog report={report} onClose={() => undefined} />,
    );
    expect(html).toContain("Backup restored");
    expect(html).toContain("Restored 1 project");
    expect(html).toContain("added to the projects already in this browser");
    expect(html).toContain("Old");
    expect(html).toContain("needs Nextflow 1.0");
    expect(html).toContain("stray.txt");
  });
});
