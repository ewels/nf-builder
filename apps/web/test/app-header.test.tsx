// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ReadOnlyNoteView } from "../src/read-only/read-only-note";
import { AppHeader, WelcomeHeader } from "../src/shell/app-header";

const props = {
  languageVersions: ["26.10"],
  projectControls: null,
  saveLabel: "Saved in this browser",
  saved: true,
  saveFailed: null,
  history: null,
  onNewProject: () => undefined,
  onExport: () => undefined,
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

  it("F-410 UX-63 ADR-0123: for a project linked to GitHub, View on GitHub is a ghost link that opens the repository in a new tab and there is no Export .zip", () => {
    const url = "https://github.com/acme/rnaseq/tree/main";
    const host = document.createElement("div");
    host.innerHTML = renderToStaticMarkup(
      <AppHeader {...props} githubUrl={url} />,
    );
    const link = host.querySelector<HTMLAnchorElement>(".header-actions > a");
    expect(link?.textContent).toBe("View on GitHub (opens in a new tab)");
    expect(link?.getAttribute("href")).toBe(url);
    expect(link?.getAttribute("target")).toBe("_blank");
    expect(link?.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link?.className).toBe("btn btn-ghost");
    expect(link?.querySelector("svg")).not.toBeNull();
    expect(host.textContent).not.toContain("Export .zip");
    expect(host.querySelector(".btn-primary")).toBeNull();
  });

  it("UX-01 ADR-0123: neither the project header nor the slim header has an Import button", () => {
    expect(header(false).textContent).not.toContain("Import");
    const slim = document.createElement("div");
    slim.innerHTML = renderToStaticMarkup(
      <WelcomeHeader onNewProject={props.onNewProject} />,
    );
    expect(slim.textContent).not.toContain("Import");
  });

  it("F-713 step 2 UX-01: ghost New project…, primary Export .zip with svg; Undo and Redo icon buttons beside the save state; two dividers", () => {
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
      "Export .zip",
    ]);
    expect(buttons.map((b) => b.className)).toEqual([
      "btn btn-ghost",
      "btn btn-primary",
    ]);
    expect(buttons[1]?.querySelector("svg")).not.toBeNull();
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
      <WelcomeHeader onNewProject={props.onNewProject} />,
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
  const order = (host: HTMLElement) =>
    [...(host.querySelector("header")?.children ?? [])].map(
      (el) => el.className.split(" ")[0],
    );
  it("F-402 UX-63: the github slot sits after the last divider and before the version picker in the full header, before Docs and Theme in the slim header, and not at all in the read-only header", () => {
    const full = document.createElement("div");
    full.innerHTML = renderToStaticMarkup(
      <AppHeader {...props} github={github} />,
    );
    const o = order(full);
    expect(o.lastIndexOf("header-divider")).toBeLessThan(o.indexOf("gh-slot"));
    expect(o.indexOf("gh-slot")).toBeLessThan(o.indexOf("version-picker"));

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

    const readOnly = document.createElement("div");
    readOnly.innerHTML = renderToStaticMarkup(
      <AppHeader {...props} readOnly github={github} />,
    );
    expect(readOnly.querySelector(".gh-slot")).toBeNull();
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
        /<a class="btn btn-ghost[^"]*" href="https:\/\/ewels\.github\.io\/nf-builder" target="_blank" rel="noopener noreferrer">Docs<span class="visually-hidden"> \(opens in a new tab\)<\/span><\/a>/,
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
