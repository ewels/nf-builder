import type { TemplateList } from "@nf-builder/engine";
import { BLANK_TEMPLATE } from "@nf-builder/engine";
import type { ImportSummary } from "@nf-builder/sources";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { githubProjectName } from "../src/import/github-import";
import type { GithubImportView } from "../src/import/use-github-import";
import { takeChosenFile } from "../src/project/import-section";
import {
  NewProjectDialog,
  type NewProjectDialogProps,
  newProjectRequest,
  submitOutcome,
} from "../src/project/new-project-dialog";
import type { TemplatesState } from "../src/project/templates";
import type { ZipImportState, ZipImportView } from "../src/project/zip-import";
import type { ProjectMeta } from "../src/workspace/types";

const list: TemplateList = {
  version: "26.10",
  blank: { id: "blank", name: "Blank", description: "Nothing yet." },
  templates: [
    {
      id: "hello-world",
      name: "Hello world",
      description: "Says hello.",
      files: 5,
      processes: 1,
    },
    {
      id: "qc",
      name: "Samplesheet to MultiQC",
      description: "Runs QC.",
      files: 11,
      processes: 2,
    },
  ],
};
const meta = (id: string, name: string): ProjectMeta => ({
  id,
  name,
  languageVersion: "26.10",
  createdAt: 1,
  updatedAt: 1,
  openedAt: 1,
});
const view = (state: TemplatesState) => () => ({
  state,
  reload: () => undefined,
});
const none = async () => undefined;
const zipView = (state: ZipImportState): ZipImportView => ({
  state,
  choose: () => undefined,
  setIgnore: () => undefined,
  reset: () => undefined,
});
const githubView = (
  over: Partial<GithubImportView> = {},
): GithubImportView => ({
  state: { status: "idle" },
  repo: "",
  ref: "",
  setRepo: () => undefined,
  setRef: () => undefined,
  setIgnore: () => undefined,
  review: async () => undefined,
  reset: () => undefined,
  ...over,
});
const EMPTY_ZIP: ZipImportState = { status: "empty" };
const readyZip = (over: Partial<ImportSummary> = {}): ZipImportState => ({
  status: "ready",
  name: "rnaseq-nf-main.zip",
  id: "stage-1",
  ignore: "data/\n",
  updating: false,
  backup: null,
  summary: {
    source: "rnaseq-nf-main.zip",
    stripped: "rnaseq-nf-main",
    files: 22,
    bytes: 30562,
    skipped: [
      { reason: "ignored", count: 12, bytes: 6083492, paths: ["data/a.fq"] },
      {
        reason: "binary-too-large",
        count: 1,
        bytes: 40_309_000,
        paths: ["multiqc/nextflow_logo.png"],
      },
    ],
    ignore: "data/\n",
    ignoreProblems: [],
    ...over,
  },
});
const backupZip = (): ZipImportState => {
  const ready = readyZip();
  if (ready.status !== "ready") throw new Error("not ready");
  return {
    ...ready,
    name: "nf-builder-backup-2026-11-28.zip",
    backup: {
      createdAt: "2026-11-28T10:00:00.000Z",
      projects: [
        {
          name: "One",
          languageVersion: "26.10",
          files: 3,
          bytes: 90,
          problem: null,
        },
        {
          name: "Two",
          languageVersion: "26.10",
          files: 1,
          bytes: 9,
          problem: null,
        },
        {
          name: "Old",
          languageVersion: "1.0",
          files: 2,
          bytes: 9,
          problem: "needs Nextflow 1.0, which this version doesn't have",
        },
      ],
      skipped: [],
      unlisted: 0,
      droppedSources: 0,
    },
  };
};
const dialog = (
  over: Partial<NewProjectDialogProps> = {},
  zip: ZipImportState = EMPTY_ZIP,
) =>
  renderToStaticMarkup(
    <NewProjectDialog
      useZipImport={() => zipView(zip)}
      useGithubImport={() => githubView()}
      onImportGithub={none}
      languageVersions={["26.10", "26.04"]}
      useTemplates={view({ status: "ready", list })}
      initialRoute="blank"
      onCreate={none}
      onRestore={none}
      onClose={() => undefined}
      {...over}
    />,
  );

describe("F-607 Generate metro map", () => {
  it("F-607 UX-60: Generate metro map is on by default with its description and nf-metro link, hidden on Import, and its value travels in the request", () => {
    const html = dialog();
    expect(html).toMatch(
      /<input[^>]*type="checkbox"[^>]*checked=""[^>]*>[\s\S]*?Generate metro map/,
    );
    expect(html).toContain(
      "Adds assets/metro_map.mmd, drawn from the entry workflow, and keeps it in step.",
    );
    expect(html).toContain('href="https://github.com/seqeralabs/nf-metro"');
    expect(dialog({ initialRoute: "import" })).not.toContain(
      "Generate metro map",
    );
    const form = {
      name: "RNA",
      languageVersion: "26.10",
      route: "blank" as const,
      templateId: null,
      publishDocs: false,
      metroMap: true,
      zip: EMPTY_ZIP,
    };
    expect(newProjectRequest(form, list)).toMatchObject({ metroMap: true });
    expect(newProjectRequest({ ...form, metroMap: false }, list)).toMatchObject(
      { metroMap: false },
    );
  });
});

describe("F-319 Publish docs", () => {
  it("F-319 UX-60: Publish docs has its description and a link to nf-docs, no longer says it takes effect later (F-606 passed); the Import route hides it", () => {
    const html = dialog();
    expect(html).toContain(
      "Adds docs/usage.md, docs/output.md and a GitHub Actions workflow that builds documentation with nf-docs and publishes it to GitHub Pages.",
    );
    expect(html).toMatch(/<a[^>]*href="https:\/\/github.com\/ewels\/nf-docs"/);
    expect(html).not.toContain("Takes effect in a later version");
    expect(dialog({ initialRoute: "import" })).not.toContain(
      "Publish docs to GitHub Pages",
    );
  });
});

describe("F-203 new project dialog", () => {
  it("F-203 UX-60 LA-01: name (Untitled project), a version select of installed packs only, and the Start blank and From a template routes", () => {
    const html = dialog();
    expect(html).toContain("New project");
    expect(html).toContain('value="Untitled project"');
    const options = [
      ...html.matchAll(/<div role="option"[^>]*data-value="([^"]+)"/g),
    ].map((m) => m[1]);
    expect(options).toEqual(["26.10", "26.04"]);
    expect(html).toMatch(
      /<input[^>]*type="radio"[^>]*checked=""[^>]*>[\s\S]*?Start blank/,
    );
    expect(html).toContain("From a template");
    expect(html).not.toContain("Hello world");
    expect(html).toContain("Cancel");
    expect(html).toContain("Create project");
  });

  it("F-712 step 2 UX-60: How to start is one radio group of Start blank, From a template, Import, Restore backup; the chosen route's content is in the body", () => {
    const html = dialog({ initialRoute: "template" });
    const routes = html.slice(
      html.indexOf("How to start"),
      html.indexOf('class="dialog-body"'),
    );
    const labels = [...routes.matchAll(/<span>([^<]+)<\/span>/g)].map(
      (m) => m[1],
    );
    expect(labels).toEqual([
      "Start blank",
      "From a template",
      "Import",
      "Restore backup",
    ]);
    const radios = [...routes.matchAll(/<input[^>]*type="radio"[^>]*>/g)];
    expect(radios).toHaveLength(4);
    const names = new Set(radios.map((m) => /name="([^"]+)"/.exec(m[0])?.[1]));
    expect(names.size).toBe(1);
    expect(radios[1]?.[0]).toContain('checked=""');
    const body = html.slice(html.indexOf('class="dialog-body"'));
    expect(body).toContain("Hello world");
    expect(dialog({ initialRoute: "restore" })).toContain("Backup file");
    expect(dialog({ initialRoute: "blank" })).not.toContain("Hello world");
  });

  it('F-712 step 2 UX-60: template cards are radios named by the title and described by the description and "1 process · 5 files"', () => {
    const html = dialog({ initialRoute: "template" });
    const card = [
      ...html.matchAll(/<label class="card card-pick">[\s\S]*?<\/label>/g),
    ];
    expect(card).toHaveLength(2);
    const first = card[0]?.[0] ?? "";
    const labelledBy = /aria-labelledby="([^"]+)"/.exec(first)?.[1];
    expect(first).toMatch(new RegExp(`id="${labelledBy}"[^>]*>Hello world<`));
    const described = /aria-describedby="([^"]+) ([^"]+)"/.exec(first);
    expect(first).toMatch(
      new RegExp(`id="${described?.[1]}"[^>]*>Says hello\\.<`),
    );
    expect(first).toMatch(
      new RegExp(`id="${described?.[2]}"[^>]*>1 process · 5 files<`),
    );
    expect(card[1]?.[0]).toContain("2 processes · 11 files");
    expect(first).toContain('checked=""');
  });

  it('F-712 step 2 UX-60: Name, Nextflow version and Options are form rows; Name has the hint "Used for the folder and the exported zip"', () => {
    const html = dialog();
    for (const label of ["Name", "Nextflow version", "Options"])
      expect(html).toMatch(
        new RegExp(`<div class="form-row">\\s*<label[^>]*>${label}<`),
      );
    expect(html).toContain("Used for the folder and the exported zip");
    expect(html).toMatch(/<input[^>]*data-autofocus="true"/);
  });

  it('F-712 step 2 UX-60 ADR-0103: the primary reads Create project, the footer hint is "Stored in this browser only", and there is no project list', () => {
    const html = dialog();
    expect(html).toMatch(
      /<button[^>]*type="submit"[^>]*>Create project<\/button>/,
    );
    expect(html).toMatch(
      /<span class="dialog-hint">Stored in this browser only<\/span>/,
    );
    expect(html).not.toContain("Projects in this browser");
    expect(html).not.toContain("project-list");
  });

  it("F-712 step 2 UX-60 IO-04: Restore backup restores a backup zip and refuses a project zip", () => {
    const refused = dialog({ initialRoute: "restore" }, readyZip());
    expect(refused).toContain(
      "This zip isn&#x27;t an nf-builder backup. Use Import for a project zip.",
    );
    const none = dialog({ initialRoute: "restore" });
    expect(none).toContain("Backup file");
    expect(none).not.toContain("isn&#x27;t an nf-builder backup");
    expect(none).toMatch(/<button[^>]*type="submit"[^>]*>Restore<\/button>/);
    // a backup chosen on the Import route moves the dialog to Restore backup
    const moved = dialog({ initialRoute: "import" }, backupZip());
    expect(moved).toMatch(
      /<input[^>]*type="radio"[^>]*checked=""[^>]*>\s*<span>Restore backup/,
    );
    expect(moved).toContain("Restore 2 projects");
  });

  it("F-203 LA-01: the version the dialog has selected is what reaches the templates hook", () => {
    const seen: string[] = [];
    dialog({
      languageVersions: ["26.04", "26.10"],
      useTemplates: (version) => {
        seen.push(version);
        return { state: { status: "ready", list }, reload: () => undefined };
      },
    });
    expect(seen).toEqual(["26.04"]);
  });

  it("F-203 UX-60: From a template lists each template as a radio with its description, the first selected", () => {
    const html = dialog({ initialRoute: "template" });
    const group = html.slice(html.indexOf("card-pick-grid"));
    const radios = [...group.matchAll(/<input[^>]*type="radio"[^>]*>/g)].map(
      (m) => m[0],
    );
    expect(radios).toHaveLength(2);
    expect(radios[0]).toContain('checked=""');
    expect(radios[1]).not.toContain('checked=""');
    for (const text of [
      "Hello world",
      "Says hello.",
      "Samplesheet to MultiQC",
      "Runs QC.",
    ])
      expect(group).toContain(text);
    expect(html).not.toMatch(/value="blank"/);
  });

  it("F-203 UX-60 FI-40: Publish docs to GitHub Pages is checked by default", () => {
    const html = dialog();
    expect(html).toMatch(
      /<input[^>]*type="checkbox"[^>]*checked=""[^>]*>[\s\S]*?Publish docs to GitHub Pages/,
    );
  });

  it("F-203 F-712 step 2 UX-60 ADR-0002: the dialog has no project list and says projects are stored in this browser only in its footer hint", () => {
    const html = dialog();
    expect(html).toContain("Stored in this browser only");
    expect(html).not.toContain("Projects in this browser");
    expect(html).not.toContain("No projects in this browser yet.");
  });

  it("F-203 QA-10: every control is labelled; descriptions are linked with aria-describedby; the dialog is labelled by its heading", () => {
    const html = dialog({ initialRoute: "template" });
    const labelledBy = /<dialog[^>]*aria-labelledby="([^"]+)"/.exec(html)?.[1];
    expect(labelledBy).toBeTruthy();
    expect(html).toMatch(
      new RegExp(`<h2[^>]*id="${labelledBy}"[^>]*>New project</h2>`),
    );
    expect(html).toMatch(/<form/);
    const routes = /role="radiogroup" aria-labelledby="([^"]+)"/.exec(
      html,
    )?.[1];
    expect(html).toMatch(
      new RegExp(`id="${routes}" class="caps">How to start</div>`),
    );
    for (const field of [
      "Name",
      "Nextflow version",
      "Publish docs to GitHub Pages",
    ])
      expect(html).toContain(field);
    const described = [...html.matchAll(/aria-describedby="([^"]+)"/g)].map(
      (m) => m[1],
    );
    // the Name hint, the two template cards and the Publish docs and Generate metro map checkboxes (F-319, F-607)
    expect(described).toHaveLength(5);
    for (const ids of described)
      for (const id of (ids ?? "").split(" "))
        expect(html).toMatch(new RegExp(`id="${id}"`));
    expect(html).not.toContain("tabindex");
  });

  it("F-203 UX-60: while the list loads the dialog says so, and only a failure says the templates couldn't be loaded", () => {
    const loading = dialog({
      initialRoute: "template",
      useTemplates: view({ status: "loading" }),
    });
    expect(loading).toContain("Loading templates…");
    expect(loading).not.toContain("couldn&#x27;t be loaded");
    const failed = dialog({
      initialRoute: "template",
      useTemplates: view({ status: "error", message: "worker failed" }),
    });
    expect(failed).toContain("Templates couldn&#x27;t be loaded.");
    expect(failed).not.toContain("Loading templates");
    for (const html of [loading, failed]) {
      expect(html).toMatch(
        /<button[^>]*type="submit"(?![^>]*disabled)[^>]*>Create project<\/button>/,
      );
    }
  });

  it("F-203 UX-60 ADR-0047: Start blank sends BLANK_TEMPLATE while the list loads and after it failed; From a template waits, or retries after a failure", () => {
    const form = {
      name: "RNA",
      languageVersion: "26.10",
      route: "blank" as const,
      templateId: null,
      publishDocs: true,
      metroMap: true,
      zip: EMPTY_ZIP,
    };
    const blank = {
      request: {
        name: "RNA",
        languageVersion: "26.10",
        template: BLANK_TEMPLATE,
        publishDocs: true,
        metroMap: true,
      },
    };
    const failed = { status: "error", message: "worker failed" } as const;
    for (const state of [{ status: "loading" } as const, failed])
      expect(submitOutcome(form, state)).toEqual(blank);
    expect(submitOutcome(form, { status: "ready", list })).toEqual(blank);
    const fromTemplate = { ...form, route: "template" as const };
    expect(submitOutcome(fromTemplate, { status: "loading" })).toEqual({
      error: expect.stringContaining("still loading"),
    });
    expect(submitOutcome(fromTemplate, failed)).toEqual({ reload: true });
    expect(
      submitOutcome(
        { ...fromTemplate, templateId: "qc" },
        { status: "ready", list },
      ),
    ).toMatchObject({ request: { template: "qc" } });
    expect(submitOutcome({ ...fromTemplate, name: " " }, failed)).toMatchObject(
      { error: expect.stringContaining("1 to 100") },
    );
  });

  it("F-203 UX-60: newProjectRequest rejects a bad name and returns the route's template id and the Publish docs value", () => {
    const form = {
      name: "  RNA ",
      languageVersion: "26.10",
      route: "blank" as const,
      templateId: null,
      publishDocs: true,
      metroMap: true,
      zip: EMPTY_ZIP,
    };
    expect(newProjectRequest(form, list)).toEqual({
      name: "RNA",
      languageVersion: "26.10",
      template: BLANK_TEMPLATE,
      publishDocs: true,
      metroMap: true,
    });
    expect(
      newProjectRequest(
        { ...form, route: "template", templateId: "qc", publishDocs: false },
        list,
      ),
    ).toEqual({
      name: "RNA",
      languageVersion: "26.10",
      template: "qc",
      publishDocs: false,
      metroMap: true,
    });
    for (const name of ["", "   ", "x".repeat(101)])
      expect(newProjectRequest({ ...form, name }, list)).toMatchObject({
        error: expect.stringContaining("1 to 100"),
      });
    expect(newProjectRequest(form, null)).toMatchObject({
      template: BLANK_TEMPLATE,
    });
    expect(
      newProjectRequest({ ...form, route: "template" }, null),
    ).toMatchObject({ error: expect.any(String) });
    expect(
      newProjectRequest({ ...form, route: "template", templateId: null }, list),
    ).toMatchObject({ error: expect.stringContaining("template") });
  });

  it("F-403 UX-60: a third route, Import, with Zip file as its source and a labelled file input", () => {
    const blank = dialog();
    expect(blank).toContain("Import");
    expect(blank).not.toContain("Import from");
    const html = dialog({ initialRoute: "import" });
    expect(html).toMatch(
      /role="radiogroup" class="seg" aria-label="Import from"/,
    );
    expect(html).toMatch(
      /<button[^>]*role="radio"[^>]*aria-checked="true"[^>]*>Zip file<\/button>/,
    );
    expect(html).toMatch(
      /<input[^>]*type="file"[^>]*accept="\.zip,application\/zip,application\/x-zip-compressed"/,
    );
    expect(html).toContain("Zip file to import");
    // F-401 adds GitHub as the other source, not selected by default
    expect(html).toMatch(
      /<button[^>]*role="radio"[^>]*aria-checked="false"[^>]*>GitHub<\/button>/,
    );
    expect(html).not.toContain("Repository");
  });

  it('F-712 step 3 UX-60 IO-10 IO-11: Import has a GitHub / Zip file segmented control and the placeholders "owner/name or URL" and "Default branch"', () => {
    const html = dialog({ initialRoute: "import", initialSource: "github" });
    expect(html).toMatch(
      /<button[^>]*aria-checked="true"[^>]*>GitHub<\/button>/,
    );
    expect(html).toContain('placeholder="owner/name or URL"');
    expect(html).toContain('placeholder="Default branch"');
    expect(html).toContain('data-field="ref"');
    expect(html).not.toContain("Leave empty");
    // the name and version rows follow the source fields
    expect(html.indexOf("Default branch")).toBeLessThan(
      html.indexOf("Nextflow version"),
    );
  });

  it("F-403 IO-12 UX-61 QA-10: a staged zip shows files and size, the removed folder, skipped groups and the labelled ignore list; a refusal is an alert", () => {
    const html = dialog(
      { initialRoute: "import", initialStep: "review" },
      readyZip(),
    );
    expect(html).not.toContain("Import summary");
    expect(html).toMatch(/<span class="badge badge-success">22 files<\/span>/);
    expect(html).toMatch(
      /<span class="badge badge-warning">13 skipped<\/span>/,
    );
    expect(html).toContain("31 kB");
    expect(html).toContain("Removed the top-level folder rnaseq-nf-main/.");
    expect(html).not.toContain("<details");
    expect(html).toContain("Binary files over 10 MB");
    expect(html).toContain("Binary files up to 10 MB are kept");
    expect(html).toMatch(
      /<p class="mono import-skipped-paths">multiqc\/nextflow_logo.png<\/p>/,
    );
    expect(html).toMatch(/<textarea[^>]*>data\/\n?<\/textarea>/);
    const labelled = /<label[^>]*for="([^"]+)"[^>]*>Ignore list<\/label>/.exec(
      html,
    )?.[1];
    expect(labelled).toBeTruthy();
    expect(html).toMatch(new RegExp(`<textarea[^>]*id="${labelled}"`));
    expect(html).toContain("One pattern per line, as in .gitignore.");
    expect(
      dialog(
        { initialRoute: "import", initialStep: "review" },
        readyZip({ files: 1 }),
      ),
    ).toContain(">1 file</span>");
    const problem = dialog(
      { initialRoute: "import", initialStep: "review" },
      readyZip({
        ignoreProblems: [{ line: 2, text: "!x", message: "Not supported." }],
      }),
    );
    expect(problem).toContain("Line 2: Not supported.");
    const refused = dialog(
      { initialRoute: "import" },
      { status: "refused", name: "x.zip", message: "This zip is damaged." },
    );
    expect(refused).toMatch(/<p[^>]*role="alert"[^>]*>This zip is damaged\.</);
    const reading = dialog(
      { initialRoute: "import" },
      { status: "reading", name: "x.zip" },
    );
    expect(reading).toMatch(/role="status"[^>]*>Reading x\.zip…/);
    const updating = dialog({ initialRoute: "import" }, {
      ...(readyZip() as object),
      updating: true,
    } as ZipImportState);
    expect(updating).toMatch(/role="status"[^>]*>Updating…/);
    // the live region is in the page in every state, empty when there is nothing to say
    for (const zip of [EMPTY_ZIP, readyZip()])
      expect(dialog({ initialRoute: "import" }, zip)).toMatch(
        /<p[^>]*role="status"[^>]*><\/p>/,
      );
    const described = /<textarea[^>]*aria-describedby="([^"]+)"/.exec(
      problem,
    )?.[1];
    const listId = /<ul[^>]*id="([^"]+)"[^>]*>\s*<li>Line 2/.exec(problem)?.[1];
    expect(listId).toBeTruthy();
    expect(described?.split(" ")).toContain(listId);
  });

  it("F-403 UX-60 IO-12: newProjectRequest for Import needs a read zip with files and no list problems, and carries its id and ignore text without a template", () => {
    const form = (zip: ZipImportState) => ({
      name: "RNA",
      languageVersion: "26.10",
      route: "import" as const,
      templateId: null,
      publishDocs: true,
      metroMap: true,
      zip,
    });
    const ready = readyZip();
    expect(newProjectRequest(form(ready), null)).toEqual({
      name: "RNA",
      languageVersion: "26.10",
      publishDocs: false,
      metroMap: false,
      import: { id: "stage-1", ignore: "data/\n" },
      importSummary: ready.status === "ready" ? ready.summary : undefined,
    });
    expect(newProjectRequest(form(EMPTY_ZIP), null)).toEqual({
      error: "Choose a zip file to import.",
    });
    expect(
      newProjectRequest(form({ status: "reading", name: "a.zip" }), null),
    ).toMatchObject({ error: expect.stringContaining("Reading") });
    expect(
      newProjectRequest(
        form({ status: "refused", name: "a.zip", message: "No." }),
        null,
      ),
    ).toEqual({ error: "Choose a zip file to import." });
    expect(
      newProjectRequest(
        form(
          readyZip({
            ignoreProblems: [{ line: 3, text: "[a]", message: "Bad." }],
          }),
        ),
        null,
      ),
    ).toEqual({ error: "Fix the ignore list first. Line 3: Bad." });
    expect(
      newProjectRequest(
        form({ ...(readyZip() as object), updating: true } as ZipImportState),
        null,
      ),
    ).toEqual({ error: "Updating the summary. Try again in a moment." });
    expect(newProjectRequest(form(readyZip({ files: 0 })), null)).toEqual({
      error: "Nothing to import: every file was skipped.",
    });
  });

  it("F-403 IO-12: choosing a file empties the input, so the same file can be chosen again after a refusal", () => {
    const chosen: (File | null)[] = [];
    const picked = new File(["x"], "a.zip");
    const input = {
      files: [picked] as unknown as FileList,
      value: "C:\\a.zip",
    };
    takeChosenFile({ choose: (f) => void chosen.push(f) }, input);
    expect(chosen).toEqual([picked]);
    expect(input.value).toBe("");
    takeChosenFile(
      { choose: (f) => void chosen.push(f) },
      { files: null, value: "x" },
    );
    expect(chosen.at(-1)).toBeNull();
  });

  it("F-403 IO-12: a skipped group that lists the same path twice renders without duplicate keys", () => {
    const error = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    try {
      const html = dialog(
        { initialRoute: "import", initialStep: "review" },
        readyZip({
          skipped: [
            {
              reason: "duplicate",
              count: 2,
              bytes: 2,
              paths: ["a.nf", "a.nf"],
            },
          ],
        }),
      );
      expect(html).toContain("a.nf, a.nf");
      expect(error).not.toHaveBeenCalled();
    } finally {
      error.mockRestore();
    }
  });
});

describe("F-406 restore backup", () => {
  it("F-406 UX-60 IO-04: a backup stage moves to the Restore backup route and shows its projects and 'Restore N projects', with no name field or ignore list", () => {
    const html = dialog({ initialRoute: "import" }, backupZip());
    expect(html).toMatch(
      /<input[^>]*type="radio"[^>]*checked=""[^>]*>\s*<span>Restore backup<\/span>/,
    );
    expect(html).toContain("New project</h2>");
    expect(html).toContain("One");
    expect(html).toContain("Two");
    expect(html).toContain("needs Nextflow 1.0");
    expect(html).toContain("Restore 2 projects");
    expect(html).not.toContain("Ignore list");
    expect(html).not.toContain('value="Untitled project"');
    expect(html).not.toContain("Nextflow version");
    expect(html).not.toContain("Publish docs");
    expect(html).not.toContain(">Review<");
    expect(dialog({ initialRoute: "import" }, readyZip())).not.toContain(
      "Restore 2 projects",
    );
  });
});

describe("F-319 import steps", () => {
  it("F-319 UX-61: the Import route starts on Source with a Review button, and shows no summary yet", () => {
    const html = dialog({ initialRoute: "import" }, readyZip());
    expect(html).toContain(">Review</button>");
    expect(html).not.toContain("Import summary");
    expect(html).not.toContain(">Back</button>");
    expect(html).toContain("Zip file to import");
  });
});

describe("F-401 new project dialog, GitHub source", () => {
  it("F-401 UX-60 QA-10: the GitHub source has a labelled Repository and Branch, tag or commit field, no token field and no Publish docs checkbox", () => {
    const html = dialog({ initialRoute: "import", initialSource: "github" });
    expect(html).toMatch(/<label[^>]*>Repository<\/label>/);
    expect(html).toMatch(/<label[^>]*>Branch, tag or commit<\/label>/);
    expect(html).not.toMatch(/token/i);
    expect(html).not.toContain("Publish docs to GitHub Pages");
    expect(html).toContain(">Review</button>");
    // the other routes keep it
    expect(dialog({ initialRoute: "template" })).toContain(
      "Publish docs to GitHub Pages",
    );
  });

  it("F-401 UX-60: Publish docs is hidden on the whole Import route, the zip source too", () => {
    expect(dialog({ initialRoute: "import" })).not.toContain(
      "Publish docs to GitHub Pages",
    );
  });

  it("F-401 UX-60: the name follows the repository name until the user edits it", () => {
    expect(githubProjectName("nf-core/fetchngs")).toBe("fetchngs");
    expect(githubProjectName("https://github.com/nf-core/fetchngs.git")).toBe(
      "fetchngs",
    );
    expect(githubProjectName("nonsense")).toBeNull();
  });

  it("F-401 UX-61: a reviewed repository shows the summary on the Review step, with Back and Create", () => {
    const summary = {
      source: "nf-core/fetchngs",
      stripped: null,
      files: 155,
      bytes: 2_287_680,
      skipped: [],
      ignore: "work/\n",
      ignoreProblems: [],
    };
    const html = dialog({
      initialRoute: "import",
      initialSource: "github",
      initialStep: "review",
      useGithubImport: () =>
        githubView({
          repo: "nf-core/fetchngs",
          state: {
            status: "ready",
            review: {} as never,
            ignore: "work/\n",
            plan: { files: [], summary, breaches: [], hasNextflow: true },
          },
        }),
    });
    expect(html).toContain(">155 files</span>");
    expect(html).toContain("2.3 MB");
    expect(html).toContain(">Create</button>");
    expect(html).toContain(">Back</button>");
  });
});

describe("F-413 Create a GitHub repository option", () => {
  const signedIn = { mode: "token", login: "octo" } as const;
  const make = async () => ({}) as never;
  const form = {
    name: "RNA",
    languageVersion: "26.10",
    route: "blank" as const,
    templateId: null,
    publishDocs: false,
    metroMap: false,
    zip: EMPTY_ZIP,
  };

  it("F-413 step 1 UX-60 QA-10: Start blank and From a template show Create a GitHub repository unticked with its description; Import and Restore backup don't", () => {
    for (const initialRoute of ["blank", "template"] as const) {
      const html = dialog({
        initialRoute,
        account: signedIn,
        onCreateRepository: make,
      });
      expect(html).toMatch(
        /<input[^>]*type="checkbox"(?![^>]*checked)[^>]*aria-describedby="[^"]*"[^>]*\/?>\s*Create a GitHub repository/,
      );
      expect(html).toContain(
        "Creates a repository on GitHub, links this project to it and opens Commit and push for the first commit.",
      );
      expect(html).not.toContain("Repository name");
    }
    for (const initialRoute of ["import", "restore"] as const)
      expect(
        dialog({
          initialRoute,
          account: signedIn,
          onCreateRepository: make,
        }),
      ).not.toContain("Create a GitHub repository");
  });

  it("F-413 UX-60: without onCreateRepository the option isn't rendered", () => {
    expect(dialog({ account: signedIn })).not.toContain(
      "Create a GitHub repository",
    );
  });

  it("F-413 step 4 UX-60: signed out, the option is disabled with a hint and a Sign in to GitHub… button", () => {
    const html = dialog({ onCreateRepository: make });
    expect(html).toMatch(
      /<input[^>]*type="checkbox"[^>]*disabled=""[^>]*>\s*Create a GitHub repository/,
    );
    expect(html).toContain("Sign in to GitHub to create a repository.");
    expect(html).toMatch(
      /<button[^>]*class="btn btn-secondary btn-sm"[^>]*>Sign in to GitHub…<\/button>/,
    );
  });

  it("F-413 UX-60: newProjectRequest refuses an empty or invalid owner or repository name and says which field", () => {
    const repo = {
      enabled: true,
      owner: "octo",
      name: "ok-name",
      private: true,
    };
    expect(newProjectRequest({ ...form, repo }, list)).toMatchObject({
      repository: { owner: "octo", name: "ok-name", private: true },
    });
    expect(
      newProjectRequest({ ...form, repo: { ...repo, owner: "" } }, list),
    ).toMatchObject({ field: "owner" });
    expect(
      newProjectRequest({ ...form, repo: { ...repo, name: "a b" } }, list),
    ).toMatchObject({ field: "name" });
    expect(
      newProjectRequest({ ...form, repo: { ...repo, name: "" } }, list),
    ).toMatchObject({ field: "name" });
    // unticked, or not offered on Import: no repository, no check
    expect(
      newProjectRequest(
        { ...form, repo: { ...repo, enabled: false, owner: "" } },
        list,
      ),
    ).not.toHaveProperty("repository");
  });
});
