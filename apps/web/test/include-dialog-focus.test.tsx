// @vitest-environment jsdom
import type { PipelineReviewResult } from "@nf-builder/engine";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IncludeDialog } from "../src/palette/include-dialog";
import type {
  GithubPipelineView,
  PipelineState,
} from "../src/palette/use-github-pipeline";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const review = {
  revision: 1,
  entry: "main.nf",
  folder: "pipelines/greetings",
  names: { workflow: "GREETINGS", param: "greetings", type: "GreetingsParams" },
  params: [{ name: "names", type: "String", value: null, required: true }],
  configs: [],
  reads: [],
  declarationsNote: null,
} as PipelineReviewResult;

const reviewing: PipelineState = {
  status: "reviewing",
  // biome-ignore lint/suspicious/noExplicitAny: the listing isn't read
  listed: { plan: { files: [] } } as any,
  files: [],
  review,
  ticked: new Set(),
  declined: new Set(),
  progress: null,
};

const included = vi.fn();
vi.mock("../src/palette/use-github-pipeline", async (original) => ({
  ...(await original<typeof import("../src/palette/use-github-pipeline")>()),
  // a view whose Review goes straight to the review step and whose Back returns to step 1
  useGithubPipeline: (): GithubPipelineView => {
    const [state, setState] = useState<PipelineState>({ status: "idle" });
    return {
      state,
      repo: "example/greetings",
      ref: "",
      setRepo: () => undefined,
      setRef: () => undefined,
      review: async () => setState(reviewing),
      include: async () => included(),
      toggleConfig: () => undefined,
      toggleDeclare: () => undefined,
      back: () => setState({ status: "idle" }),
      cancel: () => undefined,
    };
  },
}));

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  included.mockClear();
});

const button = (name: string) =>
  [...host.querySelectorAll("button")].find((b) => b.textContent === name) as
    | HTMLButtonElement
    | undefined;
const click = (name: string) =>
  act(async () => {
    button(name)?.click();
  });

describe("F-414 include dialog focus", () => {
  it("F-414 QA-11 UX-15: entering the review focuses its Params heading, so a second Enter on Review doesn't include; Back focuses the Repository field", async () => {
    await act(async () =>
      root.render(
        <IncludeDialog
          pick={{
            item: { key: "include-pipeline", label: "Include pipeline" },
            kind: "pipeline",
            candidates: [],
            at: null,
          }}
        />,
      ),
    );
    // no candidates: the dialog opens on the GitHub route, step 1
    expect(host.querySelector("h3")).toBeNull();
    await click("Review");
    const heading = host.querySelector("h3.include-heading");
    expect(heading?.textContent).toBe("Params");
    expect(heading?.getAttribute("tabindex")).toBe("-1");
    expect(document.activeElement).toBe(heading);
    expect(included).not.toHaveBeenCalled();
    // a second Enter lands on the heading, not on a button
    await act(async () => {
      for (const type of ["keydown", "keypress", "keyup"])
        heading?.dispatchEvent(
          new KeyboardEvent(type, { key: "Enter", bubbles: true }),
        );
    });
    expect(included).not.toHaveBeenCalled();
    expect(host.querySelector("h3.include-heading")).toBe(heading);
    await click("Back");
    expect(button("Review")).toBeDefined();
    expect(document.activeElement).toBe(
      host.querySelector("input[placeholder='owner/name or URL']"),
    );
  });
});
