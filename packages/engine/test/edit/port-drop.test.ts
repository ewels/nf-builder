import { join } from "node:path";
import type { EditCommand } from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import { type PortDropPlan, portDropPlan } from "../../src/edit/port-drop";
import { EditRefusal } from "../../src/edit/refusal";
import { readTree } from "../model/read-tree";
import { accepted, commit, node, port, stateFor } from "./helpers";

const cases = new URL("../../../../tools/oracle/cases/", import.meta.url)
  .pathname;
const files = (name: string) =>
  Object.fromEntries(readTree(join(cases, name)).map((f) => [f.path, f.text]));
const start = () => stateFor(files("f320-drop-start"));
type State = Awaited<ReturnType<typeof start>>;

const plan = (
  state: State,
  from: { node: string; port: string },
  to: string,
): PortDropPlan =>
  portDropPlan(state, {
    path: "main.nf",
    workflow: null,
    from,
    node: node(state, to).id,
  });
const reason = (run: () => unknown): string => {
  try {
    run();
  } catch (error) {
    if (error instanceof EditRefusal) return error.message;
    throw error;
  }
  throw new Error("expected a refusal");
};

describe("F-320 portDropPlan", () => {
  it("F-320 step 1 UX-25: greeting_file over COUNT plans UpdateDeclaration with `greeting_file: Path` and a Connect to port greeting_file", async () => {
    const state = await start();
    const from = port(state, "greeting_file", "out");
    const result = plan(state, from, "COUNT@1");
    expect(result).toMatchObject({
      offer: "input",
      name: "greeting_file",
      type: "Path",
      label: "Add input greeting_file and connect",
    });
    const [update, connect] = result.commands as [
      Extract<EditCommand, { kind: "updateDeclaration" }>,
      EditCommand,
    ];
    expect(update).toMatchObject({
      kind: "updateDeclaration",
      path: "modules/local/count/main.nf",
      name: "COUNT",
    });
    expect(update.form).toMatchObject({
      inputs: [
        {
          origin: null,
          kind: "named",
          name: "greeting_file",
          type: "Path",
          nullable: false,
        },
      ],
    });
    expect(connect).toEqual({
      kind: "connect",
      target: { path: "main.nf", workflow: null },
      from,
      to: { node: node(state, "COUNT@1").id, port: "greeting_file" },
    });
  });

  it("F-320 step 2 UX-51: over a TALLY call plans AddTake `greeting_file: Channel<Path>` and a Connect", async () => {
    const state = await start();
    const from = port(state, "greeting_file", "out");
    const result = plan(state, from, "TALLY@1");
    expect(result).toMatchObject({
      offer: "take",
      name: "greeting_file",
      type: "Channel<Path>",
      label: "Add take greeting_file and connect",
    });
    expect(result.commands).toEqual([
      {
        kind: "addTake",
        target: { path: "subworkflows/local/tally/main.nf", workflow: "TALLY" },
        name: "greeting_file",
        type: "Channel<Path>",
      },
      {
        kind: "connect",
        target: { path: "main.nf", workflow: null },
        from,
        to: { node: node(state, "TALLY@1").id, port: "greeting_file" },
      },
    ]);
  });

  it("F-320 step 3: a registry module refuses pointing to Make a local copy; a legacy process, an unknown type and the source node refuse", async () => {
    const state = await start();
    expect(
      reason(() =>
        plan(state, port(state, "greeting_file", "out"), "greeting_file"),
      ),
    ).toMatch(/itself/);

    const base = files("f320-drop-start");
    const registry = await stateFor({
      ...base,
      "modules/nf-core/fastqc/meta.yml": "name: fastqc\n",
      "modules/nf-core/fastqc/main.nf": `nextflow.enable.types = true

process FASTQC {
    output:
    file('x.txt')

    script:
    'touch x.txt'
}
`,
      "main.nf": (base["main.nf"] as string)
        .replace(
          "include { COUNT }",
          "include { FASTQC } from 'nf-core/fastqc'\ninclude { COUNT }",
        )
        .replace("    COUNT()", "    FASTQC()\n    COUNT()"),
    });
    const fastqc = node(registry, "FASTQC@1");
    expect(fastqc.kind === "call" && fastqc.callee.module).toBe(
      "nf-core/fastqc",
    );
    expect(
      reason(() =>
        plan(registry, port(registry, "greeting_file", "out"), "FASTQC@1"),
      ),
    ).toMatch(/Make a local copy/);

    const legacy = await stateFor({
      "modules/local/old/main.nf": `process OLD {
    input:
    val x

    output:
    path 'x.txt'

    script:
    "touch x.txt"
}
`,
      "main.nf": `include { OLD } from './modules/local/old/main.nf'

workflow {
    a = channel.of('x')
    OLD(a)
}
`,
    });
    expect(
      reason(() => plan(legacy, port(legacy, "a", "out"), "OLD@1")),
    ).toMatch(/legacy processes in the Code view/);

    const unknown = await stateFor({
      "modules/local/count/main.nf": base[
        "modules/local/count/main.nf"
      ] as string,
      "main.nf": `nextflow.enable.types = true

include { COUNT } from './modules/local/count/main.nf'

workflow {
    main:
    x = foo()
    COUNT()
}
`,
    });
    expect(
      reason(() => plan(unknown, port(unknown, "x", "x"), "COUNT@1")),
    ).toMatch(/type isn't known/);
  });

  it("F-320: a taken name becomes greeting_file_2", async () => {
    const state = await start();
    const from = port(state, "greeting_file", "out");
    const first = plan(state, from, "COUNT@1");
    expect(first.name).toBe("greeting_file");
    commit(state, accepted(state, first.commands[0] as EditCommand));
    expect(plan(state, from, "COUNT@1").name).toBe("greeting_file_2");

    const take = await stateFor(files("f320-drop-take"));
    expect(plan(take, port(take, "greeting_file", "out"), "TALLY@1").name).toBe(
      "greeting_file_2",
    );
  });
});
