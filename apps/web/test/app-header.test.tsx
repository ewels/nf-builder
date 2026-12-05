// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ReadOnlyNoteView } from "../src/read-only/read-only-note";
import { AppHeader } from "../src/shell/app-header";

const props = {
  languageVersions: ["26.10"],
  projectControls: null,
  saveLabel: "Saved",
  saveFailed: null,
  storageWarning: null,
  storageNote: false,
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

  it("F-708 UX-01: the header buttons use the secondary small button classes", () => {
    const buttons = header(false).querySelectorAll(".header-actions > button");
    expect(buttons).toHaveLength(3);
    for (const button of buttons)
      expect(button.className).toBe("btn btn-secondary btn-sm");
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
