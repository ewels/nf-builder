import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { createEditState } from "../../src/edit/apply";
import { applyPatches } from "../../src/edit/patches";
import { oracle as caseDir } from "../config/helpers";
import { readTree } from "../model/read-tree";
import { oracle } from "../module-spec/helpers";
import { accepted, refused, stateFor, texts, version } from "./helpers";

const META = "modules/local/legacy_count/meta.yml";
const open = (name: string) =>
  createEditState(version, readTree(caseDir(name)));

describe("F-604 updateModuleSpec", () => {
  it("F-604 step 1 FI-21 AR-21: updateModuleSpec on f604-inputs writes f604-updated's meta.yml byte for byte, as one undo step that restores exact bytes", async () => {
    const state = await open("f604-inputs");
    const before = texts(state);
    const result = accepted(state, { kind: "updateModuleSpec", path: META });
    expect(result.patches).toHaveLength(1);
    expect(result.files).toEqual([
      {
        path: META,
        text: oracle("f604-updated/modules/local/legacy_count/meta.yml"),
      },
    ]);
    const undone = applyPatches(
      new Map(
        Object.entries(before).map(([p, t]) => [p, t] as [string, string]),
      ).set(META, result.files[0]?.text as string),
      result.inverse,
    );
    expect(undone.files.get(META)).toBe(before[META]);
  });

  it("F-604: updating twice is a no-op the second time, and f604-start is already up to date", async () => {
    const start = await open("f604-start");
    expect(
      accepted(start, { kind: "updateModuleSpec", path: META }).patches,
    ).toEqual([]);
    const updated = await open("f604-updated");
    expect(
      accepted(updated, { kind: "updateModuleSpec", path: META }).patches,
    ).toEqual([]);
  });

  it("F-604 FI-21: only input, output and topics change; every other byte, comments included, stays", async () => {
    const state = await stateFor({
      "m/main.nf":
        'process P {\n    input:\n    path reads\n\n    output:\n    path "x", emit: out\n\n    script:\n    "true"\n}\n',
      "m/meta.yml":
        '# top\nname: p # inline\nkeywords: [a,   b]\ncustom: {x:   1}\ninput:\n  - a: {type: eval}\n# between\nauthors:\n  - "@me"\n',
    });
    const result = accepted(state, {
      kind: "updateModuleSpec",
      path: "m/meta.yml",
    });
    const text = result.files[0]?.text as string;
    expect(
      text.startsWith(
        "# top\nname: p # inline\nkeywords: [a,   b]\ncustom: {x:   1}\ninput:\n",
      ),
    ).toBe(true);
    expect(text).toContain('# between\nauthors:\n  - "@me"\n');
    // the missing output section is inserted after the last earlier key of module spec's order (input is the nearest)
    expect(text).toContain(
      "- name: reads\n  type: file\n  description: 'TODO: Add description'\noutput:\n- name: out\n",
    );
  });

  it("F-604: carried-over block scalars keep their style", async () => {
    const state = await stateFor({
      "m/main.nf":
        'process P {\n    input:\n    path reads\n\n    script:\n    "true"\n}\n',
      "m/meta.yml":
        "input:\n  - name: reads\n    type: file\n    description: |\n      Line one\n      line two\n",
    });
    const result = accepted(state, {
      kind: "updateModuleSpec",
      path: "m/meta.yml",
    });
    // already matches modulo indentation of the sequence: the description stays a block scalar
    const text = (result.files[0]?.text ??
      state.model.file("m/meta.yml")?.source.text) as string;
    expect(text).toContain("description: |");
    expect(text).toContain("Line one\n");
  });

  it("F-604: a missing section is inserted in module spec's key order; an empty one is removed", async () => {
    const state = await stateFor({
      "m/main.nf":
        'process P {\n    input:\n    val x\n\n    script:\n    "true"\n}\n',
      "m/meta.yml":
        "name: p\ninput:\n- name: gone\n  type: file\n  description: d\noutput:\n- name: old\n  type: file\n  description: d\ntopics:\n- type: file\n  description: d\nauthors:\n- me\n",
    });
    const result = accepted(state, {
      kind: "updateModuleSpec",
      path: "m/meta.yml",
    });
    expect(result.files[0]?.text).toBe(
      // `x` takes the description of `gone`, which no new input names (a rename); output and topics are empty and go
      "name: p\ninput:\n- name: x\n  type: file\n  description: d\nauthors:\n- me\n",
    );
  });

  it("F-604 FI-21: refusals (no main.nf, main.nf doesn't parse, YAML error, two definitions)", async () => {
    const meta = "input: []\n";
    const ok = 'process P {\n    script:\n    "true"\n}\n';
    const cases: [Record<string, string>, string][] = [
      [{ "m/meta.yml": meta }, "no"],
      [{ "m/meta.yml": meta, "m/main.nf": "process P {\n" }, "syntax"],
      [{ "m/meta.yml": "a: [", "m/main.nf": ok }, "YAML"],
      [
        {
          "m/meta.yml": meta,
          "m/main.nf": `${ok}\nprocess Q {\n    script:\n    "x"\n}\n`,
        },
        "single process or workflow",
      ],
      [{ "m/meta.yml": "- a\n", "m/main.nf": ok }, "YAML"],
    ];
    for (const [files, text] of cases) {
      const state = await stateFor(files);
      const r = refused(state, {
        kind: "updateModuleSpec",
        path: "m/meta.yml",
      });
      expect(r.code).toBe("invalid");
      expect(r.message.toLowerCase()).toContain(text.toLowerCase());
    }
  });

  it("F-604 FI-22: refused in a registry folder with code registry-read-only", async () => {
    const state = await open("f504-insert-fastqc");
    const meta = state.model
      .paths()
      .find(
        (p) =>
          p.startsWith("modules/nf-core/fastqc/") && p.endsWith("meta.yml"),
      );
    expect(meta).toBeDefined();
    const r = refused(state, {
      kind: "updateModuleSpec",
      path: meta as string,
    });
    expect(r.code).toBe("registry-read-only");
  });

  it("F-604 FI-20: setModuleSpecField edits a description, a keyword list, a tool field and a param type, changing only that top-level pair; non-allow-listed pointers are refused", async () => {
    const meta =
      "# top\nname: p\ndescription: Old # why\nkeywords:\n  - a\ntools:\n  - wc:\n      description: counts\n      licence:\n        - MIT\ninput:\n  - - name: meta\n      type: map\n      description: M\n  - name: reads\n    type: file\n    description: R\nversion: 1\n";
    const state = await stateFor({ "m/meta.yml": meta });
    const run = (field: (string | number)[], value: unknown) =>
      accepted(state, {
        kind: "setModuleSpecField",
        path: "m/meta.yml",
        field,
        value: value as never,
      }).files[0]?.text as string;
    expect(run(["description"], "New")).toBe(
      meta.replace("description: Old # why", "description: New # why"),
    );
    expect(run(["keywords"], ["a", "b"])).toBe(
      meta.replace("keywords:\n  - a\n", "keywords:\n- a\n- b\n"),
    );
    expect(run(["tools", 0, "wc", "description"], "words")).toContain(
      "      description: words\n",
    );
    expect(run(["input", 1, "type"], "directory")).toBe(
      meta.replace("    type: file\n", "    type: directory\n"),
    );
    expect(run(["input", 0, 0, "description"], "Meta")).toBe(
      meta.replace("      description: M\n", "      description: Meta\n"),
    );
    // a key the entry lacks is added by reprinting the input pair only
    const added = run(["input", 1, "pattern"], "*.fq");
    expect(added.startsWith(meta.slice(0, meta.indexOf("input:")))).toBe(true);
    expect(added.endsWith("version: 1\n")).toBe(true);
    expect(added).toContain("pattern: '*.fq'");
    // removing a key
    expect(run(["description"], undefined)).toBe(
      meta.replace("description: Old # why\n", ""),
    );
    for (const field of [
      ["version"],
      ["input"],
      ["input", 0, "name"],
      ["tools", 0, "wc", "x"],
    ])
      expect(
        refused(state, {
          kind: "setModuleSpecField",
          path: "m/meta.yml",
          field,
          value: "x",
        }).code,
      ).toBe("invalid");
    expect(
      refused(state, {
        kind: "setModuleSpecField",
        path: "m/meta.yml",
        field: ["keywords"],
        value: "not a list",
      }).code,
    ).toBe("invalid");
  });

  it("F-604 FI-20: an nf-core-format entry's field is edited through its key", async () => {
    const meta = "input:\n  - meta:\n      type: map\n      description: M\n";
    const state = await stateFor({ "m/meta.yml": meta });
    const r = accepted(state, {
      kind: "setModuleSpecField",
      path: "m/meta.yml",
      field: ["input", 0, "description"],
      value: "Meta",
    });
    expect(r.files[0]?.text).toBe(
      meta.replace("description: M", "description: Meta"),
    );
  });
});

describe("F-604 updateModuleSpec on an nf-core meta.yml", () => {
  it("F-604 FI-21 (bug 44): f506-local-copy's fastqc gets the sections `nextflow module spec` writes, except that a name that isn't an identifier is left out", async () => {
    const path = "modules/local/fastqc/meta.yml";
    const state = await open("f506-local-copy");
    const result = accepted(state, { kind: "updateModuleSpec", path });
    const after = parse(result.files[0]?.text as string);
    const expected = parse(
      oracle("f604-expected/f506-local-copy.yml"),
    ) as Record<string, unknown>;
    // the recorded deviation: module spec copies keys like '*.html' into `name` (docs/research/upstream-bugs.md 44)
    const nameless = (value: unknown): unknown =>
      Array.isArray(value)
        ? value.map(nameless)
        : typeof value === "object" && value !== null
          ? Object.fromEntries(
              Object.entries(value).flatMap(([k, v]) =>
                k === "name" && !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(String(v))
                  ? []
                  : [[k, nameless(v)]],
              ),
            )
          : value;
    for (const section of ["input", "output", "topics"])
      expect(after[section], section).toEqual(nameless(expected[section]));
    // extra keys such as `ontologies` are carried
    expect(JSON.stringify(after.input)).toContain('"ontologies":[]');
    expect(JSON.stringify(after.output)).not.toContain('"name":"*.html"');
  });
});
