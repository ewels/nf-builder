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

describe("F-319 welcome screen", () => {
  it("F-319 UX-60: a heading, the two sentences, and three buttons that open the dialog on their routes", () => {
    const onNew = vi.fn();
    const host = mount(
      <WelcomeScreen projects={[]} onNew={onNew} onOpen={() => undefined} />,
    );
    expect(host.querySelector("h2")?.textContent).toBe("Welcome to NF Builder");
    expect(host.textContent).toContain(
      "Build Nextflow pipelines visually in your browser. Projects are stored in this browser only.",
    );
    for (const [label, route] of [
      ["New project", "blank"],
      ["From template", "template"],
      ["Import", "import"],
    ] as const) {
      const b = button(host, label);
      expect(b, label).toBeDefined();
      act(() => b?.click());
      expect(onNew).toHaveBeenLastCalledWith(route);
    }
    expect(host.textContent).not.toContain("Projects in this browser");
  });

  it("F-319 UX-60: projects are listed by last opened, newest first, and Open opens one", () => {
    const onOpen = vi.fn();
    const host = mount(
      <WelcomeScreen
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

  it("F-319 UX-60 UX-04: it doesn't show read-only, where New project, Import and opening dialogs are unavailable", () => {
    expect(showWelcome({ ...base, readOnly: true })).toBe(false);
  });
});
