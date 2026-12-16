// @vitest-environment jsdom
import type { ImportSummary } from "@nf-builder/sources";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { GithubImportView } from "../src/import/use-github-import";
import { ImportReview } from "../src/project/import-review";
import { NewProjectDialog } from "../src/project/new-project-dialog";
import type { ZipImportState, ZipImportView } from "../src/project/zip-import";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

beforeAll(() => {
  // jsdom has no modal dialog
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute("open");
  };
});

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

const summary: ImportSummary = {
  source: "x.zip",
  stripped: null,
  files: 22,
  bytes: 30562,
  skipped: [
    { reason: "ignored", count: 12, bytes: 6083492, paths: ["data/a.fq"] },
  ],
  ignore: "data/\n",
  ignoreProblems: [],
};
const ready: ZipImportState = {
  status: "ready",
  name: "x.zip",
  id: "s1",
  ignore: "data/\n",
  updating: false,
  summary,
  backup: null,
};
const zipView = (state: ZipImportState): ZipImportView => ({
  state,
  choose: () => undefined,
  setIgnore: () => undefined,
  reset: () => undefined,
});
const github: GithubImportView = {
  state: { status: "idle" },
  identity: "",
  repo: "",
  ref: "",
  setRepo: () => undefined,
  setRef: () => undefined,
  setIgnore: () => undefined,
  review: async () => undefined,
  reset: () => undefined,
};

describe("F-319 import review", () => {
  it("F-712 step 3 F-319 UX-61 IO-12: the Review page holds the badges, the skipped groups and the ignore list", () => {
    const host = mount(
      <ImportReview source="zip" zip={zipView(ready)} github={github} />,
    );
    expect(host.textContent).toContain("22 files");
    expect(host.textContent).toContain("12 skipped");
    expect(host.textContent).toContain("31 kB");
    expect(host.textContent).toContain("Matched the ignore list");
    expect(host.querySelector("textarea")?.value).toBe("data/\n");
  });

  it("F-319 UX-61: the dialog goes Source, Review (with Back and Create), and Back returns to Source", () => {
    const host = mount(
      <NewProjectDialog
        languageVersions={["26.10"]}
        useTemplates={() => ({
          state: { status: "loading" },
          reload: () => {},
        })}
        useZipImport={() => zipView(ready)}
        useGithubImport={() => github}
        onImportGithub={async () => undefined}
        initialRoute="import"
        onCreate={vi.fn(async () => undefined)}
        onRestore={async () => undefined}
        onClose={() => undefined}
      />,
    );
    const buttons = () =>
      [...host.querySelectorAll("button")].map((b) => b.textContent);
    expect(buttons()).toContain("Review");
    expect(host.querySelector("#import-review-title")).toBeNull();
    const review = [...host.querySelectorAll("button")].find(
      (b) => b.textContent === "Review",
    ) as HTMLButtonElement;
    act(() => review.click());
    expect(host.querySelector("#import-review-title")?.textContent).toBe(
      "Review",
    );
    expect(buttons()).toContain("Back");
    expect(buttons()).toContain("Create");
    const back = [...host.querySelectorAll("button")].find(
      (b) => b.textContent === "Back",
    ) as HTMLButtonElement;
    act(() => back.click());
    expect(host.querySelector("#import-review-title")).toBeNull();
    expect(buttons()).toContain("Review");
  });

  it("F-319 UX-61 IO-12: Create with a limit breached says so and offers Add ignore patterns, which focuses the ignore list", async () => {
    const ghReady: GithubImportView = {
      ...github,
      repo: "nf-core/big",
      state: {
        status: "ready",
        review: {} as never,
        ignore: "work/\n",
        plan: {
          files: [],
          summary,
          breaches: [{ limit: "files", actual: 25_000, max: 20_000 }],
          hasNextflow: true,
        },
      },
    };
    const host = mount(
      <NewProjectDialog
        languageVersions={["26.10"]}
        useTemplates={() => ({
          state: { status: "loading" },
          reload: () => {},
        })}
        useZipImport={() => zipView({ status: "empty" })}
        useGithubImport={() => ghReady}
        onImportGithub={async () => undefined}
        initialRoute="import"
        initialSource="github"
        initialStep="review"
        onCreate={async () => undefined}
        onRestore={async () => undefined}
        onClose={() => undefined}
      />,
    );
    const create = [...host.querySelectorAll("button")].find(
      (b) => b.textContent === "Create",
    ) as HTMLButtonElement;
    await act(async () => create.click());
    const add = [...host.querySelectorAll("button")].find(
      (b) => b.textContent === "Add ignore patterns",
    ) as HTMLButtonElement;
    expect(add).toBeDefined();
    await act(async () => add.click());
    expect(document.activeElement).toBe(host.querySelector(".import-ignore"));
  });
});
