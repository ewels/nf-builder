// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type GithubPipelineView,
  useGithubPipeline,
} from "../src/palette/use-github-pipeline";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const calls = vi.hoisted(() => ({
  entry: [] as unknown[],
  review: [] as unknown[],
}));
const listed = {
  review: { input: { repo: { owner: "example", name: "greetings" } } },
  plan: { files: [{ path: "main.nf" }] },
};

vi.mock("../src/engine/engine-client", () => ({
  getEngine: () => ({
    pipelineEntry: async (r: unknown) => {
      calls.entry.push(r);
      return { kind: "entry", path: "main.nf" };
    },
    pipelineReview: async (r: unknown) => {
      calls.review.push(r);
      return { revision: 1, configs: [], reads: [] };
    },
  }),
}));
vi.mock("../src/import/github-import", () => ({ githubClient: () => ({}) }));
vi.mock("../src/import/pipeline-import", async (original) => ({
  ...(await original<typeof import("../src/import/pipeline-import")>()),
  listPipeline: async () => listed,
  // calls the page's check once, as the real download does
  fetchEntry: async (
    _c: unknown,
    _l: unknown,
    check: (paths: string[], files: unknown[]) => Promise<unknown>,
  ) => {
    await check(["main.nf"], []);
    return { entry: "main.nf", files: [] };
  },
  fetchConfigs: async () => [],
}));
vi.mock("../src/canvas/canvas-store", () => ({
  canvasStore: {
    getState: () => ({
      tabs: [
        { id: "main.nf#", kind: "workflow", path: "main.nf", workflow: null },
      ],
      activeTab: "main.nf#",
    }),
  },
}));

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

let view: GithubPipelineView | undefined;
function Probe() {
  view = useGithubPipeline(null, () => undefined);
  return null;
}

describe("F-414 use-github-pipeline label", () => {
  it("F-414 IO-23: the entry check and the review are asked with the owner/name label, so refusals name the repository", async () => {
    await act(async () => root.render(<Probe />));
    await act(async () => view?.setRepo("example/greetings"));
    await act(async () => view?.review());
    expect(calls.entry[0]).toMatchObject({ label: "example/greetings" });
    expect(calls.review[0]).toMatchObject({ label: "example/greetings" });
  });
});
