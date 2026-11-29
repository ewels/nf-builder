import { describe, expect, it } from "vitest";
import {
  accepted,
  commit,
  projection,
  refused,
  stateFor,
  texts,
} from "./helpers";

const proc = (n: string) => `process ${n} {\n    script:\n    '${n}'\n}\n`;
const main = [
  "include { A } from './a.nf'",
  "",
  proc("B"),
  "workflow {",
  "    A()",
  "}",
  "",
  "workflow W {",
  "    take:",
  "    x",
  "",
  "    main:",
  "    B()",
  "",
  "    emit:",
  "    x",
  "}",
  "",
].join("\n");
const files = { "main.nf": main, "a.nf": proc("A") };
const target = { path: "main.nf", workflow: null };

describe("F-111 AddCall", () => {
  it("F-111 AR-21 AR-10: AddCall appends a bare call and the projection gains a call node", async () => {
    const state = await stateFor(files);
    const count = () =>
      projection(state).nodes.filter((n) => n.kind === "call").length;
    expect(count()).toBe(1);
    commit(state, accepted(state, { kind: "addCall", target, callee: "B" }));
    expect(count()).toBe(2);
    expect(state.model.file("main.nf")?.source.problems).toEqual([]);
  });

  it("F-111 AR-22 LA-45: AddCall reprints only the target workflow", async () => {
    const state = await stateFor(files);
    const r = accepted(state, { kind: "addCall", target, callee: "B" });
    const after = r.files[0]?.text as string;
    expect(after).toBe(main.replace("    A()\n}", "    A()\n    B()\n}"));
    expect(r.patches).toHaveLength(1);
    const edit = r.patches[0];
    if (edit?.kind !== "edit") throw new Error("not an edit");
    expect(edit.edits).toHaveLength(1);
    expect(edit.edits[0]?.start).toBe(main.indexOf("workflow {"));
  });

  it("F-111: AddCall works on an empty workflow, one with take and emit, and a legacy workflow", async () => {
    const state = await stateFor({
      "main.nf": `${proc("B")}\nworkflow {\n}\n\nworkflow W {\n    take:\n    x\n\n    emit:\n    x\n}\n`,
    });
    const empty = accepted(state, { kind: "addCall", target, callee: "B" });
    expect(empty.files[0]?.text).toContain("workflow {\n    B()\n}");
    const onlyTake = accepted(state, {
      kind: "addCall",
      target: { path: "main.nf", workflow: "W" },
      callee: "B",
    });
    expect(onlyTake.files[0]?.text).toMatch(
      /workflow W \{\n {4}take:\n {4}x\n\n {4}main:\n {4}B\(\)\n\n {4}emit:\n {4}x\n\}/,
    );
    commit(state, onlyTake);
    expect(state.model.file("main.nf")?.source.problems).toEqual([]);
    const typed = await stateFor({
      "main.nf": `nextflow.enable.types = true\n\n${proc("B")}\n${proc("C")}\nworkflow {\n    C()\n}\n`,
    });
    const t = accepted(typed, { kind: "addCall", target, callee: "B" });
    expect(t.files[0]?.text).toContain("    C()\n    B()\n}");
  });

  it("F-111: AddCall refuses names that aren't callable in scope, and a self-call", async () => {
    const state = await stateFor({
      ...files,
      "f.nf": "def helper() {\n    return 1\n}\n",
      "main.nf": `${main}\ninclude { helper } from './f.nf'\n`,
    });
    const add = (callee: string, workflow: string | null = null) =>
      refused(state, {
        kind: "addCall",
        target: { path: "main.nf", workflow },
        callee,
      });
    expect(add("NOPE").code).toBe("invalid");
    expect(add("helper").code).toBe("invalid");
    expect(add("W", "W").code).toBe("invalid");
    expect(add("B", "MISSING").code).toBe("not-found");
    expect(
      refused(state, {
        kind: "addCall",
        target: { path: "zzz.nf", workflow: null },
        callee: "B",
      }).code,
    ).toBe("not-found");
    expect(texts(state)["main.nf"]).toContain("include { helper }");
  });
});

describe("F-111 AddCall twice in one workflow", () => {
  const add = (callee: string) =>
    ({ kind: "addCall", target, callee }) as const;

  it("F-111 AR-22: AddCall refuses a process the workflow already calls, with a plain message (oracle case f111-addcall-twice)", async () => {
    // a local process, an included one, a call inside an if, and one used in a pipe
    const state = await stateFor({
      ...files,
      "main.nf": `${main}\nworkflow V {\n    main:\n    if (true) {\n        B()\n    }\n}\n\nworkflow P {\n    main:\n    channel.of(1) | B\n}\n`,
    });
    const r = refused(state, add("A"));
    expect(r.code).toBe("invalid");
    expect(r.message).toBe(
      "`A` is already called in the entry workflow; Nextflow can call a process only once per workflow. Include it again under another name (`include { A as A_2 }`) to call it twice.",
    );
    for (const workflow of ["V", "P"]) {
      const again = refused(state, {
        kind: "addCall",
        target: { path: "main.nf", workflow },
        callee: "B",
      });
      expect(again.code).toBe("invalid");
      expect(again.message).toContain(`workflow \`${workflow}\``);
    }
    expect(texts(state)["main.nf"]).toContain("A()");
  });

  it("F-111 AR-22: AddCall still allows another workflow's process, an alias of a called process, and a workflow called twice", async () => {
    const state = await stateFor({
      "a.nf": proc("A"),
      "main.nf": [
        "include { A } from './a.nf'",
        "include { A as A_2 } from './a.nf'",
        "",
        "workflow SUB {",
        "    A()",
        "}",
        "",
        "workflow {",
        "    A()",
        "    SUB()",
        "}",
        "",
      ].join("\n"),
    });
    accepted(state, add("A_2"));
    // a workflow can be called twice (probe: run succeeds)
    accepted(state, add("SUB"));
    // a different workflow of the same file may call A again
    accepted(state, {
      kind: "addCall",
      target: { path: "main.nf", workflow: "SUB" },
      callee: "A_2",
    });
  });
});

describe("F-111 AddCall and the formatter's empty-statement rule", () => {
  it("F-111 AR-22 LA-45: AddCall on a workflow with `if (x) ;` prints the braced form nf-lang's formatter writes, and the result lints and runs", async () => {
    const source =
      "process A {\n    script:\n    'echo a'\n}\n\nworkflow {\n    x = true\n    if (x) ;\n    A()\n}\n".replace(
        "workflow",
        "process B {\n    script:\n    'echo b'\n}\n\nworkflow",
      );
    const state = await stateFor({ "main.nf": source });
    const r = accepted(state, { kind: "addCall", target, callee: "B" });
    const text = r.files[0]?.text as string;
    expect(text).toContain("if (x) {");
    expect(text).not.toContain("if (x) ;");
    // the oracle case f111-addcall-empty-if holds this text; `pnpm oracle` lints it with the pinned Nextflow and stub-runs it
    await expect(text).toMatchFileSnapshot(
      new URL(
        "../../../../tools/oracle/cases/f111-addcall-empty-if/main.nf",
        import.meta.url,
      ).pathname,
    );
  });
});

describe("F-314 AddCall arguments", () => {
  const typed = [
    "nextflow.enable.types = true",
    "",
    "include { A } from './a.nf'",
    "",
    "workflow {",
    "    channel.of(1).view()",
    "}",
    "",
  ].join("\n");
  const a =
    "nextflow.enable.types = true\n\nworkflow A {\n    take:\n    x: Channel<Integer>\n\n    main:\n    y = x\n}\n";

  it("F-314 AR-21: arguments are written between the call's parentheses", async () => {
    const state = await stateFor({ "main.nf": typed, "a.nf": a });
    const r = accepted(state, {
      kind: "addCall",
      target: { path: "main.nf", workflow: null },
      callee: "A",
      arguments: "channel.of(2)",
    });
    expect(r.files[0]?.text).toContain("    A(channel.of(2))\n}");
  });

  it("F-314 AR-24: arguments that don't parse are refused", async () => {
    const state = await stateFor({ "main.nf": typed, "a.nf": a });
    const before = texts(state);
    for (const args of ["channel.of(", "1) + B(2", "x -> ", "1); A(2"])
      expect(
        refused(state, {
          kind: "addCall",
          target: { path: "main.nf", workflow: null },
          callee: "A",
          arguments: args,
        }).code,
        args,
      ).toBe("invalid");
    expect(texts(state)).toEqual(before);
  });
});

describe("F-314 AddCall of a pipeline", () => {
  const typed = "nextflow.enable.types = true\n\n";
  const files = {
    "main.nf": `${typed}include { workflow as GREET } from './greet.nf'\ninclude { workflow as PLAIN } from './plain.nf'\n\nworkflow {\n    channel.of(1).view()\n}\n`,
    "greet.nf": `${typed}params {\n    name: String = 'x'\n}\n\nworkflow {\n    main:\n    channel.of(1).view()\n}\n`,
    "plain.nf": `${typed}workflow {\n    main:\n    channel.of(1).view()\n}\n`,
  };
  const target = { path: "main.nf", workflow: null };

  it("F-314 AR-24: a pipeline with params is refused as a bare call, since lint wants a record", async () => {
    const state = await stateFor(files);
    const before = texts(state);
    const r = refused(state, { kind: "addCall", target, callee: "GREET" });
    expect(r.message).toContain("record");
    expect(texts(state)).toEqual(before);
  });

  it("F-314: a pipeline with params takes a record argument, and one with none a bare call", async () => {
    const state = await stateFor(files);
    expect(
      accepted(state, {
        kind: "addCall",
        target,
        callee: "GREET",
        arguments: "record(name: 'x')",
      }).files[0]?.text,
    ).toContain("GREET(record(name: 'x'))");
    expect(
      accepted(state, { kind: "addCall", target, callee: "PLAIN" }).files[0]
        ?.text,
    ).toContain("PLAIN()");
  });
});
