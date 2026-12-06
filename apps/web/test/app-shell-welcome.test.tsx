import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AppShell } from "../src/app-shell";

// The project store as it is once the app has started with no project open and one stored project.
const fake = vi.hoisted(() => {
  const noop = () => undefined;
  const values: Record<string, unknown> = {
    started: true,
    dialog: null,
    opener: null,
    importReport: null,
    backupReport: null,
    newRoute: "blank",
    persisted: true,
    storageWarning: null,
    fileCounts: { a: 3 },
    storageUsage: { usage: 2_100_000, quota: 10e9, fraction: 0.00021 },
    status: {
      storage: "ready",
      storageError: null,
      projects: [
        {
          id: "a",
          name: "Alpha",
          languageVersion: "26.10",
          createdAt: 1,
          updatedAt: 1,
          openedAt: 1,
        },
      ],
      current: null,
      opening: null,
      openError: null,
      save: { status: "saved", error: null },
      seq: 1,
    },
  };
  return new Proxy(values, { get: (t, key: string) => t[key] ?? noop });
});

vi.mock("../src/project/project-store", async (original) => ({
  ...(await original<typeof import("../src/project/project-store")>()),
  useProjects: (selector: (state: unknown) => unknown) => selector(fake),
}));

describe("F-714 app shell with no project", () => {
  it("F-714 step 1 UX-01 UX-60: with no project the page is the header, the welcome and the status bar, with no Components, Canvas or Details region", () => {
    const html = renderToStaticMarkup(<AppShell />);
    const landmarks = [
      ...html.matchAll(/<(header|aside|main|footer)([^>]*)>/g),
    ].map((m) => [
      m[1],
      /aria-label(?:ledby)?="([^"]+)"/.exec(m[2] ?? "")?.[1],
    ]);
    expect(landmarks).toEqual([
      ["header", undefined],
      ["main", "welcome-title"],
      ["footer", undefined],
    ]);
    const header = /<header[\s\S]*<\/header>/.exec(html)?.[0] ?? "";
    expect(header).toContain("No project open");
    expect(header).not.toContain("project-switcher");
    expect(header).not.toContain("Export");
    expect(html).not.toContain("Canvas and editor");
    expect(html).not.toContain("Components and files");
    expect(html).toContain("Welcome to nf-builder");
    expect(html).toContain("Opened");
    const footer = /<footer[\s\S]*<\/footer>/.exec(html)?.[0] ?? "";
    expect(footer).toContain("Storage: 2.1 MB of 10 GB used");
    expect(footer).not.toContain("No problems");
  });
});
