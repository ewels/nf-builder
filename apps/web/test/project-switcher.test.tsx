// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ProjectSwitcher } from "../src/project/project-switcher";
import type { ProjectMeta } from "../src/workspace/types";

const meta: ProjectMeta = {
  id: "a",
  name: "Alpha",
  languageVersion: "26.10",
  createdAt: 1,
  updatedAt: 1,
  openedAt: 1,
};
const noop = () => undefined;
const html = (over: Partial<Parameters<typeof ProjectSwitcher>[0]> = {}) =>
  renderToStaticMarkup(
    <ProjectSwitcher
      projects={[meta]}
      current={meta}
      onOpen={noop}
      onNew={noop}
      onClose={noop}
      onRename={noop}
      onDelete={noop}
      onExport={noop}
      canExport
      onExportAll={noop}
      onAddDocs={noop}
      initiallyOpen
      {...over}
    />,
  );

describe("F-606 project switcher", () => {
  it("F-606 FI-43: Add docs publishing… shows for an open project and not in read-only", () => {
    expect(html()).toMatch(/>Add docs publishing…</);
    expect(html()).not.toMatch(/disabled=""[^>]*>Add docs publishing…/);
    expect(html({ current: null })).toMatch(
      /disabled=""[^>]*>Add docs publishing…/,
    );
    expect(html({ readOnly: true })).not.toContain("Add docs publishing…");
  });

  it("F-607 FI-50: Add metro map… shows only without a map and not in read-only", () => {
    const on = { onAddMetro: noop };
    expect(html(on)).toMatch(/>Add metro map…</);
    expect(html({ ...on, hasMetroMap: true })).not.toContain("Add metro map…");
    expect(html({ ...on, readOnly: true })).not.toContain("Add metro map…");
    expect(html({ ...on, current: null })).toMatch(
      /disabled=""[^>]*>Add metro map…/,
    );
  });
});

describe("F-714 project switcher close", () => {
  it("F-714 step 2 UX-01: Close project is in the panel after New project…, disabled with no project, and calls onClose", () => {
    const panel = html();
    expect(panel.indexOf(">New project…<")).toBeGreaterThan(-1);
    expect(panel.indexOf(">Close project<")).toBeGreaterThan(
      panel.indexOf(">New project…<"),
    );
    expect(panel.indexOf(">Close project<")).toBeLessThan(
      panel.indexOf(">Rename project…<"),
    );
    expect(panel).not.toMatch(/disabled=""[^>]*>Close project/);
    expect(html({ current: null })).toMatch(/disabled=""[^>]*>Close project/);
    expect(html({ readOnly: true })).not.toContain("Close project");
  });
});

describe("F-404 UX-62 ADR-0123 project switcher Export project…", () => {
  it("F-404 UX-62: Export project… sits just before Export all projects…, is disabled when export is, and shows for every project", () => {
    const panel = html();
    expect(panel.indexOf(">Export project…<")).toBeGreaterThan(-1);
    expect(panel.indexOf(">Export project…<")).toBeLessThan(
      panel.indexOf(">Export all projects…<"),
    );
    expect(panel).not.toMatch(/disabled=""[^>]*>Export project…/);
    expect(html({ canExport: false })).toMatch(
      /disabled=""[^>]*>Export project…/,
    );
    expect(html({ readOnly: true })).not.toContain("Export project…");
  });

  it("F-404 UX-62: clicking Export project… calls onExport once", async () => {
    const { createRoot } = await import("react-dom/client");
    const { act } = await import("react");
    const onExport = vi.fn();
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    await act(async () => {
      root.render(
        <ProjectSwitcher
          projects={[meta]}
          current={meta}
          onOpen={noop}
          onNew={noop}
          onClose={noop}
          onRename={noop}
          onDelete={noop}
          onExport={onExport}
          canExport
          onExportAll={noop}
          onAddDocs={noop}
          initiallyOpen
        />,
      );
    });
    const button = [...host.querySelectorAll("button")].find(
      (b) => b.textContent === "Export project…",
    );
    await act(async () => button?.click());
    expect(onExport).toHaveBeenCalledTimes(1);
    await act(async () => root.unmount());
    host.remove();
  });
});

describe("UX-01 ADR 0126 project switcher regrouping and Open project fly-out", () => {
  const beta: ProjectMeta = { ...meta, id: "b", name: "Beta" };
  const mountSwitcher = async (
    over: Partial<Parameters<typeof ProjectSwitcher>[0]> = {},
  ) => {
    const { createRoot } = await import("react-dom/client");
    const { act } = await import("react");
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(
        <ProjectSwitcher
          projects={[meta, beta]}
          current={meta}
          onOpen={noop}
          onNew={noop}
          onClose={noop}
          onRename={noop}
          onDelete={noop}
          onExport={noop}
          canExport
          onExportAll={noop}
          onAddDocs={noop}
          initiallyOpen
          {...over}
        />,
      );
    });
    const find = (text: string) =>
      [...host.querySelectorAll("button")].find((b) =>
        b.textContent?.startsWith(text),
      ) as HTMLButtonElement;
    const key = (target: Element, k: string) =>
      act(async () => {
        target.dispatchEvent(
          new KeyboardEvent("keydown", { key: k, bubbles: true }),
        );
      });
    const cleanup = async () => {
      await act(async () => root.unmount());
      host.remove();
    };
    return { host, find, key, act, cleanup };
  };

  it("UX-01 ADR 0126: order is New project…, Open project, separator, the open project's actions, separator, Export all projects…", () => {
    const panel = html();
    const at = (t: string) => panel.indexOf(t);
    expect(at(">New project…<")).toBeLessThan(at(">Open project<"));
    expect(at(">Open project<")).toBeLessThan(at(">Close project<"));
    expect(at(">Export project…<")).toBeLessThan(at(">Export all projects…<"));
    expect(panel.match(/role="separator"/g)).toHaveLength(2);
    expect(panel.indexOf('role="separator"')).toBeGreaterThan(
      at(">Open project<"),
    );
    expect(panel.lastIndexOf('role="separator"')).toBeLessThan(
      at(">Export all projects…<"),
    );
    expect(panel.lastIndexOf('role="separator"')).toBeGreaterThan(
      at(">Export project…<"),
    );
    // no project names at the top level until the fly-out opens
    expect(panel.slice(panel.indexOf("project-panel"))).not.toContain("Alpha");
    expect(panel).not.toContain("aria-haspopup");
    expect(panel).toMatch(/aria-controls="[^"]+" aria-expanded="false"/);
    expect(html({ projects: [] })).toMatch(
      /aria-controls="[^"]+" aria-expanded="false" disabled=""/,
    );
  });

  it("UX-01 ADR 0126: clicking Open project opens the fly-out, and a name opens that project and closes the panel", async () => {
    const onOpen = vi.fn();
    const { host, find, act, cleanup } = await mountSwitcher({ onOpen });
    expect(host.querySelector(".project-submenu")).toBeNull();
    await act(async () => find("Open project").click());
    expect(find("Open project").getAttribute("aria-expanded")).toBe("true");
    const items = [...host.querySelectorAll(".project-submenu button")];
    expect(items.map((b) => b.textContent)).toEqual(["Alpha", "Beta"]);
    expect(items[0]?.getAttribute("aria-current")).toBe("true");
    expect(document.activeElement).toBe(items[0]);
    await act(async () => (items[1] as HTMLButtonElement).click());
    expect(onOpen).toHaveBeenCalledWith("b");
    expect(host.querySelector(".project-panel")?.hasAttribute("hidden")).toBe(
      true,
    );
    await cleanup();
  });

  it("UX-01 ADR 0126: hover opens the fly-out and leaving closes it; ArrowRight focuses it, ArrowLeft and Escape close only the submenu", async () => {
    const { host, find, key, act, cleanup } = await mountSwitcher();
    const wrap = host.querySelector(".project-open") as HTMLElement;
    await act(async () => {
      wrap.dispatchEvent(
        new MouseEvent("mouseover", {
          bubbles: true,
          relatedTarget: document.body,
        }),
      );
    });
    expect(host.querySelector(".project-submenu")).not.toBeNull();
    await act(async () => {
      wrap.dispatchEvent(
        new MouseEvent("mouseout", {
          bubbles: true,
          relatedTarget: document.body,
        }),
      );
    });
    expect(host.querySelector(".project-submenu")).toBeNull();

    const open = find("Open project");
    await act(async () => open.focus());
    await key(open, "ArrowRight");
    const items = [
      ...host.querySelectorAll<HTMLElement>(".project-submenu button"),
    ];
    expect(document.activeElement).toBe(items[0]);
    await key(items[0] as HTMLElement, "ArrowDown");
    expect(document.activeElement).toBe(items[1]);
    await key(items[1] as HTMLElement, "ArrowDown");
    expect(document.activeElement).toBe(items[0]);
    await key(items[0] as HTMLElement, "ArrowLeft");
    expect(host.querySelector(".project-submenu")).toBeNull();
    expect(document.activeElement).toBe(open);
    expect(host.querySelector(".project-panel")?.hasAttribute("hidden")).toBe(
      false,
    );
    await key(open, "ArrowRight");
    await key(document.activeElement as Element, "Escape");
    expect(host.querySelector(".project-submenu")).toBeNull();
    expect(host.querySelector(".project-panel")?.hasAttribute("hidden")).toBe(
      false,
    );
    await key(open, "Escape");
    expect(host.querySelector(".project-panel")?.hasAttribute("hidden")).toBe(
      true,
    );
    await cleanup();
  });

  it("UX-01 ADR 0126: top-level arrows skip the fly-out's buttons, and opening the panel focuses New project…", async () => {
    const { find, key, act, cleanup } = await mountSwitcher();
    const open = find("Open project");
    expect(document.activeElement).toBe(find("New project…"));
    await act(async () => open.click());
    await act(async () => open.focus());
    await key(open, "ArrowDown");
    expect(document.activeElement).toBe(find("Close project"));
    await key(find("Close project"), "ArrowUp");
    expect(document.activeElement).toBe(open);
    await cleanup();
  });

  it("UX-01 ADR 0126: aria-controls points at the fly-out, and Tab out of it closes it", async () => {
    const { host, find, act, cleanup } = await mountSwitcher();
    const open = find("Open project");
    await act(async () => open.click());
    const sub = host.querySelector(".project-submenu") as HTMLElement;
    expect(open.getAttribute("aria-controls")).toBe(sub.id);
    // focus moves inside: still open
    const first = sub.querySelector("button") as HTMLElement;
    await act(async () => open.focus());
    expect(host.querySelector(".project-submenu")).not.toBeNull();
    await act(async () => first.focus());
    expect(host.querySelector(".project-submenu")).not.toBeNull();
    // focus leaves to another item of the panel
    await act(async () => find("Close project").focus());
    expect(host.querySelector(".project-submenu")).toBeNull();
    expect(open.getAttribute("aria-expanded")).toBe("false");
    await cleanup();
  });

  it("UX-04 ADR 0126: read-only keeps the flat project list, with no separators or fly-out", () => {
    const panel = html({ readOnly: true });
    expect(panel).toContain(">Alpha<");
    expect(panel).not.toContain("Open project");
    expect(panel).not.toContain('role="separator"');
  });
});
