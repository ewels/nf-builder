import { describe, expect, it } from "vitest";
import { specFromScript } from "../../src/module-spec/from-script";
import { type MergedParam, mergeParams } from "../../src/module-spec/merge";
import type { ParsedSpec } from "../../src/module-spec/types";
import { load, oracle, type Plain, parsedSpec, plain } from "./helpers";

/** The oracle cases f604-fx-<name>: each holds one module and the sections `nextflow module spec` gave for it. */
const FIXTURES: Readonly<Record<string, string>> = {
  "legacy-literals": "modules/local/legacy_literals",
  "legacy-outputs": "modules/local/legacy_outputs",
  "legacy-qualifiers": "modules/local/legacy_qualifiers",
  "typed-file-output": "modules/local/typed_file_output",
  "typed-tuple-output": "modules/local/typed_tuple_output",
  "typed-types": "modules/local/typed_types",
  "typed-variable-output": "modules/local/typed_variable_output",
  "typed-workflow": "subworkflows/local/typed_workflow",
};

const mergedPlain = (m: MergedParam): Plain => ({
  name: m.name,
  type: m.type,
  description: m.description,
  pattern: m.pattern,
  components: m.components?.map(mergedPlain) ?? null,
});

/** The three sections as `nextflow module spec` writes them, from the script and the old meta.yml. */
async function derive(script: string, oldSpec: ParsedSpec | null) {
  const { file, catalogue } = await load(script);
  const gen = specFromScript(file, catalogue);
  if ("reason" in gen) throw new Error(gen.reason);
  const section = (g: typeof gen.inputs, o: ParsedSpec["inputs"]) =>
    mergeParams(g, o).map(mergedPlain);
  return {
    kind: gen.kind,
    inputs: section(gen.inputs, oldSpec?.inputs ?? []),
    outputs: section(gen.outputs, oldSpec?.outputs ?? []),
    topics: section(gen.topics, oldSpec?.topics ?? []),
  };
}

const expectedOf = (spec: ParsedSpec) => ({
  kind: spec.kind,
  inputs: spec.inputs.map(plain),
  outputs: spec.outputs.map(plain),
  topics: spec.topics.map(plain),
});

describe("F-604 deriving a meta.yml from main.nf", () => {
  it("F-604 FI-21: legacy LEGACY_COUNT gives the sections nextflow module spec gives (f604-inputs golden)", async () => {
    const script = oracle("f604-inputs/modules/local/legacy_count/main.nf");
    const before = parsedSpec(
      oracle("f604-inputs/modules/local/legacy_count/meta.yml"),
    );
    const after = parsedSpec(
      oracle("f604-updated/modules/local/legacy_count/meta.yml"),
    );
    const derived = await derive(script, before);
    expect(derived).toEqual(expectedOf(after));
    // fastq keeps reads' description and pattern, args has placeholders
    expect(derived.inputs[0]?.components?.[1]).toMatchObject({
      name: "fastq",
      description: "Reads to count",
      pattern: "*.txt",
    });
    expect(derived.inputs[1]).toMatchObject({
      name: "args",
      type: null,
      description: null,
    });
  });

  it("F-604 FI-21: updating a meta.yml that already matches gives the same sections (f604-start)", async () => {
    const spec = parsedSpec(
      oracle("f604-start/modules/local/legacy_count/meta.yml"),
    );
    const derived = await derive(
      oracle("f604-start/modules/local/legacy_count/main.nf"),
      spec,
    );
    expect(derived).toEqual(expectedOf(spec));
  });

  it("F-604 FI-21: a typed process gives f604-typed/expected-meta.yml's sections", async () => {
    const derived = await derive(
      oracle("f604-typed/modules/local/typed_stats/main.nf"),
      parsedSpec(oracle("f604-typed/modules/local/typed_stats/meta.yml")),
    );
    expect(derived).toEqual(
      expectedOf(parsedSpec(oracle("f604-typed/expected-meta.yml"))),
    );
  });

  it("F-604 FI-21: a sole record(...) output lists its fields (f604-typed-record)", async () => {
    const derived = await derive(
      oracle("f604-typed-record/modules/local/typed_record/main.nf"),
      null,
    );
    expect(derived).toEqual(
      expectedOf(parsedSpec(oracle("f604-typed-record/expected-meta.yml"))),
    );
  });

  it("F-604 FI-21: a workflow's takes are inputs and its emits outputs (f604-workflow)", async () => {
    const derived = await derive(
      oracle("f604-workflow/subworkflows/local/count_reads/main.nf"),
      parsedSpec(
        oracle("f604-workflow/subworkflows/local/count_reads/meta.yml"),
      ),
    );
    expect(derived.kind).toBe("Workflow");
    expect(derived).toEqual(
      expectedOf(parsedSpec(oracle("f604-workflow/expected-meta.yml"))),
    );
  });

  it("F-604 FI-21: a topic-only legacy output goes to topics, emit+topic to both", async () => {
    const derived = await derive(
      oracle("f604-fx-legacy-outputs/modules/local/legacy_outputs/main.nf"),
      null,
    );
    // `path foo, topic: t1` only in topics; `eval('c'), emit: cc, topic: t3` in both
    expect(derived.outputs.map((o) => o.name)).toContain("cc");
    expect(derived.topics.map((o) => o.name)).not.toContain("cc");
    expect(derived.topics).toHaveLength(5);
    expect(derived.outputs.filter((o) => o.name === "foo")).toHaveLength(1);
  });

  for (const [name, dir] of Object.entries(FIXTURES)) {
    it(`F-604 FI-21: ${name} gives the sections of the real nextflow module spec output`, async () => {
      const derived = await derive(
        oracle(`f604-fx-${name}/${dir}/main.nf`),
        null,
      );
      expect(derived).toEqual(
        expectedOf(parsedSpec(oracle(`f604-fx-${name}/expected-meta.yml`))),
      );
    });
  }

  it("F-604 FI-21: two definitions are refused with 'Module script should define a single process or workflow'", async () => {
    const message = "Module script should define a single process or workflow";
    const two = await load(
      'process A {\n    script:\n    "x"\n}\n\nprocess B {\n    script:\n    "y"\n}\n',
    );
    expect(specFromScript(two.file, two.catalogue)).toEqual({
      reason: message,
    });
    const processAndNamed = await load(
      'process A {\n    script:\n    "x"\n}\n\nworkflow W {\n    A()\n}\n',
    );
    expect(
      specFromScript(processAndNamed.file, processAndNamed.catalogue),
    ).toEqual({ reason: message });
    const none = await load("def f() { 1 }\n");
    expect(specFromScript(none.file, none.catalogue)).toEqual({
      reason: message,
    });
    // a process with an entry workflow, or a helper function, is one definition
    const entry = await load(
      'process A {\n    script:\n    "x"\n}\n\nworkflow {\n    A()\n}\n',
    );
    expect(specFromScript(entry.file, entry.catalogue)).toMatchObject({
      kind: "Process",
      name: "A",
    });
  });

  it("F-604 FI-21: a script with syntax errors is refused", async () => {
    const broken = await load("process A {\n    input:\n    val x\n");
    expect(specFromScript(broken.file, broken.catalogue)).toHaveProperty(
      "reason",
    );
  });
});
