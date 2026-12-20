import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { EditState } from "../src/edit/apply";
import { applyPatches } from "../src/edit/patches";
import {
  type ImportPipelineRequest,
  importPipelinePlan,
  manifestMainScript,
  type PipelineReview,
  pipelineEntry,
  pipelineFolder,
  pipelineReview,
  reviewedConfigs,
} from "../src/pipeline-import";
import { diagnoseFiles } from "./diagnostics/open";
import { accepted, commit, stateFor, texts } from "./edit/helpers";
import { readTree } from "./model/read-tree";

const cases = new URL("../../../tools/oracle/cases/", import.meta.url).pathname;
const templates = new URL("../../lang-2610/templates/blank", import.meta.url)
  .pathname;
const TYPES = "nextflow.enable.types = true\n\n";
const target = { path: "main.nf", workflow: null };

const repo = () =>
  readTree(join(cases, "f414-pipeline-repo")).map((f) => ({
    path: f.path,
    text: f.text,
  }));
const blank = () =>
  Object.fromEntries(readTree(templates).map((f) => [f.path, f.text]));

/** The repository with some files replaced (or added), by path. */
const withFiles = (changes: Record<string, string>) => {
  const files = repo().filter((f) => !(f.path in changes));
  for (const [path, text] of Object.entries(changes))
    files.push({ path, text });
  return files;
};

const review = (
  state: EditState,
  files = repo(),
  name = "greetings",
): PipelineReview =>
  pipelineReview(state, {
    target,
    name,
    paths: files.map((f) => f.path),
    files,
  });

/** The default choices: what the review ticks. */
const defaults = (r: PipelineReview) => {
  const configs = r.configs.filter((c) => c.ticked).map((c) => c.path);
  return {
    configs,
    declare: r.reads
      .filter(
        (x) =>
          x.kind === "declare" && x.configs.some((c) => configs.includes(c)),
      )
      .map((x) => x.name),
  };
};

const request = (
  state: EditState,
  files = repo(),
  choices?: ImportPipelineRequest["choices"],
): ImportPipelineRequest => ({
  target,
  name: "greetings",
  label: "example/greetings",
  files,
  choices: choices ?? defaults(review(state, files)),
});

const thrown = (fn: () => unknown): string => {
  try {
    fn();
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("expected a refusal");
};

describe("pipelineEntry", () => {
  const state = () => stateFor({ "main.nf": "workflow {\n}\n" });

  it("F-414 IO-23: pipelineEntry finds main.nf, asks for the manifest's mainScript when it is another file, and says why a legacy or entry-less script is refused", async () => {
    const s = await state();
    const paths = ["main.nf", "nextflow.config", "other.nf"];
    const typed = `${TYPES}workflow {\n    main:\n    println 'x'\n}\n`;
    expect(
      pipelineEntry(s, { paths, files: [{ path: "main.nf", text: typed }] }),
    ).toEqual({ kind: "entry", path: "main.nf" });
    const config = "manifest {\n    mainScript = './other.nf'\n}\n";
    expect(
      pipelineEntry(s, {
        paths,
        files: [{ path: "nextflow.config", text: config }],
      }),
    ).toEqual({ kind: "needs", path: "other.nf" });
    expect(
      pipelineEntry(s, {
        paths,
        files: [
          { path: "nextflow.config", text: config },
          { path: "other.nf", text: typed },
        ],
      }),
    ).toEqual({ kind: "entry", path: "other.nf" });
    const label = "example/p";
    expect(
      thrown(() =>
        pipelineEntry(s, {
          paths,
          label,
          files: [{ path: "main.nf", text: "workflow {\n}\n" }],
        }),
      ),
    ).toBe(
      "example/p can't be included: an included pipeline must enable static typing (set `nextflow.enable.types = true` in main.nf). Most pipelines on GitHub, nf-core's included, aren't typed yet. Nothing was changed.",
    );
    expect(
      thrown(() =>
        pipelineEntry(s, {
          paths,
          label,
          files: [
            {
              path: "main.nf",
              text: `${TYPES}workflow NAMED {\n    main:\n    println 'x'\n}\n`,
            },
          ],
        }),
      ),
    ).toBe(
      "main.nf in example/p has no entry workflow, so it isn't a pipeline. Nothing was changed.",
    );
  });

  it("F-414 IO-23: pipelineEntry refuses a repository with no main.nf or whose mainScript is missing", async () => {
    const s = await state();
    expect(
      thrown(() =>
        pipelineEntry(s, { paths: ["a.nf"], files: [], label: "example/p" }),
      ),
    ).toBe("example/p has no main.nf. Nothing was changed.");
    expect(
      thrown(() =>
        pipelineEntry(s, {
          paths: ["nextflow.config"],
          label: "example/p",
          files: [
            {
              path: "nextflow.config",
              text: "manifest.mainScript = 'x.nf'\n",
            },
          ],
        }),
      ),
    ).toBe(
      "nextflow.config names x.nf as the main script, but example/p doesn't have it. Nothing was changed.",
    );
    expect(manifestMainScript(s, "manifest { name = 'x' }\n")).toBeNull();
  });
});

describe("pipelineFolder", () => {
  it("F-414 IO-23: pipelineFolder keeps the case, replaces other characters with _ and adds _2, _3 when taken, ignoring case", async () => {
    const s = await stateFor({
      "main.nf": "workflow {\n}\n",
      "pipelines/Greetings/main.nf": "workflow {\n}\n",
      "pipelines/greetings_2/main.nf": "workflow {\n}\n",
    });
    expect(pipelineFolder(s.model, "greetings")).toBe("pipelines/greetings_3");
    expect(pipelineFolder(s.model, "My.Repo")).toBe("pipelines/My_Repo");
    expect(pipelineFolder(s.model, "other")).toBe("pipelines/other");
  });
});

describe("reviewedConfigs", () => {
  it("F-414 IO-23: reviewedConfigs lists every .config except under tests/", () => {
    expect(
      reviewedConfigs([
        "nextflow.config",
        "conf/base.config",
        "tests/nextflow.config",
        "modules/x/tests/nextflow.config",
        "main.nf",
        "conf/test.config",
      ]),
    ).toEqual(["conf/base.config", "conf/test.config", "nextflow.config"]);
  });
});

describe("pipelineReview", () => {
  it("F-414 IO-23: pipelineReview returns the folder, the three names and the nested params (required ones marked)", async () => {
    const s = await stateFor(blank());
    const r = review(s);
    expect(r.folder).toBe("pipelines/greetings");
    expect(r.entry).toBe("main.nf");
    expect(r.names).toEqual({
      workflow: "GREETINGS",
      param: "greetings",
      type: "GreetingsParams",
    });
    expect(r.params).toEqual([
      { name: "names", type: "String", value: "'a,b'", required: false },
      { name: "greeting", type: "String", value: "'hello'", required: false },
    ]);
    const required = review(
      s,
      withFiles({
        "main.nf": `${TYPES}params {\n    names: String\n}\n\nworkflow {\n    main:\n    println params.names\n}\n`,
      }),
    );
    expect(required.params).toEqual([
      { name: "names", type: "String", value: null, required: true },
    ]);
    const none = review(
      s,
      withFiles({
        "main.nf": `${TYPES}workflow {\n    main:\n    println 'x'\n}\n`,
      }),
    );
    expect(none.names).toEqual({
      workflow: "GREETINGS",
      param: null,
      type: null,
    });
    expect(none.params).toEqual([]);
  });

  it("F-414 IO-23: pipelineReview refuses a legacy caller and a legacy repository, and changes nothing", async () => {
    const legacy = await stateFor({ "main.nf": "workflow {\n}\n" });
    expect(thrown(() => review(legacy))).toContain("isn't typed");
    const s = await stateFor(blank());
    expect(
      thrown(() => review(s, withFiles({ "main.nf": "workflow {\n}\n" }))),
    ).toContain("must enable static typing");
  });

  it("F-414 IO-23: pipelineReview pre-ticks conf/ files with only process blocks, and leaves unticked, each with its warning, the root nextflow.config, conf/test*.config and igenomes*, and any file with plugins, manifest, profiles or a remote includeConfig", async () => {
    const s = await stateFor(blank());
    const files = withFiles({
      "conf/plugins.config": "plugins {\n    id 'nf-schema@2.1.0'\n}\n",
      "conf/manifest.config": "manifest.name = 'x'\n",
      "conf/profiles.config":
        "profiles {\n    x {\n        process.cpus = 1\n    }\n}\n",
      "conf/remote.config": "includeConfig 'https://example.com/x.config'\n",
      "conf/dynamic.config": 'includeConfig "${projectDir}/x.config"\n',
      "conf/igenomes.config": "process {\n    cpus = 1\n}\n",
      "conf/other.config": "docker.enabled = true\n",
      "extra.config": "process {\n    cpus = 1\n}\n",
      "tests/nextflow.config": "process {\n    cpus = 1\n}\n",
    });
    const configs = new Map(
      review(s, files).configs.map((c) => [c.path, c] as const),
    );
    expect([...configs.keys()]).toEqual([
      "conf/base.config",
      "conf/dynamic.config",
      "conf/igenomes.config",
      "conf/manifest.config",
      "conf/modules.config",
      "conf/other.config",
      "conf/plugins.config",
      "conf/profiles.config",
      "conf/remote.config",
      "conf/test.config",
      "extra.config",
      "nextflow.config",
    ]);
    const of = (path: string) => configs.get(path);
    expect(of("conf/base.config")).toEqual({
      path: "conf/base.config",
      ticked: true,
      warnings: [],
    });
    expect(of("conf/modules.config")?.ticked).toBe(true);
    expect(of("extra.config")).toMatchObject({ ticked: false, warnings: [] });
    expect(of("nextflow.config")).toMatchObject({
      ticked: false,
      warnings: [
        "Brings its manifest, params, profiles and plugins, which override this project's.",
        "Sets a manifest, which replaces this project's.",
      ],
    });
    expect(of("conf/test.config")).toMatchObject({
      ticked: false,
      warnings: ["Test profiles' params don't reach an included pipeline."],
    });
    expect(of("conf/igenomes.config")).toMatchObject({
      ticked: false,
      warnings: ["Test profiles' params don't reach an included pipeline."],
    });
    expect(of("conf/plugins.config")?.warnings).toEqual([
      "Declares plugins, which this project would download.",
    ]);
    expect(of("conf/manifest.config")?.warnings).toEqual([
      "Sets a manifest, which replaces this project's.",
    ]);
    expect(of("conf/profiles.config")?.warnings).toEqual([
      "Adds profiles to this project's.",
    ]);
    for (const p of ["conf/remote.config", "conf/dynamic.config"])
      expect(of(p)).toMatchObject({
        ticked: false,
        warnings: ["Includes a config nf-builder can't check."],
      });
    expect(of("conf/other.config")).toMatchObject({
      ticked: false,
      warnings: ["Sets more than process settings."],
    });
  });

  it("F-414 IO-23: pipelineReview unticks, with a warning, a config whose path includeConfig can't write, and doesn't pre-tick an empty config", async () => {
    const s = await stateFor(blank());
    const process = "process {\n    cpus = 1\n}\n";
    const files = withFiles({
      "conf/it's.config": process,
      "conf/a$b.config": process,
      "conf/back\\slash.config": process,
      "conf/empty.config": "",
    });
    const configs = new Map(
      review(s, files).configs.map((c) => [c.path, c] as const),
    );
    for (const p of [
      "conf/it's.config",
      "conf/a$b.config",
      "conf/back\\slash.config",
    ])
      expect(configs.get(p)).toEqual({
        path: p,
        ticked: false,
        warnings: ["Its path can't be written in includeConfig."],
      });
    expect(configs.get("conf/empty.config")).toEqual({
      path: "conf/empty.config",
      ticked: false,
      warnings: ["It's empty."],
    });
  });

  it("F-414 IO-23: pipelineEntry refuses a typed entry script that starts with a byte order mark, naming it and not static typing", async () => {
    const s = await stateFor({ "main.nf": "workflow {\n}\n" });
    const text = `\uFEFF${TYPES}workflow {\n    main:\n    println 'x'\n}\n`;
    const message = thrown(() =>
      pipelineEntry(s, {
        paths: ["main.nf"],
        files: [{ path: "main.nf", text }],
        label: "example/greetings",
      }),
    );
    expect(message).toBe(
      "main.nf in example/greetings starts with a byte order mark, which Nextflow can't parse. Nothing was changed.",
    );
    expect(
      thrown(() =>
        pipelineEntry(s, {
          paths: ["main.nf"],
          files: [{ path: "main.nf", text }],
        }),
      ),
    ).toContain("main.nf in This repository starts with a byte order mark");
  });

  it("F-414 IO-23: pipelineReview lists params.<name> reads of each config: declare with type and default from the root nextflow.config literal (String, Integer, Float, Boolean, else String?), nested for a pipeline param, declared when the caller has it", async () => {
    const caller = blank();
    caller["main.nf"] =
      `${TYPES}params {\n    have: String = 'x'\n}\n\nworkflow {\n}\n`;
    const s = await stateFor(caller);
    const files = withFiles({
      "nextflow.config":
        "params {\n    outdir = 'results'\n    threads = 4\n    ratio = 0.5\n    fast = true\n    dyn = \"${x}\"\n}\nparams.legacy = 'old'\n",
      "conf/reads.config": [
        "process {",
        "    cpus = { params.threads }",
        "    memory = { params.ratio }",
        "    ext.args = { params.fast ? params.outdir : params.dyn }",
        "    time = { params.nothing }",
        "    queue = { params.legacy }",
        "    disk = { params.names }",
        "    container = { params.have }",
        "}",
        "",
      ].join("\n"),
    });
    const reads = Object.fromEntries(
      review(s, files).reads.map((r) => [r.name, r] as const),
    );
    const rows = (name: string) => {
      const r = reads[name];
      return [r?.kind, r?.row?.type, r?.row?.value];
    };
    expect(rows("threads")).toEqual(["declare", "Integer", "4"]);
    expect(rows("ratio")).toEqual(["declare", "Float", "0.5"]);
    expect(rows("fast")).toEqual(["declare", "Boolean", "true"]);
    expect(rows("outdir")).toEqual(["declare", "String", "'results'"]);
    expect(rows("legacy")).toEqual(["declare", "String", "'old'"]);
    expect(rows("dyn")).toEqual(["declare", "String?", null]);
    expect(rows("nothing")).toEqual(["declare", "String?", null]);
    expect(rows("names")).toEqual(["nested", undefined, undefined]);
    expect(rows("have")).toEqual(["declared", undefined, undefined]);
    expect(reads.outdir?.configs).toEqual([
      "conf/modules.config",
      "conf/reads.config",
    ]);
    expect(reads.outdir?.row).toEqual({
      origin: null,
      name: "outdir",
      type: "String",
      value: "'results'",
    });
  });

  it("F-414 IO-23: pipelineReview warns about a withName selector that starts with a named workflow of the entry script, not one with .*: or the alias prefix, or one of an included script", async () => {
    const s = await stateFor(blank());
    const files = withFiles({
      "conf/selectors.config": [
        "process {",
        "    withName: 'NFCORE_GREETINGS:GREET_ALL:GREET' {",
        "        cpus = 1",
        "    }",
        "    withName: 'GREET_ALL:GREET' {",
        "        cpus = 1",
        "    }",
        "    withName: '.*:GREET' {",
        "        cpus = 1",
        "    }",
        "    withName: 'GREETINGS:.*' {",
        "        cpus = 1",
        "    }",
        "    withName: 'GREET' {",
        "        cpus = 1",
        "    }",
        "}",
        "",
      ].join("\n"),
    });
    const choice = review(s, files).configs.find(
      (c) => c.path === "conf/selectors.config",
    );
    expect(choice?.warnings).toEqual([
      "withName 'NFCORE_GREETINGS:GREET_ALL:GREET' won't match once included: process names start with GREETINGS:.",
    ]);
    // a selector warning is shown but doesn't untick a process-only conf/ file
    expect(choice?.ticked).toBe(true);
  });
});

describe("a named workflow as the target", () => {
  const named = { path: "flows.nf", workflow: "SUB" };
  const flows = `${TYPES}workflow SUB {\n}\n`;
  const files = () => repo();
  const reviewNamed = (state: EditState) =>
    pipelineReview(state, {
      target: named,
      name: "greetings",
      paths: files().map((f) => f.path),
      files: files(),
    });

  it("F-414 IO-23 4.15: declared params go to the entry script the root config names or main.nf, not to the named workflow's script", async () => {
    const caller: Record<string, string> = { ...blank(), "flows.nf": flows };
    const s = await stateFor(caller);
    const r = reviewNamed(s);
    expect(r.declarationsNote).toBeNull();
    expect(r.reads.some((x) => x.kind === "declare")).toBe(true);
    const plan = importPipelinePlan(s, {
      target: named,
      name: "greetings",
      label: "example/greetings",
      files: files(),
      choices: {
        configs: r.configs.filter((c) => c.ticked).map((c) => c.path),
        declare: ["outdir"],
      },
    });
    const update = plan.commands.find((c) => c.kind === "updateParams");
    expect(update).toMatchObject({
      kind: "updateParams",
      path: "main.nf",
      params: [
        { origin: null, name: "outdir", type: "String", value: "'results'" },
      ],
    });
    const call = plan.commands.find((c) => c.kind === "addCall");
    expect(call).toMatchObject({ target: named });
    const add = plan.commands.find((c) => c.kind === "addInclude");
    expect(add).not.toHaveProperty("paramsAlias");

    const renamed = { ...caller };
    renamed["nextflow.config"] = "manifest {\n    mainScript = 'start.nf'\n}\n";
    renamed["start.nf"] = renamed["main.nf"] as string;
    delete renamed["main.nf"];
    const s2 = await stateFor(renamed);
    const plan2 = importPipelinePlan(s2, {
      target: named,
      name: "greetings",
      label: "example/greetings",
      files: files(),
      choices: { configs: ["conf/modules.config"], declare: ["outdir"] },
    });
    expect(plan2.commands.find((c) => c.kind === "updateParams")).toMatchObject(
      { path: "start.nf" },
    );
  });

  it("F-414 IO-23 4.15: with no typed entry script, the review offers no declarations and says why, and the plan refuses one", async () => {
    const caller: Record<string, string> = { ...blank(), "flows.nf": flows };
    delete caller["main.nf"];
    const s = await stateFor(caller);
    const r = reviewNamed(s);
    expect(r.declarationsNote).toMatch(/entry script/);
    expect(r.reads.some((x) => x.kind === "declare")).toBe(false);
    expect(() =>
      importPipelinePlan(s, {
        target: named,
        name: "greetings",
        label: "example/greetings",
        files: files(),
        choices: { configs: ["conf/modules.config"], declare: ["outdir"] },
      }),
    ).toThrow(/isn't offered/);
    const plan = importPipelinePlan(s, {
      target: named,
      name: "greetings",
      label: "example/greetings",
      files: files(),
      choices: { configs: ["conf/modules.config"], declare: [] },
    });
    expect(plan.commands.some((c) => c.kind === "updateParams")).toBe(false);
  });
});

describe("importPipelinePlan", () => {
  it("F-414 IO-23 UX-15: importPipelinePlan with the default choices emits importFolder, AddInclude with paramsAlias, UpdateParams with greetings and outdir, AddCall params.greetings, and one AddIncludeConfig per ticked file in path order, creating nextflow.config when missing", async () => {
    const s = await stateFor(blank());
    const plan = importPipelinePlan(s, request(s));
    expect(plan.commands.map((c) => c.kind)).toEqual([
      "importFolder",
      "addInclude",
      "updateParams",
      "updateSchema",
      "addCall",
      "addIncludeConfig",
      "addIncludeConfig",
    ]);
    expect(plan.commands[1]).toMatchObject({
      kind: "addInclude",
      alias: "GREETINGS",
      paramsAlias: "GreetingsParams",
      source: "./pipelines/greetings/main.nf",
    });
    expect(plan.commands[2]).toMatchObject({
      kind: "updateParams",
      params: [
        {
          origin: null,
          name: "greetings",
          type: "GreetingsParams",
          value: null,
        },
        { origin: null, name: "outdir", type: "String", value: "'results'" },
      ],
    });
    expect(plan.commands[4]).toMatchObject({
      kind: "addCall",
      callee: "GREETINGS",
      arguments: "params.greetings",
    });
    expect(plan.commands.slice(5)).toEqual([
      {
        kind: "addIncludeConfig",
        path: "nextflow.config",
        source: "pipelines/greetings/conf/base.config",
      },
      {
        kind: "addIncludeConfig",
        path: "nextflow.config",
        source: "pipelines/greetings/conf/modules.config",
      },
    ]);
    expect(plan).toMatchObject({
      label: "Include pipeline GREETINGS",
      name: "GREETINGS",
      folder: "pipelines/greetings",
      entry: "main.nf",
      files: repo().length,
      binary: 0,
      configs: [
        "pipelines/greetings/conf/base.config",
        "pipelines/greetings/conf/modules.config",
      ],
      declared: ["outdir"],
    });
    const rest = { ...blank() };
    delete rest["nextflow.config"];
    const bare = await stateFor(rest);
    expect(
      importPipelinePlan(bare, request(bare)).commands.map((c) => c.kind),
    ).toContain("createFile");
  });

  it("F-414 IO-23 UX-15: the plan applies cleanly, leaves no diagnostics, and undoes to the exact bytes", async () => {
    const s = await stateFor(blank());
    const before = texts(s);
    const plan = importPipelinePlan(s, request(s));
    const results = plan.commands.map((command) => {
      const result = accepted(s, command);
      commit(s, result);
      return result;
    });
    expect(s.model.diagnostics()).toEqual([]);
    expect(s.model.paths()).toContain("pipelines/greetings/conf/base.config");
    const main = texts(s)["main.nf"] as string;
    expect(main).toContain(
      "include { params as GreetingsParams ; workflow as GREETINGS } from './pipelines/greetings/main.nf'",
    );
    expect(main).toContain("GREETINGS(params.greetings)");
    let now = new Map(Object.entries(texts(s)));
    for (const r of [...results].reverse())
      now = applyPatches(now, r.inverse).files;
    expect(Object.fromEntries(now)).toEqual(before);
    // and what the project reports for the schema after the import
    const { diagnoser } = await diagnoseFiles(
      s.model.paths().map((path) => ({ path, text: texts(s)[path] as string })),
    );
    expect(diagnoser.all().filter((d) => d.severity === "error")).toEqual([]);
    expect(
      diagnoser.file("main.nf").filter((d) => /schema/i.test(d.code ?? "")),
    ).toEqual([]);
  });

  it("F-414 IO-23: importPipelinePlan keeps binary files as bytes and counts them", async () => {
    const s = await stateFor(blank());
    const files = [
      ...repo(),
      { path: "assets/logo.png", bytes: new Uint8Array([137, 80, 78, 71]) },
    ];
    const plan = importPipelinePlan(s, request(s, files as never));
    expect(plan.binary).toBe(1);
    const folder = plan.commands[0];
    if (folder?.kind !== "importFolder") throw new Error("no importFolder");
    expect(
      folder.files.find((f) => f.path === "assets/logo.png")?.bytes,
    ).toEqual(new Uint8Array([137, 80, 78, 71]));
  });

  it("F-414 IO-23: importPipelinePlan refuses a config or declaration the review didn't offer", async () => {
    const s = await stateFor(blank());
    const offered = defaults(review(s));
    expect(
      thrown(() =>
        importPipelinePlan(
          s,
          request(s, repo(), { ...offered, configs: ["conf/nope.config"] }),
        ),
      ),
    ).toContain("isn't a config file this import offers");
    expect(
      thrown(() =>
        importPipelinePlan(
          s,
          request(s, repo(), { configs: [], declare: ["outdir"] }),
        ),
      ),
    ).toContain("Declaring outdir isn't offered");
    expect(
      thrown(() =>
        importPipelinePlan(
          s,
          request(s, repo(), { ...offered, declare: ["other"] }),
        ),
      ),
    ).toContain("Declaring other isn't offered");
  });

  it("F-414 IO-23: unticking every config leaves out the includeConfig lines and the declarations", async () => {
    const s = await stateFor(blank());
    const plan = importPipelinePlan(
      s,
      request(s, repo(), { configs: [], declare: [] }),
    );
    expect(plan.commands.map((c) => c.kind)).toEqual([
      "importFolder",
      "addInclude",
      "updateParams",
      "updateSchema",
      "addCall",
    ]);
    expect(plan.summary).toContain("None of its config files is included.");
    const only = importPipelinePlan(
      s,
      request(s, repo(), { configs: ["conf/base.config"], declare: [] }),
    );
    expect(
      only.commands.filter((c) => c.kind === "addIncludeConfig"),
    ).toHaveLength(1);
    expect(only.summary).toContain(" Included 1 config file.");
    expect(only.declared).toEqual([]);
  });

  it("F-414 UX-15: the summary names the repository, folder, file count, the command-line hint, the configs included and the params declared", async () => {
    const s = await stateFor(blank());
    const plan = importPipelinePlan(s, request(s));
    expect(plan.summary).toBe(
      `Included pipeline GREETINGS from example/greetings in pipelines/greetings (${repo().length} files) and added a call to the entry workflow. Set its params with --greetings.<name>, such as --greetings.names. Included 2 config files and declared outdir in this project's params.`,
    );
  });

  it("F-414 UX-15: a second import of the same repository gets _2 names and folder, and a read of the folder param declares nothing twice", async () => {
    const s = await stateFor(blank());
    for (const command of importPipelinePlan(s, request(s)).commands)
      commit(s, accepted(s, command));
    const second = importPipelinePlan(s, request(s));
    expect(second.folder).toBe("pipelines/greetings_2");
    expect(second.name).toBe("GREETINGS_2");
    expect(second.commands[1]).toMatchObject({
      paramsAlias: "Greetings2Params",
    });
    // outdir is declared by now, so it is no declaration of the second import
    expect(second.declared).toEqual([]);
    for (const command of second.commands) commit(s, accepted(s, command));
    expect(s.model.diagnostics()).toEqual([]);
  });
});
