// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ReadOnlyNoteView } from "../src/read-only/read-only-note";
import { AppHeader } from "../src/shell/app-header";

const props = {
  languageVersions: ["26.10"],
  projectControls: null,
  saveLabel: "Saved in this browser",
  saved: true,
  saveFailed: null,
  history: null,
  onNewProject: () => undefined,
  onImport: () => undefined,
  onExport: () => undefined,
  canExport: true,
} as const;

function header(readOnly: boolean): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(
    <AppHeader {...props} readOnly={readOnly} />,
  );
  return host;
}

describe("F-708 header brand and read-only badge", () => {
  it("F-708 UX-01: the Nextflow mark is an image named Nextflow beside the nf-builder heading, painted with currentColor", () => {
    const host = header(false);
    const mark = host.querySelector('svg[role="img"]');
    expect(mark?.getAttribute("aria-label")).toBe("Nextflow");
    expect(mark?.getAttribute("fill")).toBe("currentColor");
    expect(mark?.getAttribute("viewBox")).toBe("0 0 251 251");
    expect(mark?.getAttribute("focusable")).toBe("false");
    expect(mark?.querySelectorAll("path")).toHaveLength(4);
    const brand = host.querySelector(".brand");
    expect(brand?.contains(mark ?? null)).toBe(true);
    expect(brand?.querySelector("h1")?.textContent).toBe("nf-builder");
    expect(host.querySelector(".read-only-badge")).toBeNull();
  });

  it("F-708 UX-04: read-only adds a Read-only badge that is text, not a control", () => {
    const badge = header(true).querySelector(".read-only-badge");
    expect(badge?.textContent).toBe("Read-only");
    expect(badge?.classList.contains("badge-info")).toBe(true);
    expect(badge?.hasAttribute("tabindex")).toBe(false);
    expect(badge?.closest("button, a, [tabindex]")).toBeNull();
  });

  it("F-713 step 2 UX-01: ghost, ghost, primary Export .zip with svg; Undo and Redo icon buttons beside the save state; two dividers", () => {
    const history = (
      <div className="history-controls">
        <button type="button" aria-label="Undo" />
        <button type="button" aria-label="Redo" />
        <span role="status" aria-live="polite" />
      </div>
    );
    const host = document.createElement("div");
    host.innerHTML = renderToStaticMarkup(
      <AppHeader {...props} history={history} />,
    );
    const buttons = [...host.querySelectorAll(".header-actions > button")];
    expect(buttons.map((b) => b.textContent)).toEqual([
      "New project…",
      "Import",
      "Export .zip",
    ]);
    expect(buttons.map((b) => b.className)).toEqual([
      "btn btn-ghost",
      "btn btn-ghost",
      "btn btn-primary",
    ]);
    expect(buttons[2]?.querySelector("svg")).not.toBeNull();
    expect(host.querySelectorAll(".header-divider")).toHaveLength(2);
    const save = host.querySelector(".save-state");
    expect(save?.textContent).toBe("Saved in this browser");
    expect(save?.querySelector("svg")).not.toBeNull();
    expect(save?.nextElementSibling?.className).toBe("history-controls");
    expect(
      host.querySelector(".history-controls")?.querySelectorAll("button"),
    ).toHaveLength(2);
    expect(host.querySelector(".version-picker")?.textContent).toContain(
      "Nextflow",
    );
  });

  it("F-209 QA-10 F-713: the history controls keep their place after the save state whether or not the save failed, so the live region is not remounted", () => {
    const history = <span role="status" />;
    const slot = (saveFailed: string | null) => {
      const tree = AppHeader({
        ...props,
        history,
        saveFailed,
      }) as unknown as { props: { children: unknown[] } };
      return tree.props.children.flat();
    };
    expect(slot(null).indexOf(history)).toBeGreaterThan(0);
    expect(slot(null).indexOf(history)).toBe(slot("full").indexOf(history));
  });

  it("F-708 UX-04: the read-only note has a hidden info icon before its focusable text", () => {
    const host = document.createElement("div");
    host.innerHTML = renderToStaticMarkup(<ReadOnlyNoteView readOnly />);
    const icon = host.querySelector(
      ".read-only-note > svg, .read-only-note > span",
    );
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
    expect(icon?.nextElementSibling?.tagName).toBe("P");
    expect(host.querySelector("p")?.getAttribute("tabindex")).toBe("-1");
  });
});

describe("F-714 slim header", () => {
  it('F-714 step 1 UX-01: the slim header has the mark, "No project open", New project…, Import and Theme, and no switcher, save state, Undo, Export or version', () => {
    const host = document.createElement("div");
    host.innerHTML = renderToStaticMarkup(
      <AppHeader
        {...props}
        slim
        projectControls={
          <button type="button" className="project-switcher-button">
            No project
          </button>
        }
        history={<button type="button" aria-label="Undo" />}
      />,
    );
    expect(host.querySelector(".brand svg")?.getAttribute("aria-label")).toBe(
      "Nextflow",
    );
    expect(host.querySelector(".brand h1")?.textContent).toBe("nf-builder");
    expect(host.querySelector(".header-status")?.textContent).toBe(
      "No project open",
    );
    const buttons = [...host.querySelectorAll("button")].map(
      (b) => b.textContent,
    );
    expect(buttons).toEqual(["New project…", "Import", ""]);
    expect(
      [...host.querySelectorAll(".header-actions button")].every((b) =>
        b.classList.contains("btn-ghost"),
      ),
    ).toBe(true);
    expect(host.querySelector(".theme-control")).not.toBeNull();
    for (const absent of [
      ".project-switcher-button",
      ".save-state",
      '[aria-label="Undo"]',
      ".version-picker",
    ])
      expect(host.querySelector(absent), absent).toBeNull();
    expect(host.textContent).not.toContain("Export");
  });
});
