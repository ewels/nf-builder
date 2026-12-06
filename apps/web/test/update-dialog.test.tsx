// @vitest-environment jsdom
import type { ModuleSpecUpdatePreview } from "@nf-builder/engine";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const previews: (() => Promise<unknown>)[] = [];
const moduleSpecUpdatePreview = vi.fn(async () => {
  const next = previews.shift();
  return next ? next() : unchanged;
});
const unchanged: ModuleSpecUpdatePreview = {
  revision: 1,
  before: "a: 1\n",
  after: "a: 1\n",
  changed: false,
  definition: "A",
};
vi.mock("../src/engine/engine-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/engine/engine-client")>()),
  getEngine: () => ({ moduleSpecUpdatePreview }),
}));

import { canvasStore } from "../src/canvas/canvas-store";
import UpdateDialog, { UP_TO_DATE } from "../src/module-spec/update-dialog";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute("open");
  };
});

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  moduleSpecUpdatePreview.mockClear();
  previews.length = 0;
  canvasStore.setState({ summary: null });
});

const settle = async () => {
  for (let i = 0; i < 5; i++)
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
};

async function show(): Promise<void> {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root?.render(<UpdateDialog path="m/meta.yml" onClose={() => {}} />),
  );
  await settle();
}
const confirm = () =>
  [...document.querySelectorAll("button")].find(
    (b) => b.textContent === "Confirm",
  );

describe("F-604 update dialog", () => {
  it("F-604 FI-21: Confirm is disabled and the dialog says 'meta.yml already matches main.nf.' when unchanged", async () => {
    canvasStore.setState({ summary: { revision: 1 } as never });
    await show();
    expect(document.body.textContent).toContain(UP_TO_DATE);
    expect(UP_TO_DATE).toBe("meta.yml already matches main.nf.");
    expect(confirm()?.disabled).toBe(true);
    expect(document.querySelector(".unified-diff")).toBeNull();
  });

  it("F-712 step 4 F-604 FI-21: a changed preview shows a unified diff with the meta.yml path above it and enables Confirm", async () => {
    canvasStore.setState({ summary: { revision: 1 } as never });
    previews.push(async () => ({
      ...unchanged,
      changed: true,
      after: "a: 2\n",
    }));
    await show();
    expect(document.querySelector(".unified-diff")).not.toBeNull();
    // the meta.yml path sits above the unified diff (F-712)
    expect(
      document.querySelector("[data-testid=spec-diff] .unified-diff-path")
        ?.textContent,
    ).toBe("m/meta.yml");
    expect(document.querySelector(".diff-add .text")?.textContent).toBe("a: 2");
    expect(confirm()?.disabled).toBe(false);
  });

  it("F-604 FI-21: an answer for an older revision is dropped", async () => {
    canvasStore.setState({ summary: { revision: 2 } as never });
    previews.push(async () => ({ ...unchanged, revision: 1, changed: true }));
    await show();
    expect(confirm()?.disabled).toBe(true);
    expect(document.querySelector(".unified-diff")).toBeNull();
  });
});
