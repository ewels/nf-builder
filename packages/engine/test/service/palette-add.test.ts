import type { EditCommand } from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import {
  createEngineService,
  type EngineRefusal,
  type PaletteAddPlanResult,
  type ProjectChange,
} from "../../src";
import { installedPackVersions } from "../../src/packs";

const version = installedPackVersions()[0] as string;
const entry = { path: "main.nf", workflow: null };
const TYPES = "nextflow.enable.types = true\n\n";

const files = [
  {
    path: "main.nf",
    text: `${TYPES}workflow {\n    main:\n    ch = channel.of(1)\n    ch.view()\n}\n`,
  },
  {
    path: "lib.nf",
    text: `${TYPES}def shout(text: String) -> String {\n    text.toUpperCase()\n}\n`,
  },
  {
    path: "modules/local/say/main.nf",
    text: `${TYPES}process SAY {\n    exec:\n    println('say')\n}\n`,
  },
  {
    path: "pipelines/greet/main.nf",
    text: `${TYPES}params {\n    name: String\n}\n\nworkflow {\n    main:\n    channel.of(1).view()\n}\n`,
  },
  {
    path: "pipelines/defaults/main.nf",
    text: `${TYPES}params {\n    name: String = 'world'\n    n: Integer = 2\n}\n\nworkflow {\n    main:\n    channel.of(1).view()\n}\n`,
  },
  {
    path: "pipelines/plain/main.nf",
    text: `${TYPES}workflow {\n    main:\n    channel.of(1).view()\n}\n`,
  },
  { path: "legacy.nf", text: "workflow {\n    channel.of(1).view()\n}\n" },
  {
    path: "modules/local/count/main.nf",
    text: `${TYPES}process COUNT {\n    input:\n    greeting: Path\n\n    exec:\n    println('count')\n}\n`,
  },
  {
    path: "subworkflows/local/tally/main.nf",
    text: `${TYPES}workflow TALLY {\n    take:\n    items: Channel<Path>\n\n    main:\n    items.view()\n}\n`,
  },
  {
    path: "lib2.nf",
    text: `${TYPES}def twice(n: Integer) -> Integer {\n    n * 2\n}\n`,
  },
  {
    path: "user.nf",
    text: `${TYPES}include { twice } from './lib2.nf'\n\nprocess USER {\n    exec:\n    println('u')\n}\n`,
  },
];

async function open(extra: readonly { path: string; text: string }[] = []) {
  const service = createEngineService();
  const all = [...files, ...extra];
  const summary = await service.open({ version, files: all });
  const texts = new Map(all.map((f) => [f.path, f.text]));
  let revision = summary.revision;
  const take = (r: unknown) => {
    const c = r as ProjectChange & { ok?: boolean; message?: string };
    if (c.ok === false) throw new Error(`refused: ${c.message}`);
    for (const f of c.files) {
      if (f.text === null) texts.delete(f.path);
      else texts.set(f.path, f.text);
    }
    revision = c.revision;
    return c;
  };
  const plan = async (request: Parameters<typeof service.paletteAddPlan>[0]) =>
    (await service.paletteAddPlan(request)) as PaletteAddPlanResult;
  const refused = async (
    request: Parameters<typeof service.paletteAddPlan>[0],
  ) => {
    const r = (await service.paletteAddPlan(request)) as EngineRefusal;
    expect(r.ok, JSON.stringify(request)).toBe(false);
    return r;
  };
  const applyPlan = async (p: PaletteAddPlanResult, group = "g") => {
    for (const command of p.commands)
      take(await service.apply(command, revision, { group, label: p.label }));
  };
  return {
    service,
    plan,
    refused,
    applyPlan,
    take,
    snapshot: () => Object.fromEntries([...texts].sort()),
    get revision() {
      return revision;
    },
  };
}

describe("F-314 palette add plans", () => {
  it("F-314 AR-23: each item's plan applies as one undo step and undo restores every byte", async () => {
    const items: Parameters<Awaited<ReturnType<typeof open>>["plan"]>[0][] = [
      { item: "process", target: entry },
      { item: "workflow", target: entry },
      { item: "exec-process", target: entry },
      { item: "agent", target: entry },
      { item: "factory:of", target: entry },
      { item: "record", target: entry },
      { item: "enum", target: entry },
      { item: "function", target: entry },
      { item: "params", target: entry },
      { item: "output", target: entry },
      { item: "config:docker", target: entry },
      {
        item: "include",
        target: entry,
        choice: { path: "lib.nf", name: "shout" },
      },
      {
        item: "include",
        target: entry,
        choice: { path: "modules/local/say/main.nf", name: "SAY" },
      },
      {
        item: "include-pipeline",
        target: entry,
        choice: { path: "pipelines/greet/main.nf" },
      },
      { item: "plugin:nf-schema:function:samplesheetToList", target: entry },
    ];
    for (const request of items) {
      const p = await open();
      const base = p.snapshot();
      const plan = await p.plan(request);
      expect(structuredClone(plan), request.item).toEqual(plan);
      await p.applyPlan(plan);
      expect(p.snapshot(), request.item).not.toEqual(base);
      const undone = p.take(await p.service.undo(p.revision));
      expect(undone.history, request.item).toMatchObject({ undoCount: 0 });
      expect(p.snapshot(), request.item).toEqual(base);
    }
  });

  it("F-314 ADR-0060: a refused second command discards the group", async () => {
    const p = await open();
    const base = p.snapshot();
    const plan = await p.plan({ item: "exec-process", target: entry });
    const [first] = plan.commands as EditCommand[];
    p.take(
      await p.service.apply(first as EditCommand, p.revision, {
        group: "g",
        label: plan.label,
      }),
    );
    const bad = await p.service.apply(
      { kind: "addCall", target: entry, callee: "NOT_THERE" },
      p.revision,
      { group: "g", label: plan.label },
    );
    expect(bad).toMatchObject({ ok: false });
    p.take(await p.service.undo(p.revision, { discard: true }));
    expect(p.snapshot()).toEqual(base);
  });

  it("F-314: names that clash take a _2 suffix", async () => {
    const p = await open();
    const first = await p.plan({ item: "record", target: entry });
    expect(first.name).toBe("NewRecord");
    await p.applyPlan(first);
    expect((await p.plan({ item: "record", target: entry })).name).toBe(
      "NewRecord_2",
    );
    const proc = await p.plan({ item: "exec-process", target: entry });
    await p.applyPlan(proc, "h");
    expect((await p.plan({ item: "exec-process", target: entry })).name).toBe(
      "NEW_EXEC_PROCESS_2",
    );
    const out = await p.plan({ item: "output", target: entry });
    await p.applyPlan(out, "o");
    const next = await p.plan({ item: "output", target: entry });
    expect(next.name).toBe("new_output_2");
    expect(JSON.stringify(next.commands)).toContain('"origin":"new_output"');
  });

  it("F-314 UX-15: a factory is placed by kind, and a process by the key of its call", async () => {
    const p = await open();
    const factory = await p.plan({ item: "factory:fromPath", target: entry });
    expect(factory.node).toMatchObject({ kind: "factory" });
    const proc = await p.plan({ item: "process", target: entry });
    expect(proc.node).toEqual({ key: "main.nf#/NEW_PROCESS@1" });
    expect((await p.plan({ item: "params", target: entry })).node).toEqual({
      key: "main.nf#/:params",
    });
  });

  it("F-314 F-414 UX-12 ADR-0128: Include pipeline calls a pipeline with no params as NAME(), and otherwise passes params.<name> declared as an included params type", async () => {
    const p = await open();
    const call = async (path: string) =>
      p.plan({ item: "include-pipeline", target: entry, choice: { path } });
    const plain = await call("pipelines/plain/main.nf");
    expect(plain.name).toBe("PLAIN");
    expect(plain.commands).toEqual([
      {
        kind: "addInclude",
        caller: "main.nf",
        name: "workflow",
        alias: "PLAIN",
        source: "./pipelines/plain/main.nf",
      },
      { kind: "addCall", target: entry, callee: "PLAIN" },
    ]);
    const params = (name: string, type: string) => ({
      kind: "updateParams",
      path: "main.nf",
      params: [{ origin: null, name, type, value: null }],
    });
    const required = await call("pipelines/greet/main.nf");
    expect(required.commands).toEqual([
      {
        kind: "addInclude",
        caller: "main.nf",
        name: "workflow",
        alias: "GREET",
        paramsAlias: "GreetParams",
        source: "./pipelines/greet/main.nf",
      },
      params("greet", "GreetParams"),
      {
        kind: "addCall",
        target: entry,
        callee: "GREET",
        arguments: "params.greet",
      },
    ]);
    expect(required.summary).toContain("--greet.name");
    expect(required.summary).toContain("requires name");
    const defaults = await call("pipelines/defaults/main.nf");
    expect(defaults.commands).toEqual([
      {
        kind: "addInclude",
        caller: "main.nf",
        name: "workflow",
        alias: "DEFAULTS",
        paramsAlias: "DefaultsParams",
        source: "./pipelines/defaults/main.nf",
      },
      params("defaults", "DefaultsParams"),
      {
        kind: "addCall",
        target: entry,
        callee: "DEFAULTS",
        arguments: "params.defaults",
      },
    ]);
    expect(defaults.summary).toContain("--defaults.name");
    expect(defaults.summary).not.toContain("requires");
    // applied, the three commands are one valid script and one undo group
    const before = p.snapshot();
    await p.applyPlan(required, "greet");
    expect(p.snapshot()["main.nf"]).toContain(
      "include { params as GreetParams ; workflow as GREET } from './pipelines/greet/main.nf'",
    );
    expect(p.snapshot()["main.nf"]).toContain("greet: GreetParams");
    expect(p.snapshot()["main.nf"]).toContain("GREET(params.greet)");
    expect(before["main.nf"]).not.toContain("GREET");
  });

  it("F-414 UX-12 ADR-0076: a named workflow keeps the record call and says to include the pipeline in the entry workflow", async () => {
    const p = await open([
      {
        path: "sub.nf",
        text: `${TYPES}workflow SUB {\n    main:\n    channel.of(1).view()\n}\n`,
      },
    ]);
    const plan = await p.plan({
      item: "include-pipeline",
      target: { path: "sub.nf", workflow: "SUB" },
      choice: { path: "pipelines/greet/main.nf" },
    });
    expect(plan.commands.map((c) => c.kind)).toEqual(["addInclude", "addCall"]);
    expect(plan.commands[1]).toMatchObject({
      callee: "GREET",
      arguments: "record(name: null)",
    });
    expect(plan.summary).toContain("Fill in name");
    expect(plan.summary).toContain(
      "Include it in the entry workflow to set its params from the command line.",
    );
  });

  it("F-414 ADR-0076: a named workflow gets record(<first param>: <default>) when every param has a default, and nothing to fill in", async () => {
    const p = await open([
      {
        path: "sub.nf",
        text: `${TYPES}workflow SUB {\n    main:\n    channel.of(1).view()\n}\n`,
      },
    ]);
    const plan = await p.plan({
      item: "include-pipeline",
      target: { path: "sub.nf", workflow: "SUB" },
      choice: { path: "pipelines/defaults/main.nf" },
    });
    expect(plan.commands[1]).toMatchObject({
      callee: "DEFAULTS",
      arguments: "record(name: 'world')",
    });
    expect(plan.summary).not.toContain("Fill in");
  });

  it("F-314: refusals say why, and change nothing", async () => {
    const p = await open();
    const base = p.snapshot();
    const named = {
      path: "main.nf",
      workflow: "SUB",
    };
    for (const request of [
      { item: "operator:map", target: entry },
      { item: "config:plugins", target: entry },
      { item: "params", target: named },
      { item: "output", target: named },
      { item: "include", target: entry },
      { item: "include-pipeline", target: entry },
      {
        item: "include",
        target: entry,
        choice: { path: "lib.nf", name: "nope" },
      },
    ])
      expect((await p.refused(request)).message.length).toBeGreaterThan(10);
    expect(p.snapshot()).toEqual(base);
  });

  it("F-314 UX-12: a config scope that is already there opens the tab with no edit", async () => {
    const p = await open([
      { path: "nextflow.config", text: "docker {\n    enabled = true\n}\n" },
    ]);
    const plan = await p.plan({ item: "config:docker", target: entry });
    expect(plan.commands).toEqual([]);
    expect(plan.open).toBe("nextflow.config");
    expect(plan.summary).toBe("nextflow.config already has a docker scope.");
    const fresh = await p.plan({ item: "config:process", target: entry });
    expect(fresh.commands.map((c) => c.kind)).toEqual(["addConfigBlock"]);
  });

  it("F-314: includeCandidates lists unbound declarations and pipelines, and refuses a legacy caller", async () => {
    const p = await open();
    const list = await p.service.includeCandidates({
      caller: "main.nf",
      kind: "include",
    });
    if ("ok" in list) throw new Error(list.message);
    expect(list.candidates).toContainEqual({
      path: "lib.nf",
      name: "shout",
      kind: "function",
    });
    expect(list.candidates).toContainEqual({
      path: "modules/local/say/main.nf",
      name: "SAY",
      kind: "process",
    });
    const pipes = await p.service.includeCandidates({
      caller: "main.nf",
      kind: "pipeline",
    });
    if ("ok" in pipes) throw new Error(pipes.message);
    expect(pipes.candidates.map((c) => c.path)).toEqual([
      "pipelines/defaults/main.nf",
      "pipelines/greet/main.nf",
      "pipelines/plain/main.nf",
    ]);
    expect(
      await p.service.includeCandidates({
        caller: "legacy.nf",
        kind: "pipeline",
      }),
    ).toMatchObject({ ok: false });
    expect(
      await createEngineService().includeCandidates({
        caller: "main.nf",
        kind: "include",
      }),
    ).toMatchObject({ ok: false, code: "no-project" });
  });

  it("F-414 UX-12 ADR-0076: includeCandidates for a pipeline lists nothing instead of refusing when no script qualifies, and still refuses a legacy caller", async () => {
    const service = createEngineService();
    await service.open({
      version,
      files: [
        { path: "main.nf", text: `${TYPES}workflow {\n}\n` },
        {
          path: "legacy.nf",
          text: "workflow {\n    channel.of(1).view()\n}\n",
        },
      ],
    });
    expect(
      await service.includeCandidates({ caller: "main.nf", kind: "pipeline" }),
    ).toMatchObject({ candidates: [] });
    expect(
      await service.includeCandidates({
        caller: "legacy.nf",
        kind: "pipeline",
      }),
    ).toMatchObject({ ok: false });
    expect(
      await service.includeCandidates({ caller: "main.nf", kind: "include" }),
    ).toMatchObject({ ok: false });
  });

  it("F-314 UX-15: Include of a process with an input or a workflow with a take is called with one null per input or take", async () => {
    const p = await open();
    const count = await p.plan({
      item: "include",
      target: entry,
      choice: { path: "modules/local/count/main.nf", name: "COUNT" },
    });
    expect(count.commands[1]).toEqual({
      kind: "addCall",
      target: entry,
      callee: "COUNT",
      arguments: "null",
    });
    const tally = await p.plan({
      item: "include",
      target: entry,
      choice: { path: "subworkflows/local/tally/main.nf", name: "TALLY" },
    });
    expect(tally.commands[1]).toMatchObject({
      callee: "TALLY",
      arguments: "null",
    });
    await p.applyPlan(count, "a");
    await p.applyPlan(tally, "b");
    expect(p.snapshot()["main.nf"]).toContain("COUNT(null)");
    expect(p.snapshot()["main.nf"]).toContain("TALLY(null)");
    const bare = await p.plan({
      item: "include",
      target: entry,
      choice: { path: "modules/local/say/main.nf", name: "SAY" },
    });
    expect(bare.commands[1]).toEqual({
      kind: "addCall",
      target: entry,
      callee: "SAY",
    });
  });

  it("F-314 UX-15: the project list keeps bound callables; adding one again calls it, then includes it under an alias", async () => {
    const p = await open();
    const say = { path: "modules/local/say/main.nf", name: "SAY" };
    await p.applyPlan(
      await p.plan({ item: "include", target: entry, choice: say }),
    );
    const listed = (await p.service.includeCandidates({
      caller: "main.nf",
      kind: "project",
    })) as unknown as { candidates: { name: string; kind: string }[] };
    expect(listed.candidates.map((c) => c.name)).toContain("SAY");
    expect(
      listed.candidates.every((c) =>
        ["process", "workflow", "agent"].includes(c.kind),
      ),
    ).toBe(true);
    // SAY is called already: a second add includes it as SAY_2 and calls that
    const again = await p.plan({ item: "include", target: entry, choice: say });
    expect(again.commands).toEqual([
      {
        kind: "addInclude",
        caller: "main.nf",
        name: "SAY",
        alias: "SAY_2",
        source: "./modules/local/say/main.nf",
      },
      { kind: "addCall", target: entry, callee: "SAY_2" },
    ]);
    await p.applyPlan(again, "b");
    expect(p.snapshot()["main.nf"]).toContain("include { SAY as SAY_2 }");
    expect(p.snapshot()["main.nf"]).toContain("SAY_2()");
  });

  it("F-314 UX-15: Include lists nothing from a script that already includes the caller, directly or through another", async () => {
    const p = await open();
    const list = async (caller: string) => {
      const r = await p.service.includeCandidates({ caller, kind: "include" });
      if ("ok" in r) throw new Error(r.message);
      return r.candidates.map((c) => c.name);
    };
    expect(await list("main.nf")).toContain("USER");
    expect(await list("lib2.nf")).not.toContain("USER");
  });
});

describe("F-308 operator plans", () => {
  const FLOW = {
    path: "flow.nf",
    text: `${TYPES}include { COUNT } from './modules/local/count/main.nf'\n\nworkflow {\n    main:\n    greetings = channel.fromPath('*.txt')\n    COUNT(greetings)\n    greetings.map { v -> v }.view()\n}\n`,
  };
  const flow = { path: "flow.nf", workflow: null };
  const toCount = { node: "flow.nf#/COUNT@1", port: "greeting" };
  const toChain = { node: "flow.nf#/.map@1", port: "in" };

  it("F-308 UX-15 AR-23: an operator plan is one insertOperator, applied and undone as one step", async () => {
    const p = await open([FLOW]);
    const base = p.snapshot();
    const plan = await p.plan({
      item: "operator:filter",
      target: flow,
      edge: toCount,
    });
    expect(plan.commands).toEqual([
      { kind: "insertOperator", target: flow, to: toCount, operator: "filter" },
    ]);
    expect(plan.label).toBe("Insert filter");
    expect(plan.name).toBe("filter");
    expect(structuredClone(plan)).toEqual(plan);
    await p.applyPlan(plan);
    expect(p.snapshot()["flow.nf"]).toContain(
      "COUNT(greetings.filter { v -> v != null })",
    );
    const undone = p.take(await p.service.undo(p.revision));
    expect(undone.history).toMatchObject({ undoCount: 0 });
    expect(p.snapshot()).toEqual(base);
  });

  it("F-308 ADR-0060: a new chain is placed by kind; one that joins a chain keeps its place", async () => {
    const p = await open([FLOW]);
    const fresh = await p.plan({
      item: "operator:filter",
      target: flow,
      edge: toCount,
    });
    expect(fresh.node).toMatchObject({ kind: "chain" });
    expect(fresh.node).toMatchObject({
      notIn: expect.arrayContaining(["flow.nf#/.map@1"]),
    });
    const joined = await p.plan({
      item: "operator:filter",
      target: flow,
      edge: toChain,
    });
    expect(joined.node).toBeNull();
  });

  const LEGACY = {
    path: "legacy-flow.nf",
    text: "process P {\n    input:\n    path x\n\n    output:\n    path 'o'\n\n    script:\n    \"touch o\"\n}\n\nworkflow {\n    ch = channel.fromPath('*.txt')\n    P(ch)\n}\n",
  };
  const legacy = { path: "legacy-flow.nf", workflow: null };
  const toP = { node: "legacy-flow.nf#/P@1", port: "x" };

  it("F-308 UX-15 IO-33: a plugin operator includes its name from the plugin first, once, and says it takes no arguments yet", async () => {
    const p = await open([LEGACY]);
    const plan = await p.plan({
      item: "plugin:nf-example:operator:shuffle",
      target: legacy,
      edge: toP,
    });
    expect(plan.commands.map((c) => c.kind)).toEqual([
      "addInclude",
      "insertOperator",
    ]);
    expect(plan.summary).toMatch(/with no arguments/);
    await p.applyPlan(plan);
    const text = p.snapshot()["legacy-flow.nf"] as string;
    expect(text).toContain("include { shuffle } from 'plugin/nf-example'");
    expect(text).toContain("P(ch.shuffle())");
    const again = await p.plan({
      item: "plugin:nf-example:operator:shuffle",
      target: legacy,
      edge: toP,
    });
    expect(again.commands.map((c) => c.kind)).toEqual(["insertOperator"]);
  });

  it("F-308 IO-33: a plugin operator is refused in typed code, where Nextflow doesn't support it", async () => {
    const p = await open([FLOW]);
    const r = await p.refused({
      item: "plugin:nf-example:operator:shuffle",
      target: flow,
      edge: toCount,
    });
    expect(r.message).toMatch(/typed/);
  });

  it("F-308: an operator with no edge is refused with the reason", async () => {
    const p = await open([FLOW]);
    const r = await p.refused({ item: "operator:map", target: flow });
    expect(r.message).toMatch(/edge/);
    const missing = await p.refused({
      item: "operator:map",
      target: flow,
      edge: { node: "flow.nf#/NOPE@1", port: "x" },
    });
    expect(missing.message.length).toBeGreaterThan(10);
  });
});
