// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { showWelcome, WelcomeScreen } from "../src/shell/welcome-screen";
import type { ProjectMeta } from "../src/workspace/types";
import { INITIAL_STATUS, type WorkspaceStatus } from "../src/workspace/types";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mounted: (() => void)[] = [];
function mount(ui: React.ReactElement) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(ui));
  mounted.push(() => act(() => root.unmount()));
  return host;
}
afterEach(() => {
  for (const unmount of mounted.splice(0)) unmount();
  document.body.replaceChildren();
});

const meta = (id: string, name: string, openedAt: number): ProjectMeta => ({
  id,
  name,
  languageVersion: "26.10",
  createdAt: 1,
  updatedAt: 1,
  openedAt,
});
const button = (host: HTMLElement, name: string) =>
  [...host.querySelectorAll("button")].find((b) => b.textContent === name);
/** A start card's button: its accessible name is its title line. */
const card = (host: HTMLElement, name: string) =>
  [
    ...host.querySelectorAll<HTMLButtonElement>(
      ".card-pick button.welcome-card-title",
    ),
  ].find((b) => b.textContent === name);

const NOW = new Date(2026, 11, 6, 12, 0, 0);
const MINUTE = 60_000;
const none = {
  fileCounts: null,
  now: NOW,
  onBackUpAll: () => undefined,
  onRestore: () => undefined,
} as const;

describe("F-319 F-714 welcome screen", () => {
  it("F-319 UX-60: a heading, the lead, and three cards that open the dialog on their routes", () => {
    const onNew = vi.fn();
    const host = mount(
      <WelcomeScreen
        {...none}
        projects={[]}
        onNew={onNew}
        onOpen={() => undefined}
      />,
    );
    expect(host.querySelector("h2")?.textContent).toBe("Welcome to nf-builder");
    expect(host.textContent).toContain(
      "Build Nextflow pipelines visually in your browser. Projects are stored in this browser only.",
    );
    for (const [label, route] of [
      ["New project", "blank"],
      ["From template", "template"],
      ["Import", "import"],
    ] as const) {
      const b = card(host, label);
      expect(b, label).toBeDefined();
      act(() => b?.click());
      expect(onNew).toHaveBeenLastCalledWith(route);
    }
    expect(host.textContent).not.toContain("Projects in this browser");
  });

  it("F-714 step 1 UX-60 QA-10: three cards named New project, From template and Import, each described by its line, open the dialog on blank, template and import", () => {
    const onNew = vi.fn();
    const host = mount(
      <WelcomeScreen
        {...none}
        projects={[]}
        onNew={onNew}
        onOpen={() => undefined}
      />,
    );
    const cards = [...host.querySelectorAll(".card.card-pick")];
    const described = cards.map((c) => {
      const button = c.querySelector("button");
      const hint = document.getElementById(
        button?.getAttribute("aria-describedby") ?? "",
      );
      return [button?.textContent, hint?.textContent];
    });
    expect(described).toEqual([
      ["New project", "Start blank with an entry workflow"],
      ["From template", "Hello world, Samplesheet to MultiQC"],
      ["Import", "From GitHub, a zip or a backup"],
    ]);
    for (const c of cards)
      expect(c.querySelector("svg")?.getAttribute("width")).toBe("20");
    act(() => cards[1]?.querySelector("button")?.click());
    expect(onNew).toHaveBeenLastCalledWith("template");
  });

  it("UX-04 UX-60: read-only lists the projects, newest first, with Open, and no start cards, Back up all projects or Restore backup (ADR 0112)", () => {
    const onOpen = vi.fn();
    const host = mount(
      <WelcomeScreen
        {...none}
        readOnly
        projects={[meta("a", "Old", 1), meta("b", "New", 2)]}
        onNew={() => undefined}
        onOpen={onOpen}
      />,
    );
    expect(host.querySelector(".welcome-cards")).toBeNull();
    expect(host.textContent).not.toContain("Back up all projects");
    expect(host.textContent).not.toContain("Restore backup");
    const rows = [...host.querySelectorAll(".welcome-projects li")];
    expect(
      rows.map((r) => r.querySelector(".welcome-project-name")?.textContent),
    ).toEqual(["New", "Old"]);
    act(() => rows[0]?.querySelector("button")?.click());
    expect(onOpen).toHaveBeenCalledWith("b");
  });

  it('F-714 step 1 UX-60: the hero has the mark, the heading, the lead and "Your projects never leave this browser unless you export them. Clearing site data deletes them."', () => {
    const host = mount(
      <WelcomeScreen
        {...none}
        projects={[]}
        onNew={() => undefined}
        onOpen={() => undefined}
      />,
    );
    const main = host.querySelector("main.welcome");
    expect(main?.getAttribute("aria-labelledby")).toBe("welcome-title");
    const mark = main?.querySelector('svg[role="img"]');
    expect(mark?.getAttribute("aria-label")).toBe("Nextflow");
    expect(mark?.getAttribute("width")).toBe("44");
    expect(main?.querySelector("h2#welcome-title")?.textContent).toBe(
      "Welcome to nf-builder",
    );
    expect(main?.textContent).toContain(
      "Your projects never leave this browser unless you export them. Clearing site data deletes them.",
    );
  });

  it("F-410 step 2 UX-63: a linked project's row reads · 2 changes or · no changes, and a project without a count shows none", () => {
    const host = mount(
      <WelcomeScreen
        {...none}
        fileCounts={{ a: 3, b: 3, c: 3, d: 3 }}
        changeCounts={{ a: 2, b: 0, d: null }}
        projects={[
          meta("a", "A", 40),
          meta("b", "B", 30),
          meta("c", "C", 20),
          meta("d", "D", 10),
        ]}
        onNew={() => undefined}
        onOpen={() => undefined}
      />,
    );
    const lines = [...host.querySelectorAll(".welcome-project-text .hint")].map(
      (e) => e.textContent ?? "",
    );
    expect(lines[0]).toMatch(/· 3 files · 2 changes$/);
    expect(lines[1]).toMatch(/· 3 files · no changes$/);
    expect(lines[2]).toMatch(/· 3 files$/);
    expect(lines[3]).toMatch(/· 3 files$/);
  });

  it("F-319 UX-60: projects are listed by last opened, newest first, and Open opens one", () => {
    const onOpen = vi.fn();
    const host = mount(
      <WelcomeScreen
        {...none}
        projects={[meta("a", "Older", 10), meta("b", "Newer", 20)]}
        onNew={() => undefined}
        onOpen={onOpen}
      />,
    );
    expect(host.textContent).toContain("Projects in this browser");
    const names = [...host.querySelectorAll(".welcome-project-name")].map(
      (e) => e.textContent,
    );
    expect(names).toEqual(["Newer", "Older"]);
    const open = host.querySelector(
      'button[aria-label="Open Newer"]',
    ) as HTMLButtonElement;
    act(() => open.click());
    expect(onOpen).toHaveBeenCalledWith("b");
  });

  it('F-714 step 2 UX-60 IO-01 IO-04: the Projects in this browser card shows the count, each row\'s name, "Opened … · N files" and Open, newest first; Back up all projects and Restore backup call their handlers', () => {
    const onBackUpAll = vi.fn();
    const onRestore = vi.fn();
    const at = NOW.getTime();
    const host = mount(
      <WelcomeScreen
        projects={[
          meta("a", "Older", at - 2 * 24 * 60 * MINUTE),
          meta("b", "Newer", at - 10 * MINUTE),
          meta("c", "Empty", at - 30 * 24 * 60 * MINUTE),
        ]}
        fileCounts={{ a: 1, b: 14 }}
        now={NOW}
        onNew={() => undefined}
        onOpen={() => undefined}
        onBackUpAll={onBackUpAll}
        onRestore={onRestore}
      />,
    );
    const section = host.querySelector("section.welcome-projects");
    expect(section?.getAttribute("aria-labelledby")).toBe(
      section?.querySelector("h2")?.id,
    );
    expect(section?.querySelector("h2")?.textContent).toBe(
      "Projects in this browser",
    );
    expect(
      section?.querySelector(".welcome-projects-head .hint")?.textContent,
    ).toBe("3");
    const rows = [...(section?.querySelectorAll("li") ?? [])].map((li) => [
      li.querySelector(".welcome-project-name")?.textContent,
      li.querySelector(".hint")?.textContent,
      li.querySelector("button")?.textContent,
    ]);
    expect(rows).toEqual([
      ["Newer", "Opened 10 minutes ago · 14 files", "Open"],
      ["Older", "Opened 2 days ago · 1 file", "Open"],
      [
        "Empty",
        `Opened ${new Date(at - 30 * 24 * 60 * MINUTE).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })} · 0 files`,
        "Open",
      ],
    ]);
    act(() => button(host, "Back up all projects")?.click());
    act(() => button(host, "Restore backup")?.click());
    expect(onBackUpAll).toHaveBeenCalledTimes(1);
    expect(onRestore).toHaveBeenCalledTimes(1);
    for (const name of ["Back up all projects", "Restore backup"])
      expect(button(host, name)?.className).toContain("btn-link");
  });

  it("F-714 step 2: while the counts are unknown the rows read without a count, and with no projects the card is left out", () => {
    const host = mount(
      <WelcomeScreen
        {...none}
        projects={[meta("a", "A", NOW.getTime() - 10 * MINUTE)]}
        onNew={() => undefined}
        onOpen={() => undefined}
      />,
    );
    expect(host.querySelector("li .hint")?.textContent).toBe(
      "Opened 10 minutes ago",
    );
    const empty = mount(
      <WelcomeScreen
        {...none}
        projects={[]}
        onNew={() => undefined}
        onOpen={() => undefined}
      />,
    );
    expect(empty.querySelector(".welcome-projects")).toBeNull();
    expect(empty.textContent).not.toContain("Back up all projects");
  });
});

describe("UX-60 ADR 0126 welcome screen delete", () => {
  const two = [meta("a", "Older", 10), meta("b", "Newer", 20)];
  const render = (over: Partial<Parameters<typeof WelcomeScreen>[0]> = {}) =>
    mount(
      <WelcomeScreen
        {...none}
        projects={two}
        onNew={() => undefined}
        onOpen={() => undefined}
        {...over}
      />,
    );
  const bin = (host: HTMLElement, name: string) =>
    host.querySelector<HTMLButtonElement>(
      `button[aria-label="Delete ${name}"]`,
    );

  it("UX-60 ADR 0126: each row has a Delete <name> button just before Open", () => {
    const host = render({ onDelete: () => undefined });
    const row = host.querySelector(".welcome-projects li");
    const labels = [...(row?.querySelectorAll("button") ?? [])].map((b) =>
      b.getAttribute("aria-label"),
    );
    expect(labels).toEqual(["Delete Newer", "Open Newer"]);
    expect(bin(host, "Older")).not.toBeNull();
  });

  it("UX-60 ADR 0126: the bin calls onDelete with the project id, which opens the Delete dialog", () => {
    const onDelete = vi.fn();
    const host = render({ onDelete });
    act(() => bin(host, "Older")?.click());
    expect(onDelete).toHaveBeenCalledWith("a");
  });

  it("UX-60 UX-04 ADR 0126: no delete button in read-only", () => {
    const host = render({ readOnly: true, onDelete: () => undefined });
    expect(bin(host, "Older")).toBeNull();
    expect(bin(host, "Newer")).toBeNull();
  });

  it("UX-60 ADR 0126: the bin tooltip shows on hover with no delay", () => {
    const host = render({ onDelete: () => undefined });
    const anchor = bin(host, "Older")?.closest(
      ".tooltip-anchor",
    ) as HTMLElement;
    act(() => {
      anchor.dispatchEvent(
        new MouseEvent("mouseover", {
          bubbles: true,
          relatedTarget: document.body,
        }),
      );
    });
    expect(host.querySelector('[role="tooltip"]')?.textContent).toBe(
      "Delete project",
    );
  });
});

describe("F-319 when the welcome screen shows", () => {
  const ready: WorkspaceStatus = { ...INITIAL_STATUS, storage: "ready" };
  const base = {
    readOnly: false,
    hasProject: false,
    started: true,
    status: ready,
  };
  const project = meta("a", "A", 1);

  it("F-319 UX-60: it shows once the app has started and nothing is open, opening or about to open", () => {
    expect(showWelcome(base)).toBe(true);
    expect(
      showWelcome({ ...base, status: { ...ready, projects: [project] } }),
    ).toBe(true);
  });

  it("F-319 UX-60: it doesn't flash before the stored projects are loaded and the first open has been tried", () => {
    expect(showWelcome({ ...base, started: false })).toBe(false);
    expect(
      showWelcome({ ...base, started: false, status: INITIAL_STATUS }),
    ).toBe(false);
    expect(showWelcome({ ...base, status: INITIAL_STATUS })).toBe(false);
    expect(
      showWelcome({
        ...base,
        status: { ...ready, storage: "unavailable", storageError: "no" },
      }),
    ).toBe(false);
  });

  it("F-319 UX-60: it doesn't show while a project is open or opening, or after an open failed", () => {
    expect(showWelcome({ ...base, hasProject: true })).toBe(false);
    expect(
      showWelcome({ ...base, status: { ...ready, current: project } }),
    ).toBe(false);
    expect(
      showWelcome({
        ...base,
        status: { ...ready, opening: { project, progress: null } },
      }),
    ).toBe(false);
    expect(
      showWelcome({
        ...base,
        status: { ...ready, openError: { project, message: "gone" } },
      }),
    ).toBe(false);
  });

  it("F-319 UX-60 UX-04: read-only shows it only when projects are stored, where New project, Import and the dialogs are unavailable (ADR 0112)", () => {
    expect(showWelcome({ ...base, readOnly: true })).toBe(false);
    expect(
      showWelcome({
        ...base,
        readOnly: true,
        status: { ...ready, projects: [project] },
      }),
    ).toBe(true);
  });
});
