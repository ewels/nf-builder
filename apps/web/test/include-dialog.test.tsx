import type {
  IncludeCandidate,
  PipelineReviewResult,
} from "@nf-builder/engine";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  GithubButtons,
  GithubRepoStep,
  IncludeDialog,
  PipelineReviewStep,
} from "../src/palette/include-dialog";
import {
  type GithubPipelineView,
  offeredDeclarations,
} from "../src/palette/use-github-pipeline";

const candidates: IncludeCandidate[] = [
  { path: "lib.nf", name: "shout", kind: "function" },
  { path: "modules/local/say/main.nf", name: "SAY", kind: "process" },
];
const html = (kind: "include" | "pipeline", list = candidates) =>
  renderToStaticMarkup(
    <IncludeDialog
      pick={{
        item: { key: "include", label: "Include" },
        kind,
        candidates: list,
        at: null,
      }}
    />,
  );

describe("F-314 include dialog", () => {
  it("F-314 QA-11: the picker is a labelled listbox of what the worker found, with Cancel and a confirming button", () => {
    const out = html("include");
    expect(out).toContain("<dialog");
    expect(out).toMatch(/<h2 id="[^"]+">Include<\/h2>/);
    const titleId = /<h2 id="([^"]+)"/.exec(out)?.[1];
    const noteId = /<p id="([^"]+)"/.exec(out)?.[1];
    const listbox = /<div[^>]*role="listbox"[^>]*>/.exec(out)?.[0] ?? "";
    expect(listbox).toContain("--rows:3");
    expect(out.match(/role="option"/g)).toHaveLength(2);
    // the title names the list; the instructions describe it
    expect(listbox).toContain(`aria-labelledby="${titleId}"`);
    expect(listbox).toContain(`aria-describedby="${noteId}"`);
    expect(out).toContain("shout (function) from lib.nf");
    expect(out).toContain("SAY (process) from modules/local/say/main.nf");
    expect(out).toContain("Cancel");
  });

  it("F-314: the pipeline picker lists scripts by path and says the pipeline is called", () => {
    const out = html("pipeline", [
      { path: "pipelines/greet/main.nf", name: "workflow", kind: "pipeline" },
    ]);
    expect(out).toContain("Include pipeline");
    expect(out).toContain(">pipelines/greet/main.nf<");
    expect(out).toContain("It is called from this workflow.");
  });
});

const review: PipelineReviewResult = {
  revision: 1,
  entry: "main.nf",
  folder: "pipelines/greetings",
  names: { workflow: "GREETINGS", param: "greetings", type: "GreetingsParams" },
  params: [
    { name: "names", type: "String", value: null, required: true },
    { name: "greeting", type: "String", value: "'hello'", required: false },
  ],
  configs: [
    { path: "conf/base.config", ticked: true, warnings: [] },
    {
      path: "conf/test.config",
      ticked: false,
      warnings: ["Test profiles' params don't reach an included pipeline."],
    },
    { path: "conf/modules.config", ticked: true, warnings: [] },
  ],
  reads: [
    {
      name: "outdir",
      configs: ["conf/modules.config"],
      kind: "declare",
      row: { origin: null, name: "outdir", type: "String", value: "'results'" },
    },
    {
      name: "names",
      configs: ["conf/test.config"],
      kind: "nested",
      row: null,
    },
  ],
  declarationsNote: null,
};

const view = (state: GithubPipelineView["state"]): GithubPipelineView => ({
  state,
  repo: "example/greetings",
  ref: "",
  setRepo() {},
  setRef() {},
  async review() {},
  async include() {},
  toggleConfig() {},
  toggleDeclare() {},
  back() {},
  cancel() {},
});

const noop = () => {};
const reviewing = (ticked: string[], declined: string[] = []) =>
  renderToStaticMarkup(
    <PipelineReviewStep
      view={view({
        status: "reviewing",
        // biome-ignore lint/suspicious/noExplicitAny: the listing isn't rendered
        listed: null as any,
        files: [],
        review,
        ticked: new Set(ticked),
        declined: new Set(declined),
        progress: null,
      })}
      count={12}
    />,
  );

describe("F-414 include dialog, GitHub route", () => {
  it("F-414 UX-12 QA-11: Include from group, opening on GitHub when nothing is listed", () => {
    const out = html("pipeline", []);
    expect(out).toContain('aria-label="Include from"');
    expect(out).toContain("This project");
    expect(out).toContain("GitHub");
    expect(out).toContain("owner/name or URL");
    expect(out).not.toContain('role="listbox"');
    // with candidates it opens on This project
    expect(
      html("pipeline", [
        { path: "pipelines/greet/main.nf", name: "workflow", kind: "pipeline" },
      ]),
    ).toContain('role="listbox"');
    // the include picker for processes has no source group
    expect(html("include")).not.toContain('aria-label="Include from"');
  });

  it("F-414 IO-10: step 1 has Repository and Branch, tag or commit fields, the account line and Review", () => {
    const out = renderToStaticMarkup(
      <GithubRepoStep
        view={view({ status: "idle" })}
        account={{ mode: "none", login: null }}
        onSignIn={noop}
      />,
    );
    expect(out).toContain("Repository");
    expect(out).toContain("Branch, tag or commit");
    expect(out).toContain('placeholder="Default branch"');
    expect(out).toContain("Public repositories only.");
    expect(out).toContain("Sign in to GitHub…");
    expect(out).toContain('role="status"');
    const buttons = renderToStaticMarkup(
      <GithubButtons view={view({ status: "idle" })} onCancel={noop} />,
    );
    expect(buttons).toContain(">Review<");
    expect(buttons).not.toContain(">Back<");
    const checking = renderToStaticMarkup(
      <GithubRepoStep
        view={view({ status: "checking", slug: "example/greetings" })}
        account={{ mode: "none", login: null }}
        onSignIn={noop}
      />,
    );
    expect(checking).toContain("Checking example/greetings…");
  });

  it("F-414 IO-23 QA-11: step 2 lists the params, the config files as checkboxes with their warnings described by aria-describedby, and the declarations of the ticked configs only; the buttons are Back and Include pipeline", () => {
    const out = reviewing(["conf/base.config", "conf/modules.config"]);
    expect(out).toContain("pipelines/greetings");
    expect(out).toContain("GREETINGS");
    expect(out).toContain("12 files");
    expect(out).toContain("Required");
    expect(out).toContain("&#x27;hello&#x27;");
    expect(out).toContain("--greetings.&lt;name&gt;");
    expect(out.match(/type="checkbox"/g)).toHaveLength(4);
    // only conf/test.config has a warning, so only its checkbox is described by one
    const test = /<input[^>]*aria-describedby="[^"]+"[^>]*>/.exec(out);
    expect(test?.[0]).toContain('value="conf/test.config"');
    const describedBy = /aria-describedby="([^"]+)"/.exec(test?.[0] ?? "")?.[1];
    expect(describedBy).toBeDefined();
    expect(out).toMatch(
      new RegExp(
        `id="${describedBy}"[^>]*>Test profiles&#x27; params don&#x27;t reach`,
      ),
    );
    expect(out).toContain("Declare outdir in this project&#x27;s params");
    const state = {
      status: "reviewing",
      // biome-ignore lint/suspicious/noExplicitAny: the listing isn't rendered
      listed: null as any,
      files: [],
      review,
      ticked: new Set(["conf/base.config"]),
      declined: new Set<string>(),
      progress: null,
    } as const;
    const buttons = renderToStaticMarkup(
      <GithubButtons view={view(state)} onCancel={noop} />,
    );
    expect(buttons).toContain(">Back<");
    expect(buttons).toContain(">Include pipeline<");
    expect(buttons).not.toContain(">Review<");
    // the config that reads outdir is unticked: its declaration isn't offered
    const without = reviewing(["conf/base.config"]);
    expect(without).not.toContain("Declare outdir");
    expect(without.match(/type="checkbox"/g)).toHaveLength(3);
  });

  it("F-414: a refusal shows as an alert and the dialog stays open", () => {
    const out = renderToStaticMarkup(
      <GithubRepoStep
        view={view({
          status: "refused",
          message: "example/greetings can't be included. Nothing was changed.",
        })}
        account={{ mode: "none", login: null }}
        onSignIn={noop}
      />,
    );
    expect(out).toMatch(
      /<p class="dialog-error" role="alert">example\/greetings can&#x27;t be included/,
    );
    expect(
      offeredDeclarations(review, new Set(["conf/modules.config"])),
    ).toEqual([review.reads[0]]);
  });
});
