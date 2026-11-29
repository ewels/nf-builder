import type {
  ScriptSourceFile,
  TypedProcess,
  TypedProcessForm,
} from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import type { EditState } from "../../src/edit/apply";
import {
  declarationCalls,
  outputReads,
  rewriteReads,
} from "../../src/edit/call-sites";
import { processForm } from "../../src/form/read-process";
import { accepted, commit, refused, stateFor } from "./helpers";

const GREET =
  "nextflow.enable.types = true\n\nprocess GREET {\n    input:\n    a: String\n    b: String\n\n    script:\n    'x'\n}\n";
const files = {
  "g.nf": GREET,
  "main.nf":
    "nextflow.enable.types = true\n\ninclude { GREET } from './g.nf'\ninclude { GREET as HI } from './g.nf'\ninclude { SUB } from './sub.nf'\n\nworkflow {\n    GREET('a', 'b')\n    x = HI('c', 'd')\n    SUB()\n}\n",
  "sub.nf":
    "nextflow.enable.types = true\n\ninclude { GREET } from './g.nf'\n\nworkflow SUB {\n    main:\n    GREET('e', 'f')\n}\n",
};

const formOf = (state: EditState): TypedProcessForm => {
  const model = state.model.file("g.nf");
  return processForm(
    model?.source as ScriptSourceFile,
    model?.declarations.get("GREET")?.declaration as TypedProcess,
    state.catalogue,
  );
};

const run = (state: EditState, form: TypedProcessForm) =>
  accepted(state, {
    kind: "updateDeclaration",
    path: "g.nf",
    name: "GREET",
    form,
  });

const out = (r: { files: readonly { path: string; text: string | null }[] }) =>
  Object.fromEntries(r.files.map((f) => [f.path, f.text]));

describe("F-303 call sites", () => {
  it("F-303 ADR-0039 LA-33: declarationCalls finds every call, including aliased includes", async () => {
    const state = await stateFor(files);
    const calls = declarationCalls(state.model, "g.nf", "GREET");
    expect(calls.map((c) => `${c.path}:${c.localName}`).sort()).toEqual([
      "main.nf:GREET",
      "main.nf:HI",
      "sub.nf:GREET",
    ]);
  });

  it("F-303 ADR-0039 LA-33: new inputs append null, removed ones drop their argument, a reorder permutes arguments, at every call including aliased includes", async () => {
    const state = await stateFor(files);
    const form = formOf(state);
    const added = out(
      run(state, {
        ...form,
        inputs: [
          ...form.inputs,
          {
            origin: null,
            kind: "named",
            name: "c",
            type: "String",
            nullable: true,
            description: "",
          },
        ],
      }),
    );
    expect(added["main.nf"]).toContain("GREET('a', 'b', null)");
    expect(added["main.nf"]).toContain("HI('c', 'd', null)");
    expect(added["sub.nf"]).toContain("GREET('e', 'f', null)");

    const removed = out(run(state, { ...form, inputs: form.inputs.slice(1) }));
    expect(removed["main.nf"]).toContain("GREET('b')");
    expect(removed["main.nf"]).toContain("HI('d')");
    expect(removed["sub.nf"]).toContain("GREET('f')");

    const swapped = run(state, { ...form, inputs: [...form.inputs].reverse() });
    expect(out(swapped)["main.nf"]).toContain("GREET('b', 'a')");
    expect(out(swapped)["main.nf"]).toContain("HI('d', 'c')");
    commit(state, swapped);
    expect(state.model.diagnostics()).toEqual([]);
  });

  it("F-303: a call fed by a pipe refuses an input change", async () => {
    const state = await stateFor({
      ...files,
      "main.nf":
        "nextflow.enable.types = true\n\ninclude { GREET } from './g.nf'\n\nworkflow {\n    channel.of('a') | GREET\n}\n",
    });
    const form = formOf(state);
    const r = refused(state, {
      kind: "updateDeclaration",
      path: "g.nf",
      name: "GREET",
      form: { ...form, inputs: form.inputs.slice(1) },
    });
    expect(r.message).toBe(
      "GREET is called with a pipe in main.nf; change its inputs in the Code tab. Nothing was changed.",
    );
    // a change that leaves the inputs alone is fine
    expect(
      run(state, { ...form, description: "Hi." }).patches.map((p) => p.path),
    ).toEqual(["g.nf"]);
  });

  const TWO =
    "nextflow.enable.types = true\n\nprocess P {\n    input:\n    a: String\n\n    output:\n    first: String = 'x'\n    second: String = 'y'\n\n    script:\n    'x'\n}\n";
  const MAIN =
    "nextflow.enable.types = true\n\ninclude { P } from './p.nf'\n\nworkflow {\n    r = P('a')\n    r.first.view()\n    P('b').second.view()\n}\n";

  it("F-303 point 4 LA-33: renaming an output renames its reads at call sites when there are two or more outputs", async () => {
    const state = await stateFor({ "p.nf": TWO, "main.nf": MAIN });
    const model = state.model.file("p.nf");
    const form = processForm(
      model?.source as ScriptSourceFile,
      model?.declarations.get("P")?.declaration as TypedProcess,
      state.catalogue,
    );
    const r = accepted(state, {
      kind: "updateDeclaration",
      path: "p.nf",
      name: "P",
      form: {
        ...form,
        outputs: form.outputs.map((o, i) =>
          i === 0 ? { ...o, name: "one" } : i === 1 ? { ...o, name: "two" } : o,
        ),
      },
    });
    const text = out(r)["main.nf"];
    expect(text).toContain("r.one.view()");
    expect(text).toContain("P('b').two.view()");
    commit(state, r);
    expect(state.model.diagnostics()).toEqual([]);
  });

  it("F-303 point 4 LA-33: renaming an output renames the legacy reads P.out.<name> and P(...).out.<name> at call sites", async () => {
    const legacy =
      "include { P } from './p.nf'\n\nworkflow {\n    P('a')\n    P.out.first.view()\n    P.out.second.view()\n    P('b').out.second.view()\n}\n";
    const state = await stateFor({ "p.nf": TWO, "main.nf": legacy });
    const model = state.model.file("p.nf");
    const form = processForm(
      model?.source as ScriptSourceFile,
      model?.declarations.get("P")?.declaration as TypedProcess,
      state.catalogue,
    );
    const r = accepted(state, {
      kind: "updateDeclaration",
      path: "p.nf",
      name: "P",
      form: {
        ...form,
        outputs: form.outputs.map((o, i) =>
          i === 0 ? { ...o, name: "one" } : i === 1 ? { ...o, name: "two" } : o,
        ),
      },
    });
    const text = out(r)["main.nf"];
    expect(text).toContain("P.out.one.view()");
    expect(text).toContain("P.out.two.view()");
    expect(text).toContain("P('b').out.two.view()");
  });

  it("F-303 point 4: a single output is read without its name, so renaming it leaves calls alone", async () => {
    const one = TWO.replace("    second: String = 'y'\n", "");
    const state = await stateFor({
      "p.nf": one,
      "main.nf": MAIN.replace("    P('b').second.view()\n", "").replace(
        "r.first.view()",
        "r.view()",
      ),
    });
    const model = state.model.file("p.nf");
    const form = processForm(
      model?.source as ScriptSourceFile,
      model?.declarations.get("P")?.declaration as TypedProcess,
      state.catalogue,
    );
    const r = accepted(state, {
      kind: "updateDeclaration",
      path: "p.nf",
      name: "P",
      form: {
        ...form,
        outputs: form.outputs.map((o) => ({ ...o, name: "renamed" })),
      },
    });
    expect(out(r)["main.nf"]).toBeUndefined();
  });
});

describe("F-316 call sites of workflows", () => {
  const WF =
    "nextflow.enable.types = true\n\nworkflow W {\n    take:\n    x: Channel<String>\n\n    emit:\n    a: Channel<String> = x\n    b: Channel<String> = x\n}\n";
  const callers = {
    "w.nf": WF,
    "main.nf":
      "nextflow.enable.types = true\n\ninclude { W } from './w.nf'\ninclude { W as V } from './w.nf'\n\nworkflow {\n    r = W(channel.of('a'))\n    r.a.view()\n    W(channel.of('b')).a.view()\n    channel.of('c') | V\n    V(channel.of('d')).b.view()\n}\n",
    "old.nf":
      "include { W } from './w.nf'\n\nworkflow {\n    W(channel.of('e'))\n    W.out.a.view()\n    W(channel.of('f')).out.a.view()\n}\n",
  };

  it("F-316 AR-21: declarationCalls finds direct, aliased and piped workflow calls", async () => {
    const state = await stateFor(callers);
    const sites = declarationCalls(state.model, "w.nf", "W");
    expect(
      sites
        .map(
          (c) =>
            `${c.path}:${c.localName}:${c.call === null ? "pipe" : "call"}`,
        )
        .sort(),
    ).toEqual([
      "main.nf:V:call",
      "main.nf:V:pipe",
      "main.nf:W:call",
      "main.nf:W:call",
      "old.nf:W:call",
      "old.nf:W:call",
    ]);
  });

  it("F-316: outputReads finds x.e, W().e, W.out.e and W().out.e, and rewriteReads renames them", async () => {
    const state = await stateFor(callers);
    const sites = declarationCalls(state.model, "w.nf", "W");
    for (const path of ["main.nf", "old.nf"]) {
      const item = sites.find((c) => c.path === path)?.item;
      if (!item) throw new Error("no item");
      const here = sites.filter((c) => c.path === path);
      const calls = here.flatMap((c) => (c.call ? [c.call] : []));
      const locals = new Set(here.map((c) => c.localName));
      const reads = outputReads(item, calls, locals, new Set(["a"]));
      expect(reads.map((r) => r.legacy)).toEqual(
        path === "main.nf" ? [false, false] : [true, true],
      );
      expect(reads.every((r) => r.name === "a")).toBe(true);
      const renamed = rewriteReads(item, reads, new Map([["a", "z"]]));
      expect(renamed).not.toBe(item);
    }
  });

  it("F-316 ADR-0068: rewriteReads with collapse turns typed x.e into x and keeps legacy W.out.e", async () => {
    const state = await stateFor(callers);
    const sites = declarationCalls(state.model, "w.nf", "W");
    const item = sites.find((c) => c.path === "main.nf")?.item;
    if (!item) throw new Error("no item");
    const here = sites.filter((c) => c.path === "main.nf");
    const reads = outputReads(
      item,
      here.flatMap((c) => (c.call ? [c.call] : [])),
      new Set(here.map((c) => c.localName)),
      new Set(["a"]),
    );
    const collapsed = rewriteReads(item, reads, new Map(), new Set(["a"]));
    const printed = state.parser.printer.printDeclaration(
      collapsed as never,
    ).text;
    expect(printed).toContain("r.view()");
    expect(printed).toContain("W(channel.of('b')).view()");
    expect(printed).toContain("V(channel.of('d')).b.view()");
    // the legacy form stays
    const old = sites.find((c) => c.path === "old.nf");
    if (!old) throw new Error("no legacy caller");
    const legacyReads = outputReads(
      old.item,
      sites
        .filter((c) => c.path === "old.nf")
        .flatMap((c) => (c.call ? [c.call] : [])),
      new Set(["W"]),
      new Set(["a"]),
    );
    expect(rewriteReads(old.item, legacyReads, new Map(), new Set(["a"]))).toBe(
      old.item,
    );
  });
});
