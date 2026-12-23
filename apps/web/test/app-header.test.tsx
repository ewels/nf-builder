// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ReadOnlyNoteView } from "../src/read-only/read-only-note";
import { AppHeader, WelcomeHeader } from "../src/shell/app-header";
import { pageStore } from "../src/shell/page-store";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const noop = () => undefined;

const props = {
  projectControls: null,
  saveLabel: "Saved in this browser",
  saved: true,
  saveFailed: null,
  history: null,
  onExportNow: () => undefined,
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
    expect(badge?.classList.contains("badge-neutral")).toBe(true);
    expect(badge?.hasAttribute("tabindex")).toBe(false);
    expect(badge?.closest("button, a, [tabindex]")).toBeNull();
  });

  it("UX-01 ADR-0123: neither the project header nor the slim header has an Import button", () => {
    expect(header(false).textContent).not.toContain("Import");
    const slim = document.createElement("div");
    slim.innerHTML = renderToStaticMarkup(
      <WelcomeHeader onNewProject={noop} />,
    );
    expect(slim.textContent).not.toContain("Import");
  });

  it("F-719 step 2 F-713 UX-01: Docs and Theme are the only header actions; Undo and Redo stay beside the save state; one divider", () => {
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
    const actions = host.querySelector(".header-actions");
    expect(actions?.querySelectorAll(":scope > *")).toHaveLength(2);
    const docs = actions?.querySelector(":scope > a");
    expect(docs?.textContent).toBe("Docs (opens in a new tab)");
    expect(docs?.querySelector("svg")).not.toBeNull();
    expect(actions?.querySelector(".theme-control")).not.toBeNull();
    for (const gone of ["New project", "Export", "GitHub", "Nextflow version"])
      expect(host.textContent, gone).not.toContain(gone);
    expect(host.querySelector(".btn-primary")).toBeNull();
    expect(host.querySelectorAll(".header-divider")).toHaveLength(1);
    const save = host.querySelector(".save-state");
    expect(save?.textContent).toBe("Saved in this browser");
    expect(save?.querySelector("svg")).not.toBeNull();
    expect(save?.nextElementSibling?.className).toBe("history-controls");
    expect(
      host.querySelector(".history-controls")?.querySelectorAll("button"),
    ).toHaveLength(2);
    expect(host.querySelector(".version-picker")).toBeNull();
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

  it("F-708 F-717 UX-04: the read-only note is its focusable text alone (the ReadOnly artboard has no icon)", () => {
    const host = document.createElement("div");
    host.innerHTML = renderToStaticMarkup(<ReadOnlyNoteView readOnly />);
    expect(host.querySelector(".read-only-note svg")).toBeNull();
    expect(host.querySelector(".read-only-note")?.children).toHaveLength(1);
    expect(host.querySelector("p")?.getAttribute("tabindex")).toBe("-1");
  });

  it("F-717 step 3 UX-04 ADR-0103: read-only shows the mark, a visually hidden nf-builder heading, the switcher slot, a Read-only badge with a lock icon, a small secondary Export .zip and the theme button, and no visible save state, New project…, Import or version", () => {
    const host = document.createElement("div");
    host.innerHTML = renderToStaticMarkup(
      <AppHeader
        {...props}
        readOnly
        projectControls={<span className="slot">switcher</span>}
        onExportNow={() => undefined}
      />,
    );
    const heading = host.querySelector("h1");
    expect(heading?.textContent).toBe("nf-builder");
    expect(heading?.classList.contains("visually-hidden")).toBe(true);
    expect(host.querySelector(".brand svg")?.getAttribute("aria-label")).toBe(
      "Nextflow",
    );
    const order = [...(host.querySelector("header")?.children ?? [])].map(
      (el) => el.className.split(" ")[0],
    );
    expect(order.indexOf("brand")).toBeLessThan(order.indexOf("slot"));
    expect(order.indexOf("slot")).toBeLessThan(order.indexOf("badge"));
    expect(order.indexOf("badge")).toBeLessThan(order.indexOf("btn"));
    const badge = host.querySelector(".read-only-badge");
    expect(badge?.classList.contains("badge-neutral")).toBe(true);
    expect(badge?.querySelector("svg")).not.toBeNull();
    expect(badge?.textContent).toBe("Read-only");
    const exportButton = host.querySelector(".header-export");
    expect(exportButton?.textContent).toBe("Export .zip");
    expect(exportButton?.className).toContain("btn btn-secondary btn-sm");
    expect(exportButton?.querySelector("svg")).not.toBeNull();
    expect(exportButton?.hasAttribute("disabled")).toBe(false);
    expect(host.querySelector(".theme-control")).not.toBeNull();
    // the save state is for assistive technology and tests only: the artboard shows none
    expect(
      host.querySelector(".save-state")?.classList.contains("visually-hidden"),
    ).toBe(true);
    expect(host.querySelector(".version-picker")).toBeNull();
    expect(host.textContent).not.toContain("New project");
    expect(host.textContent).not.toContain("Import");
    const none = document.createElement("div");
    none.innerHTML = renderToStaticMarkup(
      <AppHeader {...props} readOnly canExport={false} />,
    );
    expect(none.querySelector(".header-export")?.hasAttribute("disabled")).toBe(
      true,
    );
  });
});

describe("F-714 slim header", () => {
  it('F-714 step 1 UX-01: the slim header has the mark, "No project open", New project… and Theme, and no switcher, save state, Undo, Export or version', () => {
    const host = document.createElement("div");
    host.innerHTML = renderToStaticMarkup(
      <WelcomeHeader onNewProject={noop} />,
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
    expect(buttons).toEqual(["New project…", ""]);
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

describe("F-402 header GitHub control", () => {
  const github = (
    <button type="button" className="gh-slot">
      GitHub
    </button>
  );
  it("F-402 UX-63: the github slot sits before Docs and Theme in the slim header, and not in the read-only one; the project header has none (the rail has it, F-719)", () => {
    const slim = document.createElement("div");
    slim.innerHTML = renderToStaticMarkup(
      <WelcomeHeader onNewProject={() => undefined} github={github} />,
    );
    const slimChildren = [...(slim.querySelector("header")?.children ?? [])];
    const at = slimChildren.findIndex((el) => el.className === "gh-slot");
    expect(at).toBeGreaterThan(0);
    expect(slimChildren[at + 1]?.textContent).toMatch(/^Docs/);
    expect(
      slimChildren[at + 2]?.querySelector(".theme-control"),
    ).not.toBeNull();
    expect(slimChildren).toHaveLength(at + 3);

    const slimReadOnly = document.createElement("div");
    slimReadOnly.innerHTML = renderToStaticMarkup(
      <WelcomeHeader onNewProject={() => undefined} readOnly github={github} />,
    );
    expect(slimReadOnly.querySelector(".gh-slot")).toBeNull();
  });
});

describe("ADR-0129 docs link", () => {
  it.each([
    ["the project header", <AppHeader key="h" {...props} />],
    ["the welcome header", <WelcomeHeader key="w" onNewProject={() => {}} />],
  ])(
    "UX-01 ADR-0129: %s links to the published docs in a new tab",
    (_, header) => {
      const html = renderToStaticMarkup(header);
      expect(html).toMatch(
        /<a class="btn btn-ghost[^"]*" href="https:\/\/ewels\.github\.io\/nf-builder" target="_blank" rel="noopener noreferrer">(<svg.*?<\/svg>)?Docs<span class="visually-hidden"> \(opens in a new tab\)<\/span><\/a>/,
      );
    },
  );

  it("UX-04 ADR-0129: the read-only headers have no Docs link", () => {
    for (const header of [
      <AppHeader key="h" {...props} readOnly />,
      <WelcomeHeader key="w" onNewProject={() => {}} readOnly />,
    ])
      expect(renderToStaticMarkup(header)).not.toContain("Docs");
  });
});

describe("UX-01 header brand button", () => {
  it("UX-01: with a project open the mark and name are a button inside the h1 that opens the Workflow page", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    act(() => root.render(<AppHeader {...props} />));
    const button = host.querySelector<HTMLButtonElement>("h1 button");
    expect(button?.textContent).toBe("nf-builder");
    expect(button?.querySelector('svg[aria-label="Nextflow"]')).not.toBeNull();
    expect(button?.getAttribute("type")).toBe("button");
    expect(button?.hasAttribute("aria-label")).toBe(false);
    act(() => pageStore.getState().open("settings"));
    act(() => button?.click());
    expect(pageStore.getState().page).toBe("workflow");
    act(() => root.unmount());
    host.remove();
    pageStore.getState().reset();
  });

  it("UX-01: the welcome and read-only headers have no brand button", () => {
    const slim = document.createElement("div");
    slim.innerHTML = renderToStaticMarkup(
      <WelcomeHeader onNewProject={noop} />,
    );
    for (const host of [slim, header(true)]) {
      expect(host.querySelector(".brand button")).toBeNull();
      expect(host.querySelector("h1 button")).toBeNull();
    }
  });
});
