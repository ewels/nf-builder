// @vitest-environment jsdom
import type { ModuleSpecView } from "@nf-builder/engine";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ModuleSpecForm } from "../src/module-spec/module-spec-pane";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mounted: (() => void)[] = [];
afterEach(() => {
  for (const unmount of mounted.splice(0)) unmount();
  document.body.replaceChildren();
});

const VIEW: ModuleSpecView = {
  path: "modules/local/x/meta.yml",
  kind: "Process",
  name: "local/x",
  description: "Does x",
  keywords: ["count", "lines"],
  authors: ["@nf-builder"],
  maintainers: [],
  tools: [
    {
      name: "wc",
      pointer: ["tools", 0, "wc"],
      fields: {
        description: "Print counts",
        homepage: "https://example.org",
        licence: ["GPL-3.0-or-later"],
      },
    },
  ],
  inputs: [],
  outputs: [],
  topics: [],
  editable: true,
  update: { available: true, definition: "d", differs: true },
};

function render(
  view: ModuleSpecView,
  extra: { readOnly?: boolean; onUpdate?: () => void } = {},
): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() =>
    root.render(
      <ModuleSpecForm
        view={view}
        readOnly={extra.readOnly}
        onSet={() => {}}
        onUpdate={extra.onUpdate ?? (() => {})}
      />,
    ),
  );
  mounted.push(() => act(() => root.unmount()));
  return host;
}

describe("F-716 meta.yml form", () => {
  it("F-716 step 1 FI-20 FI-21: the update banner shows only when update.differs, Review update calls onUpdate; Module and Tools are cards with form rows; empty tool fields show 'Not set'; Tools head has Add tool; each tool has Remove tool", () => {
    const onUpdate = vi.fn();
    const host = render(VIEW, { onUpdate });
    const banner = host.querySelector(".notice");
    expect(banner?.textContent).toContain(
      "Inputs and outputs differ from the process. Update them from main.nf?",
    );
    const review = [...host.querySelectorAll("button")].find(
      (b) => b.textContent === "Review update",
    ) as HTMLButtonElement;
    act(() => review.click());
    expect(onUpdate).toHaveBeenCalledTimes(1);
    // banner comes before the Module card
    const moduleCard = host.querySelector('section.card[aria-label="Module"]');
    expect(moduleCard?.querySelector(".caps")?.textContent).toBe("Module");
    expect(
      (banner as Element).compareDocumentPosition(moduleCard as Element) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(moduleCard?.querySelectorAll(".form-row").length).toBe(5);
    expect(host.querySelector('input[placeholder="Add keyword"]')).toBeTruthy();
    expect(
      host
        .querySelector('[role="group"][aria-label="Keywords"]')
        ?.textContent?.includes("count"),
    ).toBe(true);
    const tools = host.querySelector('section.card[aria-label="Tools"]');
    expect(tools?.querySelector(".caps")?.textContent).toBe("Tools");
    expect(
      [...(tools?.querySelectorAll("button") ?? [])].map((b) =>
        b.textContent?.trim(),
      ),
    ).toEqual(expect.arrayContaining(["Add tool", "Remove tool"]));
    const doc = tools?.querySelector(
      'input[aria-label="Documentation of wc"]',
    ) as HTMLInputElement;
    expect(doc.placeholder).toBe("Not set");
    expect(
      [...(tools?.querySelectorAll(".form-row > label") ?? [])].map(
        (l) => l.textContent,
      ),
    ).toEqual([
      "Description",
      "Homepage",
      "Documentation",
      "Development URL",
      "Licences",
      "DOI",
      "Identifier",
    ]);
    expect(
      tools?.querySelector('button[aria-label="Remove tool wc"]'),
    ).toBeTruthy();
    // no banner when the YAML matches the process
    const calm = render({
      ...VIEW,
      update: { available: true, definition: "d", differs: false },
    });
    expect(calm.querySelector(".notice")).toBeNull();
  });

  it("F-716 step 1 FI-21: Update from process stays in the Inputs head, disabled with the reason when unavailable", () => {
    const host = render({
      ...VIEW,
      update: { available: false, reason: "No process here." },
    });
    expect(host.querySelector(".notice")).toBeNull();
    const inputs = host.querySelector('section.card[aria-label="Inputs"]');
    const button = inputs?.querySelector(
      'button[data-action="update-from-process"]',
    ) as HTMLButtonElement;
    expect(button.textContent?.trim()).toBe("Update from process");
    expect(button.disabled).toBe(true);
    expect(button.title).toBe("No process here.");
  });
});
