import type { ChainForm, FactoryForm } from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import { applyPatches } from "../../src/edit/patches";
import { formAt } from "../../src/form/read-form";
import { accepted, commit, node, refused, stateFor, texts } from "./helpers";

const MAIN = [
  "nextflow.enable.types = true",
  "",
  "workflow {",
  "    // the reads",
  "    reads = channel.fromPath('data/*.fq', checkIfExists: true)",
  "    sized = reads",
  "        .map { f -> f.size() }",
  "        .filter { n -> n > 10 }",
  "        .view()",
  "    sized.collect().view()",
  "}",
  "",
].join("\n");

const target = { path: "main.nf", workflow: null };

const chainAt = async (state: Awaited<ReturnType<typeof stateFor>>) => {
  const id = node(state, "sized").id;
  const read = formAt(state, { kind: "statement", target, node: id });
  if (!("form" in read)) throw new Error(read.message);
  return { id, form: read.form as ChainForm, read };
};

describe("F-305 read a chain and a factory", () => {
  it("F-305 UX-41 LA-24: a chain reads as steps with arguments and closures, the receiver read-only", async () => {
    const state = await stateFor({ "main.nf": MAIN });
    const { form, read } = await chainAt(state);
    expect(form.kind).toBe("chain");
    expect(form.receiver).toBe("reads");
    expect(form.steps).toEqual([
      {
        origin: 0,
        kind: "step",
        operator: "map",
        args: "",
        closure: "f -> f.size()",
      },
      {
        origin: 1,
        kind: "step",
        operator: "filter",
        args: "",
        closure: "n -> n > 10",
      },
      { origin: 2, kind: "step", operator: "view", args: "", closure: null },
    ]);
    expect(read.source.text).toContain(".map { f -> f.size() }");
  });

  it("F-305 UX-41 LA-25: a factory reads as its name and arguments, a literal in Text mode and a named one with its name", async () => {
    const state = await stateFor({ "main.nf": MAIN });
    const id = node(state, "reads").id;
    const read = formAt(state, { kind: "statement", target, node: id });
    if (!("form" in read)) throw new Error(read.message);
    expect(read.form).toEqual({
      kind: "factory",
      namespace: "channel",
      factory: "fromPath",
      args: [
        { origin: 0, name: "", mode: "string", value: "data/*.fq" },
        { origin: 1, name: "checkIfExists", mode: "expression", value: "true" },
      ],
    });
  });
});

describe("F-305 UpdateStatement", () => {
  it("F-305 step 1 LA-24: editing a map closure changes only that step; the inverse restores the bytes", async () => {
    const state = await stateFor({ "main.nf": MAIN });
    const { id, form } = await chainAt(state);
    const steps = form.steps.map((s, i) =>
      i === 0 && s.kind === "step" ? { ...s, closure: "f -> f.size() * 2" } : s,
    );
    const r = accepted(state, {
      kind: "updateStatement",
      target,
      node: id,
      form: { ...form, steps },
    });
    const text = r.files[0]?.text ?? "";
    expect(text).toContain(".map { f -> f.size() * 2 }");
    expect(text).toContain(".filter { n -> n > 10 }");
    expect(text).toContain(
      "// the reads\n    reads = channel.fromPath('data/*.fq', checkIfExists: true)",
    );
    expect(text).toContain("sized.collect().view()");
    commit(state, r);
    expect(state.model.file("main.nf")?.source.problems).toEqual([]);
    expect(
      applyPatches(new Map(Object.entries(texts(state))), r.inverse).files.get(
        "main.nf",
      ),
    ).toBe(MAIN);
  });

  it("F-305 step 1 LA-24: a step is renamed, given arguments, removed and added", async () => {
    const state = await stateFor({ "main.nf": MAIN });
    const { id, form } = await chainAt(state);
    const view = form.steps[2];
    if (view?.kind !== "step") throw new Error("view step");
    const r = accepted(state, {
      kind: "updateStatement",
      target,
      node: id,
      form: {
        ...form,
        steps: [
          {
            origin: null,
            kind: "step",
            operator: "take",
            args: "5",
            closure: null,
          },
          { ...view, operator: "view", args: "{ n -> n }" },
        ],
      },
    });
    const text = r.files[0]?.text ?? "";
    expect(text).toContain("reads");
    expect(text).toContain(".take(5)");
    expect(text).not.toContain(".map {");
    expect(text).not.toContain(".filter {");
    commit(state, r);
    expect(state.model.file("main.nf")?.source.problems).toEqual([]);
  });

  it("F-305 step 1 LA-25: a factory's literal argument and name change; a graph argument keeps its text", async () => {
    const state = await stateFor({ "main.nf": MAIN });
    const id = node(state, "reads").id;
    const read = formAt(state, { kind: "statement", target, node: id });
    if (!("form" in read)) throw new Error(read.message);
    const form = read.form as FactoryForm;
    const r = accepted(state, {
      kind: "updateStatement",
      target,
      node: id,
      form: {
        ...form,
        args: [
          { origin: 0, name: "", mode: "string", value: "other/*.fq" },
          ...form.args.slice(1),
        ],
      },
    });
    expect(r.files[0]?.text).toBe(MAIN.replace("'data/*.fq'", "'other/*.fq'"));
    const renamed = accepted(state, {
      kind: "updateStatement",
      target,
      node: id,
      form: { ...form, factory: "of", args: [form.args[0] as never] },
    });
    expect(renamed.files[0]?.text).toContain("reads = channel.of('data/*.fq')");
  });

  it("F-305: a chain with no steps, an unknown operator, a bad name and the wrong form are refused", async () => {
    const state = await stateFor({ "main.nf": MAIN });
    const { id, form } = await chainAt(state);
    const before = texts(state);
    const step = (operator: string) => ({
      origin: null,
      kind: "step" as const,
      operator,
      args: "",
      closure: null,
    });
    for (const f of [
      { ...form, steps: [] },
      { ...form, steps: [step("nosuchoperator")] },
      { ...form, steps: [step("a b")] },
      { ...form, steps: [{ ...step("map"), args: "1, (" }] },
      { kind: "factory", namespace: "channel", factory: "of", args: [] },
    ] as const)
      expect(
        refused(state, { kind: "updateStatement", target, node: id, form: f })
          .code,
      ).toBe("invalid");
    expect(texts(state)).toEqual(before);
  });

  it("F-305: a chain written with pipes is refused with the way out", async () => {
    const piped = MAIN.replace(
      "        .map { f -> f.size() }\n        .filter { n -> n > 10 }\n        .view()\n",
      "",
    ).replace("sized = reads", "sized = reads | map { f -> f.size() } | view");
    const state = await stateFor({
      "main.nf": piped.replace("nextflow.enable.types = true\n\n", ""),
    });
    const id = node(state, "sized").id;
    const read = formAt(state, { kind: "statement", target, node: id });
    expect("form" in read).toBe(false);
    expect((read as { message: string }).message).toMatch(/Code tab/);
  });
});
