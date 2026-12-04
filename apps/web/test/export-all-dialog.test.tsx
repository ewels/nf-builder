// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExportAllDialog } from "../src/project/export-all-dialog";
import type { BackupStats } from "../src/workspace/types";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const flush = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
const stats = (over: Partial<BackupStats> = {}): BackupStats => ({
  projects: 3,
  files: 41,
  bytes: 1000,
  overFiles: false,
  overBytes: false,
  ...over,
});

async function show(
  s: BackupStats = stats(),
  over: Partial<Parameters<typeof ExportAllDialog>[0]> = {},
) {
  const props = {
    stats: async () => s,
    imported: false,
    onExport: vi.fn(async () => undefined),
    onClose: vi.fn(),
    ...over,
  };
  await act(async () => root.render(<ExportAllDialog {...props} />));
  await flush();
  return props;
}
const button = (name: string) =>
  [...host.querySelectorAll("button")].find((b) =>
    b.textContent?.startsWith(name),
  );

describe("F-406 export all dialog", () => {
  it("F-406 IO-04: shows the file name and project and file counts", async () => {
    await show();
    expect(host.textContent).toContain("Export all projects");
    expect(host.textContent).toMatch(
      /nf-builder-backup-\d{4}-\d{2}-\d{2}\.zip/,
    );
    expect(host.textContent).toContain("3 projects, 40 files");
    expect(host.textContent).not.toContain("can't be imported back");
  });

  it("F-406 IO-12: warns when over a limit and still exports", async () => {
    const p = await show(stats({ overFiles: true, overBytes: true }));
    expect(host.textContent).toContain(
      "This backup has more than 20,000 files, so it can't be imported back in one go.",
    );
    expect(host.textContent).toContain(
      "This backup is more than 200 MB, so it can't be imported back in one go.",
    );
    await act(async () => button("Export")?.click());
    await flush();
    expect(p.onExport).toHaveBeenCalledTimes(1);
  });

  it("F-406: a failure shows inline and keeps the dialog open", async () => {
    const p = await show(stats(), {
      onExport: vi.fn(async () => {
        throw new Error("No projects to export.");
      }),
    });
    await act(async () => button("Export")?.click());
    await flush();
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(
      "Couldn't export the projects: No projects to export.",
    );
    expect(host.querySelector("dialog")?.hasAttribute("open")).toBe(true);
    expect(p.onClose).not.toHaveBeenCalled();
  });

  it("F-406: the note about skipped files shows only when a project was imported", async () => {
    await show(stats());
    expect(host.textContent).not.toContain("aren't in the backup");
    await show(stats({ projects: 1 }), { imported: true });
    expect(host.textContent).toContain(
      "Files skipped when projects were imported (larger than the limits, for example) aren't in the backup.",
    );
  });
});
