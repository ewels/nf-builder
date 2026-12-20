import { join } from "node:path";
import type {
  ChainForm,
  DeclarationForm,
  EditCommand,
  FactoryForm,
  FormAddress,
  FunctionDef,
  FunctionForm,
  IncludeForm,
  LegacyProcess,
  LegacyProcessForm,
  OutputsForm,
  ParamsForm,
  RecordDef,
  RecordForm,
  SchemaParamRow,
  ScriptSourceFile,
  TypedProcess,
  TypedProcessForm,
  WorkflowDef,
  WorkflowForm,
} from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import { applyTextEdits } from "../../src/diagnostics/text-edits";
import type { EditState } from "../../src/edit/apply";
import { portDropPlan } from "../../src/edit/port-drop";
import { declarationSource } from "../../src/form/declaration-text";
import { formCommand } from "../../src/form/form-command";
import {
  functionForm,
  includeForm,
  recordForm,
} from "../../src/form/read-declarations";
import { formAt } from "../../src/form/read-form";
import { legacyProcessForm } from "../../src/form/read-legacy";
import { processForm } from "../../src/form/read-process";
import { workflowForm } from "../../src/form/read-workflow";
import { type PaletteAddRequest, paletteAddPlan } from "../../src/palette-add";
import { importPipelinePlan, pipelineReview } from "../../src/pipeline-import";
import { formOf, readSchema } from "../../src/schema/document";
import { diagnoseFiles } from "../diagnostics/open";
import { readTree } from "../model/read-tree";
import { accepted, commit, node, port, stateFor, texts } from "./helpers";
import { bundleOf, olderBundleOf } from "./registry-bundles";

const cases = new URL("../../../../tools/oracle/cases/", import.meta.url)
  .pathname;

const entry = { path: "main.nf", workflow: null };

/** Runs `steps` one by one, each built from the projection of the state after the one before. */
async function run(
  start: string | Record<string, string>,
  steps: ((state: EditState) => EditCommand)[],
): Promise<Record<string, string>> {
  const state = await stateFor(
    typeof start === "string"
      ? Object.fromEntries(
          readTree(join(cases, start)).map((f) => [f.path, f.text]),
        )
      : start,
  );
  for (const step of steps) commit(state, accepted(state, step(state)));
  expect(state.model.diagnostics()).toEqual([]);
  return texts(state);
}

/** An `updateDeclaration` of `name` in `path` built from its current form. */
const update =
  (
    path: string,
    name: string,
    change: (form: TypedProcessForm) => TypedProcessForm,
  ) =>
  (s: EditState): EditCommand => {
    const file = s.model.file(path);
    return {
      kind: "updateDeclaration",
      path,
      name,
      form: change(
        processForm(
          file?.source as ScriptSourceFile,
          file?.declarations.get(name)?.declaration as TypedProcess,
          s.catalogue,
        ),
      ),
    };
  };

/** The `replaceDeclaration` of `name` in `path` whose text is its current text with `change` applied (F-304). */
const replaceText =
  (path: string, name: string, change: (text: string) => string) =>
  (s: EditState): EditCommand => {
    const file = s.model.file(path);
    const { text } = declarationSource(
      file?.source as ScriptSourceFile,
      file?.declarations.get(name)?.declaration as never,
    );
    return {
      kind: "replaceDeclaration",
      at: { kind: "declaration", path, name },
      text: change(text),
    };
  };

const tree = (name: string) =>
  Object.fromEntries(readTree(join(cases, name)).map((f) => [f.path, f.text]));

const PAIR_MODULE = "modules/local/split/main.nf";
const OUTPUTS_START = {
  "main.nf": `nextflow.enable.types = true

include { SPLIT } from './modules/local/split/main.nf'

workflow {
    parts = SPLIT('hello')
    parts.first.view()
    parts.second.view()
}
`,
  [PAIR_MODULE]: `nextflow.enable.types = true

process SPLIT {
    input:
    word: String

    output:
    first: Path = file('first.txt')
    second: Path = file('second.txt')

    script:
    """
    echo \${word} > first.txt
    echo \${word} > second.txt
    """

    stub:
    """
    touch first.txt second.txt
    """
}
`,
};

const JOIN = "modules/local/join/main.nf";
const ALL_START = {
  "main.nf": `nextflow.enable.types = true

include { JOIN } from './modules/local/join/main.nf'
include { PAIR } from './subworkflows/local/pair/main.nf'

workflow {
    joined = JOIN('hello', 'world', record(tag: 'T'))
    joined.view()
    PAIR()
}
`,
  "subworkflows/local/pair/main.nf": `nextflow.enable.types = true

include { JOIN } from '../../../modules/local/join/main.nf'

workflow PAIR {
    main:
    pair = JOIN('a', 'b', record(tag: 'P'))
    pair.view()
}
`,
  [JOIN]: `nextflow.enable.types = true

/**
 * Joins two words.
 *
 * @param left the first word
 */
process JOIN {
    storeDir 'cache'
    cpus 1

    input:
    left: String
    right: String
    record(tag: String)

    stage:
    env 'WORDS', left

    output:
    text: Path = file('joined.txt')

    topic:
    eval('tool --version') >> 'versions'

    script:
    """
    echo \${left} \${right} \${tag} > joined.txt
    """

    stub:
    """
    touch joined.txt
    """
}
`,
};

const HELLO_WORLD = "../../../packages/lang-2610/templates/hello-world";

/** F-504: `FASTQC` (or its alias) inserted from the fixture snapshot; `withBundle` false when the folder is there. */
const insertFastqc =
  (alias: string | null, withBundle = true) =>
  (): EditCommand => ({
    kind: "insertRegistryModule",
    caller: "main.nf",
    module: "nf-core/fastqc",
    component: "FASTQC",
    alias,
    bundle: withBundle ? bundleOf("nf-core/fastqc") : null,
  });
/** F-507: the older release of nf-core/fastqc inserted in place of the latest. */
const insertOlderFastqc = (): EditCommand => ({
  kind: "insertRegistryModule",
  caller: "main.nf",
  module: "nf-core/fastqc",
  component: "FASTQC",
  alias: null,
  bundle: olderBundleOf("nf-core/fastqc"),
});
const addFastqcCall = (callee: string) => (): EditCommand => ({
  kind: "addCall",
  target: entry,
  callee,
});
/** Connects the greeting file SAY_HELLO makes to the first input of the FASTQC call (LA-14: no check beyond lint). */
const connectGreeting = (callee: string) => (s: EditState) => {
  const from = node(s, "greeting_file");
  const to = node(s, `${callee}@1`);
  return {
    kind: "connect",
    target: entry,
    from: { node: from.id, port: from.outputs[0]?.id ?? "out" },
    to: { node: to.id, port: to.inputs[0]?.id ?? "in" },
  } as EditCommand;
};

const goldens = {
  "f111-start-typed -> f111-edits-typed": {
    start: "f111-start-typed",
    expected: "f111-edits-typed",
    steps: [
      (): EditCommand => ({ kind: "addCall", target: entry, callee: "ALIGN" }),
      (s: EditState): EditCommand => ({
        kind: "connect",
        target: entry,
        from: port(s, "reads", "out"),
        to: port(s, "ALIGN@1", "sample"),
      }),
      (s: EditState): EditCommand => ({
        kind: "disconnect",
        target: entry,
        port: port(s, "ALIGN@1", "sample"),
      }),
      (s: EditState): EditCommand => ({
        kind: "connect",
        target: entry,
        from: port(s, "more", "out"),
        to: port(s, "ALIGN@1", "sample"),
      }),
      (s: EditState): EditCommand => ({
        kind: "connect",
        target: entry,
        from: port(s, "ALIGN@1", "out"),
        to: port(s, "COUNT@1", "aligned"),
      }),
      (s: EditState): EditCommand => ({
        kind: "deleteNode",
        target: entry,
        node: node(s, ".view@1").id,
      }),
      // a missing earlier positional input becomes `null`: PAIR(null, more)
      (): EditCommand => ({ kind: "addCall", target: entry, callee: "PAIR" }),
      (s: EditState): EditCommand => ({
        kind: "connect",
        target: entry,
        from: port(s, "more", "out"),
        to: port(s, "PAIR@1", "right"),
      }),
      // a multi-output call is read by output name, and moves above its consumer: COUNT_LINES(pair.b)
      (s: EditState): EditCommand => ({
        kind: "connect",
        target: entry,
        from: port(s, "PAIR@1", "b"),
        to: port(s, "COUNT@1", "aligned"),
      }),
      (): EditCommand => ({
        kind: "createProcess",
        name: "REPORT",
        caller: "main.nf",
      }),
      (): EditCommand => ({ kind: "addCall", target: entry, callee: "REPORT" }),
      (): EditCommand => ({
        kind: "renameDeclaration",
        path: "modules/local/count/main.nf",
        name: "COUNT",
        newName: "COUNT_LINES",
      }),
    ],
  },
  "template-blank -> f301-palette-adds": {
    start: "../../../packages/lang-2610/templates/blank",
    expected: "f301-palette-adds",
    steps: [
      (): EditCommand => ({
        kind: "createProcess",
        name: "NEW_PROCESS",
        caller: "main.nf",
      }),
      (): EditCommand => ({
        kind: "addCall",
        target: entry,
        callee: "NEW_PROCESS",
      }),
      (): EditCommand => ({
        kind: "createWorkflow",
        name: "NEW_WORKFLOW",
        caller: "main.nf",
      }),
      (): EditCommand => ({
        kind: "addCall",
        target: entry,
        callee: "NEW_WORKFLOW",
      }),
    ],
  },
  "f303-configure-start -> f303-configure-typed": {
    start: "f303-configure-start",
    expected: "f303-configure-typed",
    steps: [
      update("modules/local/greet/main.nf", "GREET", (form) => ({
        ...form,
        inputs: [
          ...form.inputs,
          {
            origin: null,
            kind: "named",
            name: "punctuation",
            type: "String",
            nullable: true,
            description: "",
          },
        ],
        outputs: form.outputs.map((o) => ({ ...o, name: "message" })),
        directives: [
          ...form.directives,
          {
            origin: null,
            kind: "named",
            name: "cpus",
            mode: "expression",
            args: "1",
            deprecated: false,
            known: true,
          },
        ],
      })),
    ],
  },
  // F-311 step 1: a description on the process, one input and one output
  "f303-configure-start -> f311-doc-described": {
    start: "f303-configure-start",
    expected: "f311-doc-described",
    steps: [
      update("modules/local/greet/main.nf", "GREET", (form) => ({
        ...form,
        description: "Writes a greeting to a file.",
        inputs: form.inputs.map((i) =>
          i.kind === "named" ? { ...i, description: "Who to greet" } : i,
        ),
        outputs: form.outputs.map((o) => ({
          ...o,
          description: "The greeting file",
        })),
      })),
    ],
  },
  // F-311 step 2: the input rename carries its @param
  "f311-doc-described -> f311-doc-renamed": {
    start: "f311-doc-described",
    expected: "f311-doc-renamed",
    steps: [
      update("modules/local/greet/main.nf", "GREET", (form) => ({
        ...form,
        inputs: form.inputs.map((i) =>
          i.kind === "named" ? { ...i, name: "who" } : i,
        ),
      })),
    ],
  },
  // F-303 point 5: the rename and the move of its folder, as the popup applies them
  // F-318 step 1: string and file values, one output, and a string topic, as the Configure form writes them
  "f303-configure-start -> f318-value-modes": {
    start: "f303-configure-start",
    expected: "f318-value-modes",
    steps: [
      update("modules/local/greet/main.nf", "GREET", (form) => ({
        ...form,
        directives: [
          ...[
            "container:quay.io/biocontainers/fastqc:0.12.1--hdfd78af_0",
            "label:small",
            "tag:it's greeting",
          ].map((d): TypedProcessForm["directives"][number] => ({
            origin: null,
            kind: "named",
            name: d.slice(0, d.indexOf(":")),
            mode: "string",
            args: d.slice(d.indexOf(":") + 1),
            deprecated: false,
            known: true,
          })),
        ],
        // the process's one output becomes a file pattern, so it keeps a single output
        outputs: form.outputs.map((o) => ({
          ...o,
          name: "html",
          mode: "file",
          value: "*.html",
        })),
        topics: [
          {
            origin: null,
            kind: "emit",
            mode: "string",
            value: "greeting",
            topic: "words",
          },
        ],
        script: {
          ...form.script,
          text: '"""\necho \'Hello ${name}\' > greeting.html\n"""',
        },
        stub: '"""\ntouch greeting.html\n"""',
      })),
    ],
  },
  // F-318 step 1: a files output, typed Set<Path> by the engine from the plain Path the form holds
  "f318-value-modes -> f318-files-output": {
    start: "f318-value-modes",
    expected: "f318-files-output",
    steps: [
      update("modules/local/greet/main.nf", "GREET", (form) => ({
        ...form,
        outputs: form.outputs.map((o) => ({
          ...o,
          name: "archives",
          type: "Path",
          mode: "files",
          value: "*.{html,zip}",
          description: "",
        })),
        script: {
          ...form.script,
          text: '"""\necho \'Hello ${name}\' > greeting.html\ntouch greeting.zip\n"""',
        },
        stub: '"""\ntouch greeting.html greeting.zip\n"""',
      })),
    ],
  },
  "f303-configure-start -> f303-rename-moved": {
    start: "f303-configure-start",
    expected: "f303-rename-moved",
    steps: [
      (): EditCommand => ({
        kind: "renameDeclaration",
        path: "modules/local/greet/main.nf",
        name: "GREET",
        newName: "SAY",
      }),
      (): EditCommand => ({
        kind: "moveFile",
        path: "modules/local/greet",
        newPath: "modules/local/say",
      }),
    ],
  },
  // F-304 step 1: the Code tab edit, applied as written
  "f303-configure-start -> f304-code-edited": {
    start: "f303-configure-start",
    expected: "f304-code-edited",
    steps: [
      replaceText("modules/local/greet/main.nf", "GREET", (text) =>
        text
          .replace("Writes a greeting.", "Writes a friendly greeting.")
          .replace("    input:", "    cpus 2\n\n    input:")
          .replace(
            "    script:",
            "    // keep the greeting short\n    script:",
          ),
      ),
    ],
  },
  // F-304 UX-44: the popup's rename, the code replaced under the new name, and the move of its folder
  "f303-configure-start -> f303-rename-moved (Code tab)": {
    start: "f303-configure-start",
    expected: "f303-rename-moved",
    steps: [
      (): EditCommand => ({
        kind: "renameDeclaration",
        path: "modules/local/greet/main.nf",
        name: "GREET",
        newName: "SAY",
      }),
      replaceText("modules/local/greet/main.nf", "SAY", (text) => text),
      (): EditCommand => ({
        kind: "moveFile",
        path: "modules/local/greet",
        newPath: "modules/local/say",
      }),
    ],
  },
  // F-303 point 4: with two outputs the reads at the call sites follow the renames
  "f303 two outputs start -> f303-outputs-renamed": {
    start: OUTPUTS_START,
    expected: "f303-outputs-renamed",
    steps: [
      update(PAIR_MODULE, "SPLIT", (form) => ({
        ...form,
        outputs: form.outputs.map((o, i) => ({
          ...o,
          name: i === 0 ? "head" : "tail",
        })),
      })),
    ],
  },
  // F-303 point 4: the legacy reads NAME.out.<name> follow the renames too
  "f303 legacy reads start -> f303-outputs-legacy-reads": {
    start: {
      ...OUTPUTS_START,
      "main.nf": `include { SPLIT } from './modules/local/split/main.nf'

workflow {
    SPLIT('hello')
    SPLIT.out.first.view()
    SPLIT.out.second.view()
}
`,
    },
    expected: "f303-outputs-legacy-reads",
    steps: [
      update(PAIR_MODULE, "SPLIT", (form) => ({
        ...form,
        outputs: form.outputs.map((o, i) => ({
          ...o,
          name: i === 0 ? "head" : "tail",
        })),
      })),
    ],
  },
  // every section edited once; a kept record(...) input and a kept storeDir; two callers; the stub removed, then added
  "f303 all-sections start -> f303-configure-all": {
    start: ALL_START,
    expected: "f303-configure-all",
    steps: [
      update(JOIN, "JOIN", (form) => ({
        ...form,
        description: "Joins two words with a tag.",
        directives: [
          ...form.directives.map((d) =>
            d.kind === "named" && d.name === "cpus" ? { ...d, args: "2" } : d,
          ),
          {
            origin: null,
            kind: "named",
            name: "time",
            mode: "expression",
            args: "1.h",
            deprecated: false,
            known: true,
          },
        ],
        // right first, then left renamed to first; the record input stays last
        inputs: [
          form.inputs[1],
          form.inputs[0] && form.inputs[0].kind === "named"
            ? { ...form.inputs[0], name: "first" }
            : form.inputs[0],
          form.inputs[2],
        ].filter((r) => r !== undefined),
        stage: [
          ...form.stage,
          { origin: null, directive: "env", args: "'LABEL', right" },
        ],
        outputs: form.outputs.map((o) => ({ ...o, name: "joined" })),
        topics: form.topics.map((t) =>
          t.kind === "emit" ? { ...t, topic: "tool_versions" } : t,
        ),
        stub: null,
      })),
      update(JOIN, "JOIN", (form) => ({ ...form, stub: "'touch joined.txt'" })),
    ],
  },
  "template-blank -> f505-plugin": {
    start: "../../../packages/lang-2610/templates/blank",
    expected: "f505-plugin",
    steps: [
      (): EditCommand => ({
        kind: "addConfigPlugin",
        path: "nextflow.config",
        id: "nf-schema@3.1.0",
      }),
    ],
  },
  // F-504 step 1: nf-core/fastqc dropped into the typed Hello world and connected
  "template-hello-world -> f504-insert-fastqc": {
    start: HELLO_WORLD,
    expected: "f504-insert-fastqc",
    steps: [
      insertFastqc(null),
      addFastqcCall("FASTQC"),
      connectGreeting("FASTQC"),
    ],
  },
  // F-504 step 2: the module again, the folder reused and the include aliased
  "f504-insert-fastqc -> f504-insert-twice": {
    start: "f504-insert-fastqc",
    expected: "f504-insert-twice",
    steps: [
      insertFastqc("FASTQC_2", false),
      addFastqcCall("FASTQC_2"),
      connectGreeting("FASTQC_2"),
    ],
  },
  // F-504: a registry subworkflow and its pinned requires, nested under it (ADR 0034)
  "template-blank -> f504-insert-subworkflow": {
    start: "../../../packages/lang-2610/templates/blank",
    expected: "f504-insert-subworkflow",
    steps: [
      (): EditCommand => ({
        kind: "insertRegistryModule",
        caller: "main.nf",
        module: "nf-core/bam_applybqsr",
        component: "BAM_APPLYBQSR",
        alias: null,
        bundle: bundleOf("nf-core/bam_applybqsr"),
      }),
    ],
  },
  // F-507: the older nf-core/fastqc release, called and connected
  "template-hello-world -> f507-older-fastqc": {
    start: HELLO_WORLD,
    expected: "f507-older-fastqc",
    steps: [
      insertOlderFastqc,
      addFastqcCall("FASTQC"),
      connectGreeting("FASTQC"),
    ],
  },
  // F-507 step 1: Update to the latest release equals a fresh insert of it
  "f507-older-fastqc -> f504-insert-fastqc": {
    start: "f507-older-fastqc",
    expected: "f504-insert-fastqc",
    steps: [
      (): EditCommand => ({
        kind: "updateRegistryModule",
        folder: "modules/nf-core/fastqc",
        bundle: bundleOf("nf-core/fastqc"),
      }),
    ],
  },
  // F-506 step 2: the inserted fastqc made a local copy; the include follows
  "f504-insert-fastqc -> f506-local-copy": {
    start: "f504-insert-fastqc",
    expected: "f506-local-copy",
    steps: [
      (): EditCommand => ({
        kind: "makeLocalCopy",
        folder: "modules/nf-core/fastqc",
      }),
    ],
  },
  // F-506: a registry subworkflow copied with its nested requires, which keep resolving (ADR 0034)
  "f504-insert-subworkflow -> f506-local-copy-subworkflow": {
    start: "f504-insert-subworkflow",
    expected: "f506-local-copy-subworkflow",
    steps: [
      (): EditCommand => ({
        kind: "makeLocalCopy",
        folder: "modules/nf-core/bam_applybqsr",
      }),
    ],
  },
  // F-313 step 1: a module renamed and then moved from the Files view; the include follows
  "template-hello-world -> f313-move-module": {
    // without nextflow_schema.json: Biome formats the case's copy, so it could never match the template's bytes
    start: Object.fromEntries(
      readTree(join(cases, "../../../packages/lang-2610/templates/hello-world"))
        .filter((f) => f.path !== "nextflow_schema.json")
        .map((f) => [f.path, f.text]),
    ),
    expected: "f313-move-module",
    steps: [
      (): EditCommand => ({
        kind: "moveFile",
        path: "modules/local/say_hello/main.nf",
        newPath: "modules/local/say_hello/hello.nf",
      }),
      (): EditCommand => ({
        kind: "moveFile",
        path: "modules/local/say_hello/hello.nf",
        newPath: "modules/greetings/hello.nf",
      }),
    ],
  },
  // F-313: config includes follow a moved folder
  "f313-move-config -> f313-move-config-after": {
    start: "f313-move-config",
    expected: "f313-move-config-after",
    steps: [
      (): EditCommand => ({
        kind: "moveFile",
        path: "conf",
        newPath: "config",
      }),
    ],
  },
  "f111-start-legacy -> f111-edits-legacy": {
    start: "f111-start-legacy",
    expected: "f111-edits-legacy",
    steps: [
      (s: EditState): EditCommand => ({
        kind: "connect",
        target: entry,
        from: {
          node: node(s, "LEGACY_COUNT@1").id,
          port: node(s, "LEGACY_COUNT@1").outputs[0]?.id ?? "out",
        },
        to: port(s, ".view@1", "in"),
      }),
      (): EditCommand => ({
        kind: "createProcess",
        name: "HELLO",
        caller: "main.nf",
      }),
      (): EditCommand => ({ kind: "addCall", target: entry, callee: "HELLO" }),
    ],
  },
};

describe("F-111 oracle goldens", () => {
  for (const [name, g] of Object.entries(goldens))
    it(`F-111 F-301 F-303 F-311 F-505 F-507 IO-32 IO-33 LA-50 LA-52 step 2 UX-41 step 3 ADR-0011: the scripted edits on ${typeof g.start === "string" ? g.start : "an inline tree"} produce tools/oracle/cases/${g.expected} byte for byte (${name})`, async () => {
      const result = await run(g.start, g.steps);
      for (const [path, text] of Object.entries(result))
        await expect(text).toMatchFileSnapshot(join(cases, g.expected, path));
      // no files beyond the result
      expect(readTree(join(cases, g.expected)).map((f) => f.path)).toEqual(
        Object.keys(result).sort(),
      );
    });
});

/** The text of every file of a state, and the diagnoser's errors for it. */
async function errorsOf(files: Record<string, string>) {
  const { diagnoser } = await diagnoseFiles(
    Object.entries(files).map(([path, text]) => ({ path, text })),
  );
  return diagnoser.all().filter((d) => d.severity === "error");
}
const connectInto = (from: [string, string]) => (s: EditState) =>
  ({
    kind: "connect",
    target: entry,
    from: port(s, ...from),
    to: port(s, "DESCRIBE@1", "sample"),
  }) as EditCommand;

describe("F-302 oracle goldens", () => {
  it("F-302 step 1 UX-25: Connect params.input to DESCRIBE.sample on f302-connect-start equals f302-connect-typed, with no diagnostics", async () => {
    const result = await run("f302-connect-start", [
      connectInto([":params", "input"]),
    ]);
    expect(result).toEqual(tree("f302-connect-typed"));
    expect(await errorsOf(result)).toEqual([]);
  });

  it("F-302 step 2 LA-32: Connect TOUCH's output to DESCRIBE.sample equals f302-connect-mismatch, with one type-mismatch error at the argument", async () => {
    const result = await run("f302-connect-start", [
      connectInto(["TOUCH@1", "out"]),
    ]);
    expect(result).toEqual(tree("f302-connect-mismatch"));
    const errors = await errorsOf(result);
    expect(errors.map((d) => d.code)).toEqual(["type-mismatch"]);
    const [only] = errors;
    expect(only?.path).toBe("main.nf");
    expect(result["main.nf"]?.slice(only?.range.start, only?.range.end)).toBe(
      "touch",
    );
  });

  it("F-302 step 3: Disconnect DESCRIBE.sample on f302-connect-typed equals f302-connect-start byte for byte, parses, and has the call-arity error only", async () => {
    const result = await run("f302-connect-typed", [
      (s) => ({
        kind: "disconnect",
        target: entry,
        port: port(s, "DESCRIBE@1", "sample"),
      }),
    ]);
    expect(result).toEqual(tree("f302-connect-start"));
    expect((await errorsOf(result)).map((d) => d.code)).toEqual(["call-arity"]);
  });
});

const legacyStart = {
  "main.nf":
    "workflow ALIGN {\n    take:\n    reads\n\n    main:\n    reads.view()\n}\n\nworkflow {\n    reads = channel.of('a', 'b')\n    ALIGN(reads)\n}\n",
};

describe("F-307 oracle goldens", () => {
  const align = { path: "subworkflows/local/align/main.nf", workflow: "ALIGN" };
  const sort = { path: "subworkflows/local/sort/main.nf", workflow: "SORT" };
  const golden = async (expected: string, result: Record<string, string>) => {
    for (const [path, text] of Object.entries(result))
      await expect(text).toMatchFileSnapshot(join(cases, expected, path));
    expect(readTree(join(cases, expected)).map((f) => f.path)).toEqual(
      Object.keys(result).sort(),
    );
  };

  it("F-307 step 2 UX-51: f307-workflow-tabs plus AddTake equals oracle case f307-add-take", async () => {
    await golden(
      "f307-add-take",
      await run("f307-workflow-tabs", [
        (): EditCommand => ({
          kind: "addTake",
          target: align,
          name: "index",
          type: "Channel<String>",
        }),
      ]),
    );
  });

  it("F-307 step 2 UX-51: f307-workflow-tabs plus AddEmit equals oracle case f307-add-emit", async () => {
    await golden(
      "f307-add-emit",
      await run("f307-workflow-tabs", [
        (): EditCommand => ({
          kind: "addEmit",
          target: sort,
          name: "extra",
          type: "Channel<String>",
        }),
      ]),
    );
  });

  it("F-307 step 2 UX-51: a legacy workflow plus AddEmit equals oracle case f307-add-emit-legacy", async () => {
    await golden(
      "f307-add-emit-legacy",
      await run(legacyStart, [
        (): EditCommand => ({
          kind: "addEmit",
          target: { path: "main.nf", workflow: "ALIGN" },
          name: "extra",
          type: null,
        }),
      ]),
    );
  });

  it("F-307 step 2 UX-51: a legacy workflow with two unnamed emits plus AddEmit equals oracle case f307-add-emit-legacy-unnamed", async () => {
    await golden(
      "f307-add-emit-legacy-unnamed",
      await run(
        {
          "main.nf":
            "workflow ALIGN {\n    take:\n    reads\n\n    main:\n    doubled = reads.map { v -> v * 2 }\n\n    emit:\n    reads\n    doubled\n}\n\nworkflow {\n    ALIGN(channel.of(1, 2))\n}\n",
        },
        [
          (): EditCommand => ({
            kind: "addEmit",
            target: { path: "main.nf", workflow: "ALIGN" },
            name: "extra",
            type: null,
          }),
        ],
      ),
    );
  });
});

describe("F-310 oracle goldens", () => {
  const delete_ =
    (...locals: string[]) =>
    (s: EditState): EditCommand => ({
      kind: "deleteNodes",
      target: entry,
      nodes: locals.map((l) => node(s, l).id),
    });

  it("F-310 step 2 UX-26 AR-23: DeleteNodes of SIZE and STAMP on f310-delete-start equals f310-delete-multi", async () => {
    const result = await run("f310-delete-start", [
      delete_("SIZE@1", "STAMP@1"),
    ]);
    expect(result).toEqual(tree("f310-delete-multi"));
  });

  it("F-310 ADR-0064: DeleteNodes of SIZE on f310-delete-start turns `make = MAKE()` into `MAKE()`, equal to f310-delete-unread", async () => {
    const result = await run("f310-delete-start", [delete_("SIZE@1")]);
    expect(result).toEqual(tree("f310-delete-unread"));
  });
});

/** Applies the plan of each palette add in turn, as the page does, and returns the files. */
async function runPlans(
  start: string | Record<string, string>,
  requests: readonly PaletteAddRequest[],
): Promise<Record<string, string>> {
  const state = await stateFor(
    typeof start === "string"
      ? Object.fromEntries(
          readTree(join(cases, start)).map((f) => [f.path, f.text]),
        )
      : start,
  );
  for (const request of requests)
    for (const command of paletteAddPlan(state, request).commands)
      commit(state, accepted(state, command));
  expect(state.model.diagnostics()).toEqual([]);
  return texts(state);
}

const BLANK = "../../../packages/lang-2610/templates/blank";
const add = (
  item: string,
  choice?: PaletteAddRequest["choice"],
): PaletteAddRequest => ({
  item,
  target: entry,
  ...(choice ? { choice } : {}),
});

const paletteGoldens: Record<
  string,
  { start: string; expected: string; requests: PaletteAddRequest[] }
> = {
  "f314-palette-start -> f314-palette-adds": {
    start: "f314-palette-start",
    expected: "f314-palette-adds",
    requests: [
      add("factory:of"),
      add("record"),
      add("enum"),
      add("function"),
      add("include", { path: "lib/greetings.nf", name: "shout" }),
      add("params"),
      add("output"),
      add("exec-process"),
      add("include-pipeline", { path: "pipelines/greet/main.nf" }),
    ],
  },
  "f314-include-start -> f314-include-calls": {
    start: "f314-include-start",
    expected: "f314-include-calls",
    requests: [
      add("include", { path: "modules/local/count/main.nf", name: "COUNT" }),
      add("include", {
        path: "subworkflows/local/tally/main.nf",
        name: "TALLY",
      }),
      add("include-pipeline", { path: "pipelines/defaults/main.nf" }),
    ],
  },
  "template-blank -> f314-blank-output": {
    start: BLANK,
    expected: "f314-blank-output",
    requests: [add("output")],
  },
  "template-blank -> f314-agent": {
    start: BLANK,
    expected: "f314-agent",
    requests: [add("agent")],
  },
  "template-blank -> f314-config-blocks": {
    start: BLANK,
    expected: "f314-config-blocks",
    requests: [
      "process",
      "profiles",
      "params",
      "env",
      "manifest",
      "executor",
      "docker",
      "singularity",
      "apptainer",
      "conda",
      "wave",
    ].map((scope) => add(`config:${scope}`)),
  },
  "template-blank -> f314-factories-lint": {
    start: BLANK,
    expected: "f314-factories-lint",
    requests: [
      "of",
      "fromPath",
      "fromList",
      "value",
      "empty",
      "topic",
      "interval",
      "watchPath",
      "fromLineage",
    ].map((name) => add(`factory:${name}`)),
  },
};

describe("F-314 oracle goldens", () => {
  for (const [name, g] of Object.entries(paletteGoldens))
    it(`F-314 step 6 UX-12: the palette adds on ${g.start} produce tools/oracle/cases/${g.expected} byte for byte (${name})`, async () => {
      const result = await runPlans(g.start, g.requests);
      for (const [path, text] of Object.entries(result))
        await expect(text).toMatchFileSnapshot(join(cases, g.expected, path));
      expect(readTree(join(cases, g.expected)).map((f) => f.path)).toEqual(
        Object.keys(result).sort(),
      );
    });
});

describe("F-314 plugin include goldens", () => {
  for (const [expected, plugin, item] of [
    [
      "f314-plugin-include",
      "nf-schema@3.1.0",
      "plugin:nf-schema:function:samplesheetToList",
    ],
    [
      "f314-plugin-factory-include",
      "nf-sqldb@0.7.0",
      "plugin:nf-sqldb:factory:fromQuery",
    ],
  ] as const)
    it(`F-314 step 6 UX-12: ${item} added to the blank template with its plugin declared produces tools/oracle/cases/${expected} byte for byte`, async () => {
      const state = await stateFor(tree(BLANK));
      commit(
        state,
        accepted(state, {
          kind: "addConfigPlugin",
          path: "nextflow.config",
          id: plugin,
        }),
      );
      for (const command of paletteAddPlan(state, { item, target: entry })
        .commands)
        commit(state, accepted(state, command));
      const result = texts(state);
      for (const [path, text] of Object.entries(result))
        await expect(text).toMatchFileSnapshot(join(cases, expected, path));
      expect(readTree(join(cases, expected)).map((f) => f.path)).toEqual(
        Object.keys(result).sort(),
      );
    });
});

describe("F-314 operator inserts golden", () => {
  // what each operator is called on: most take a channel of paths; join and groupBy need records and tuples
  const RECEIVERS: Record<string, string> = {
    join: "channel.of(record(id: 'a'))",
    groupBy: "channel.of(tuple('a', 1))",
  };

  it("F-314 step 6 UX-12: every operator insert text of palette.yaml, on a suitable channel, produces tools/oracle/cases/f314-operator-inserts byte for byte", async () => {
    const state = await stateFor(tree(BLANK));
    const operators = state.palette.categories
      .flatMap((c) => [
        ...(c.items ?? []),
        ...(c.groups ?? []).flatMap((g) => g.items),
      ])
      .filter((i) => i.kind === "operator");
    expect(operators.length).toBeGreaterThan(10);
    const text = operators
      .map(
        (o) =>
          `${RECEIVERS[o.name] ?? "channel.fromPath('*.txt')"}.${o.name}${"insert" in o ? o.insert : ""}`,
      )
      .join("\n");
    commit(
      state,
      accepted(state, { kind: "addStatements", target: entry, text }),
    );
    const result = texts(state);
    for (const [path, body] of Object.entries(result))
      await expect(body).toMatchFileSnapshot(
        join(cases, "f314-operator-inserts", path),
      );
    expect(
      readTree(join(cases, "f314-operator-inserts")).map((f) => f.path),
    ).toEqual(Object.keys(result).sort());
  });
});

describe("F-320 oracle goldens", () => {
  /** The two commands of the drop plan for greeting_file over `to`, the plan made once from the start state. */
  const drop = (to: string): ((s: EditState) => EditCommand)[] => {
    let commands: readonly EditCommand[] = [];
    return [0, 1].map((i) => (s: EditState): EditCommand => {
      if (i === 0)
        commands = portDropPlan(s, {
          ...entry,
          from: port(s, "greeting_file", "out"),
          node: node(s, to).id,
        }).commands;
      return commands[i] as EditCommand;
    });
  };
  const golden = async (expected: string, result: Record<string, string>) => {
    for (const [path, text] of Object.entries(result))
      await expect(text).toMatchFileSnapshot(join(cases, expected, path));
    expect(readTree(join(cases, expected)).map((f) => f.path)).toEqual(
      Object.keys(result).sort(),
    );
  };

  it("F-320 step 1 UX-25: f320-drop-start plus the drop plan over COUNT equals oracle case f320-drop-input", async () => {
    await golden(
      "f320-drop-input",
      await run("f320-drop-start", drop("COUNT@1")),
    );
  });

  it("F-320 step 2 UX-51: f320-drop-start plus the drop plan over TALLY equals oracle case f320-drop-take", async () => {
    await golden(
      "f320-drop-take",
      await run("f320-drop-start", drop("TALLY@1")),
    );
  });
});

describe("F-308 oracle goldens", () => {
  it("F-308 step 1 UX-15: f308-insert-start plus filter on the SAY_HELLO to COUNT edge equals oracle case f308-insert-filter", async () => {
    const result = await run("f308-insert-start", [
      (s) => ({
        kind: "insertOperator",
        target: entry,
        to: port(s, "COUNT@1", "greeting"),
        operator: "filter",
      }),
    ]);
    for (const [path, text] of Object.entries(result))
      await expect(text).toMatchFileSnapshot(
        join(cases, "f308-insert-filter", path),
      );
    expect(
      readTree(join(cases, "f308-insert-filter")).map((f) => f.path),
    ).toEqual(Object.keys(result).sort());
  });
});

describe("F-316 oracle goldens", () => {
  const align = { path: "subworkflows/local/align/main.nf", workflow: "ALIGN" };
  const sort = { path: "subworkflows/local/sort/main.nf", workflow: "SORT" };
  const golden = async (expected: string, result: Record<string, string>) => {
    for (const [path, text] of Object.entries(result))
      await expect(text).toMatchFileSnapshot(join(cases, expected, path));
    expect(readTree(join(cases, expected)).map((f) => f.path)).toEqual(
      Object.keys(result).sort(),
    );
  };
  const formUpdate =
    (
      target: { path: string; workflow: string },
      change: (form: WorkflowForm) => WorkflowForm,
    ) =>
    (s: EditState): EditCommand => {
      const file = s.model.file(target.path);
      return {
        kind: "updateDeclaration",
        path: target.path,
        name: target.workflow,
        form: change(
          workflowForm(
            file?.source as ScriptSourceFile,
            file?.declarations.get(target.workflow)?.declaration as WorkflowDef,
          ),
        ),
      };
    };

  it("F-316 step 1 UX-51 AR-23: f316-start plus removing take index (form route) equals f307-workflow-tabs byte for byte", async () => {
    const result = await run("f316-start", [
      formUpdate(align, (f) => ({
        ...f,
        takes: f.takes.filter((t) => t.name !== "index"),
      })),
    ]);
    expect(result).toEqual(tree("f307-workflow-tabs"));
    expect(
      await run("f316-start", [
        (): EditCommand => ({
          kind: "removeTake",
          target: align,
          name: "index",
        }),
      ]),
    ).toEqual(tree("f307-workflow-tabs"));
  });

  it("F-316 step 2 UX-51: f307-workflow-tabs plus renaming SORT's emit sorted to upper equals oracle case f316-rename-emit", async () => {
    await golden(
      "f316-rename-emit",
      await run("f307-workflow-tabs", [
        formUpdate(sort, (f) => ({
          ...f,
          emits: f.emits.map((e) =>
            e.kind === "named" && e.name === "sorted"
              ? { ...e, name: "upper" }
              : e,
          ),
        })),
      ]),
    );
  });

  it("F-316 UX-51 ADR-0068: f307-workflow-tabs plus removing SORT's emit report equals oracle case f316-remove-emit", async () => {
    await golden(
      "f316-remove-emit",
      await run("f307-workflow-tabs", [
        (): EditCommand => ({
          kind: "removeEmit",
          target: sort,
          name: "report",
        }),
      ]),
    );
  });
});

describe("F-306 oracle goldens", () => {
  const module = "modules/local/legacy_count/main.nf";
  const golden = async (expected: string, result: Record<string, string>) => {
    for (const [path, text] of Object.entries(result))
      await expect(text).toMatchFileSnapshot(join(cases, expected, path));
    expect(readTree(join(cases, expected)).map((f) => f.path)).toEqual(
      Object.keys(result).sort(),
    );
  };
  const legacyUpdate =
    (change: (form: LegacyProcessForm) => LegacyProcessForm) =>
    (s: EditState): EditCommand => {
      const file = s.model.file(module);
      return {
        kind: "updateDeclaration",
        path: module,
        name: "LEGACY_COUNT",
        form: change(
          legacyProcessForm(
            file?.source as ScriptSourceFile,
            file?.declarations.get("LEGACY_COUNT")
              ?.declaration as LegacyProcess,
            s.catalogue,
          ),
        ),
      };
    };

  it("F-306 step 1 LA-10: f306-start plus renaming the tuple component reads to fastq and adding val(args) equals oracle case f306-legacy-inputs byte for byte", async () => {
    await golden(
      "f306-legacy-inputs",
      await run("f306-start", [
        legacyUpdate((f) => ({
          ...f,
          inputs: [
            ...f.inputs.map((row) =>
              row.kind === "qualified" && row.qualifier === "tuple"
                ? {
                    ...row,
                    components: row.components.map((c) =>
                      c.arg === "reads" ? { ...c, arg: "fastq" } : c,
                    ),
                  }
                : row,
            ),
            {
              origin: null,
              kind: "qualified" as const,
              qualifier: "val",
              arg: "args",
              options: "",
              components: [],
              description: "",
            },
          ],
        })),
      ]),
    );
  });

  it("F-306 LA-21: f306-start plus renaming the emit txt to counts equals oracle case f306-legacy-emit, the typed caller's read following", async () => {
    await golden(
      "f306-legacy-emit",
      await run("f306-start", [
        legacyUpdate((f) => ({
          ...f,
          outputs: f.outputs.map((o) =>
            o.kind === "qualified" && o.emit === "txt"
              ? { ...o, emit: "counts" }
              : o,
          ),
        })),
      ]),
    );
  });

  it("F-306 UX-41: f306-start plus options on an input component, an optional output, a description, a directive and a stub equals oracle case f306-legacy-options", async () => {
    await golden(
      "f306-legacy-options",
      await run("f306-start", [
        legacyUpdate((f) => ({
          ...f,
          description: "Counts the lines of the reads.",
          inputs: f.inputs.map((row) =>
            row.kind === "qualified" && row.qualifier === "tuple"
              ? {
                  ...row,
                  components: row.components.map((c) =>
                    c.arg === "reads"
                      ? { ...c, options: "arity: '1', stageAs: 'reads*'" }
                      : c,
                  ),
                }
              : row,
          ),
          outputs: [
            ...f.outputs,
            {
              origin: null,
              kind: "qualified" as const,
              qualifier: "path",
              arg: "'log.txt'",
              options: "",
              components: [],
              emit: "log",
              optional: true,
              topic: "",
              description: "The log, when there is one.",
            },
          ],
          directives: [
            ...f.directives,
            {
              origin: null,
              kind: "named" as const,
              name: "cpus",
              mode: "expression" as const,
              args: "2",
              deprecated: false,
              known: true,
            },
          ],
        })),
      ]),
    );
  });

  it("F-306 UX-41: f306-start plus each, env and stdin inputs and stdout and eval outputs, as the form writes them, equals oracle case f306-legacy-qualifiers (its call then passes values instead of the null the edit wrote)", async () => {
    const line = (
      qualifier: string,
      arg: string,
    ): {
      origin: null;
      kind: "qualified";
      qualifier: string;
      arg: string;
      options: string;
      components: never[];
    } => ({
      origin: null,
      kind: "qualified",
      qualifier,
      arg,
      options: "",
      components: [],
    });
    await golden(
      "f306-legacy-qualifiers",
      await run("f306-start", [
        legacyUpdate((f) => ({
          ...f,
          inputs: [
            ...f.inputs,
            { ...line("each", "level"), description: "" },
            { ...line("env", "'GREETING'"), description: "" },
            { ...line("stdin", ""), description: "" },
          ],
          outputs: [
            ...f.outputs,
            {
              ...line("stdout", ""),
              emit: "",
              optional: false,
              topic: "",
              description: "",
            },
            {
              ...line("eval", "'echo done'"),
              emit: "done",
              optional: false,
              topic: "",
              description: "",
            },
          ],
        })),
        (s): EditCommand => ({
          kind: "replaceFileText",
          path: "main.nf",
          text: (s.model.file("main.nf")?.source.text ?? "").replace(
            "LEGACY_COUNT(ch_reads, null, null, null)",
            "LEGACY_COUNT(ch_reads, channel.of(1, 2), 'hello', 'input')",
          ),
        }),
      ]),
    );
  });

  it("F-306 LA-21: f306-legacy-callers plus renaming the emit txt to counts equals oracle case f306-legacy-callers-emit, the legacy callers' LEGACY_COUNT.out.txt read following", async () => {
    await golden(
      "f306-legacy-callers-emit",
      await run("f306-legacy-callers", [
        legacyUpdate((f) => ({
          ...f,
          outputs: f.outputs.map((o) =>
            o.kind === "qualified" && o.emit === "txt"
              ? { ...o, emit: "counts" }
              : o,
          ),
        })),
      ]),
    );
  });
});

describe("F-305 oracle goldens", () => {
  const golden = async (expected: string, result: Record<string, string>) => {
    for (const [path, text] of Object.entries(result))
      await expect(text).toMatchFileSnapshot(join(cases, expected, path));
    expect(readTree(join(cases, expected)).map((f) => f.path)).toEqual(
      Object.keys(result).sort(),
    );
  };
  /** The command the popup would send for the form at `at`, changed by `change`. */
  const edit =
    <F extends DeclarationForm>(
      at: FormAddress | ((s: EditState) => FormAddress),
      change: (form: F) => F,
    ) =>
    (s: EditState): EditCommand => {
      const where = typeof at === "function" ? at(s) : at;
      const read = formAt(s, where);
      if (!("form" in read)) throw new Error(read.message);
      const command = formCommand(where, change(read.form as F));
      if (command === null) throw new Error("no command");
      return command;
    };
  const statement = (local: string) => (s: EditState) =>
    ({
      kind: "statement",
      target: entry,
      node: node(s, local).id,
    }) as const;

  const FORMS: ((state: EditState) => EditCommand)[] = [
    // the params block: a rename (the reads follow), a changed default and a new param
    edit<ParamsForm>({ kind: "params", path: "main.nf" }, (f) => ({
      ...f,
      params: [
        ...f.params.map((p) =>
          p.name === "greeting"
            ? { ...p, name: "salutation" }
            : p.name === "suffix"
              ? { ...p, value: "!" }
              : p,
        ),
        {
          origin: null,
          name: "times",
          type: "Integer",
          mode: "expression" as const,
          value: "2",
        },
      ],
    })),
    // the output block: a rename (the publish entry follows) and a new path
    edit<OutputsForm>({ kind: "outputs", path: "main.nf" }, (f) => ({
      ...f,
      outputs: f.outputs.map((o) => ({
        ...o,
        name: "salutation_file",
        path: "salutations",
      })),
    })),
    // the chain's closure
    edit<ChainForm>(statement("shouted"), (f) => ({
      ...f,
      steps: f.steps.map((step) =>
        step.kind === "step"
          ? { ...step, closure: "g -> g.toUpperCase() + params.suffix" }
          : step,
      ),
    })),
    // the factory: a literal changed and one added
    edit<FactoryForm>(statement("greetings"), (f) => ({
      ...f,
      args: [
        ...f.args.map((a) =>
          a.mode === "string" ? { ...a, value: "Salut" } : a,
        ),
        { origin: null, name: "", mode: "string" as const, value: "Hola" },
      ],
    })),
  ];

  it("F-305 step 1 UX-41 LA-24 LA-25 LA-26: f305-forms-start plus one edit of each kind (params, output, chain, factory) equals oracle case f305-forms", async () => {
    await golden("f305-forms", await run("f305-forms-start", FORMS));
  });

  it("F-305 step 1 UX-41: f305-forms plus removing the last output equals oracle case f305-output-removed (the output block and publish: go together)", async () => {
    await golden(
      "f305-output-removed",
      await run("f305-forms", [
        edit<OutputsForm>({ kind: "outputs", path: "main.nf" }, (f) => ({
          ...f,
          outputs: [],
        })),
      ]),
    );
  });
});

describe("F-322 oracle goldens", () => {
  const golden = async (expected: string, result: Record<string, string>) => {
    for (const [path, text] of Object.entries(result))
      await expect(text).toMatchFileSnapshot(join(cases, expected, path));
    expect(readTree(join(cases, expected)).map((f) => f.path)).toEqual(
      Object.keys(result).sort(),
    );
  };
  const migrate = (): EditCommand => ({
    kind: "migrateProcess",
    path: "modules/local/legacy_count/main.nf",
    name: "LEGACY_COUNT",
    types: [
      { name: "meta", type: "Map" },
      { name: "reads", type: "Path" },
    ],
  });

  it("F-322 step 2 LA-14: f306-start plus MigrateProcess(LEGACY_COUNT, meta Map, reads Path) equals oracle case f322-migrated byte for byte", async () => {
    await golden("f322-migrated", await run("f306-start", [migrate]));
  });

  it("F-322 LA-14: f306-legacy-callers plus the same command equals oracle case f322-legacy-callers-migrated", async () => {
    await golden(
      "f322-legacy-callers-migrated",
      await run("f306-legacy-callers", [migrate]),
    );
  });

  it("F-322 LA-14: f322-sole-legacy-callers plus MigrateProcess(LEGACY_SOLE, reads Path) equals oracle case f322-sole-legacy-callers-migrated (the sole output keeps its name)", async () => {
    await golden(
      "f322-sole-legacy-callers-migrated",
      await run("f322-sole-legacy-callers", [
        () => ({
          kind: "migrateProcess",
          path: "modules/local/legacy_sole/main.nf",
          name: "LEGACY_SOLE",
          types: [{ name: "reads", type: "Path" }],
        }),
      ]),
    );
  });

  it("F-322 LA-14: f322-sole-typed-caller plus MigrateProcess(LEGACY_SOLE, reads Path) equals oracle case f322-sole-typed-caller-migrated (the typed caller reads the call itself)", async () => {
    await golden(
      "f322-sole-typed-caller-migrated",
      await run("f322-sole-typed-caller", [
        () => ({
          kind: "migrateProcess",
          path: "modules/local/legacy_sole/main.nf",
          name: "LEGACY_SOLE",
          types: [{ name: "reads", type: "Path" }],
        }),
      ]),
    );
  });
});

describe("F-323 goldens", () => {
  const golden = async (expected: string, result: Record<string, string>) => {
    for (const [path, text] of Object.entries(result))
      await expect(text).toMatchFileSnapshot(join(cases, expected, path));
    expect(readTree(join(cases, expected)).map((f) => f.path)).toEqual(
      Object.keys(result).sort(),
    );
  };
  const LIB = "lib/samples.nf";
  const declaration = (name: string) => (s: EditState) => {
    const file = s.model.file(LIB);
    return {
      file: file?.source as ScriptSourceFile,
      d: file?.declarations.get(name)?.declaration,
    };
  };

  /** The form edits of the plan: a record, a function and an include. */
  const FORMS = [
    (s: EditState): EditCommand => {
      const { file, d } = declaration("Sample")(s);
      const form: RecordForm = recordForm(file, d as RecordDef);
      return {
        kind: "updateDeclaration",
        path: LIB,
        name: "Sample",
        form: {
          ...form,
          fields: [
            { origin: 0, name: "name", type: "String" },
            { origin: 1, name: "kind", type: "Kind?" },
            { origin: null, name: "lanes", type: "Integer" },
          ],
        },
      };
    },
    (s: EditState): EditCommand => {
      const { file, d } = declaration("greet")(s);
      const form: FunctionForm = functionForm(file, d as FunctionDef);
      return {
        kind: "updateDeclaration",
        path: LIB,
        name: "greet",
        form: {
          ...form,
          params: [
            { origin: 0, kind: "named", name: "name", type: "String?" },
            { origin: null, kind: "named", name: "excited", type: "Boolean?" },
          ],
          returnType: "String?",
          body: 'excited ? "Hello, ${name}!" : "Hello, ${name}."',
        },
      };
    },
    (s: EditState): EditCommand => {
      const include = s.model.file("lib/report.nf")?.includes[0];
      if (include?.kind !== "script") throw new Error("no include");
      const form: IncludeForm = includeForm(include.node, include.target);
      return {
        kind: "updateInclude",
        path: "lib/report.nf",
        index: 0,
        form: {
          ...form,
          entries: [
            { origin: 0, name: "greet", alias: "" },
            { origin: 1, name: "shout", alias: "yell" },
            { origin: 3, name: "Kind", alias: "" },
            { origin: null, name: "whisper", alias: "" },
          ],
        },
      };
    },
  ];

  it("F-323 steps 1 to 3 UX-41: f323-forms-start plus one record, one function and one include edit equals oracle case f323-forms", async () => {
    await golden("f323-forms", await run("f323-forms-start", FORMS));
  });
});

describe("F-602 schema builder goldens", () => {
  const golden = async (expected: string, result: Record<string, string>) => {
    for (const [path, text] of Object.entries(result))
      await expect(text).toMatchFileSnapshot(join(cases, expected, path));
    expect(readTree(join(cases, expected)).map((f) => f.path)).toEqual(
      Object.keys(result).sort(),
    );
  };
  const times = (type: "integer" | "number"): SchemaParamRow => ({
    origin: null as string | null,
    name: "times",
    type,
    default: 2,
    description: "",
    helpText: "",
    enum: null,
    pattern: "",
    format: "" as const,
    required: false,
    hidden: false,
    editable: true,
  });
  const addTimes = (): EditCommand => ({
    kind: "updateParams",
    path: "main.nf",
    params: [
      {
        origin: "greeting",
        name: "greeting",
        type: "String",
        value: "'Hello, world!'",
      },
      { origin: "suffix", name: "suffix", type: "String", value: "''" },
      { origin: null, name: "times", type: "Integer", value: "2" },
    ],
  });
  const schemaWith = (state: EditState, row: SchemaParamRow) => {
    const form = formOf(
      readSchema(texts(state)["nextflow_schema.json"] as string),
    );
    return {
      ...form,
      groups: form.groups.map((g, i) =>
        i === 0
          ? {
              ...g,
              params: [...g.params.filter((p) => p.name !== "times"), row],
            }
          : g,
      ),
    };
  };

  it("F-602 step 1 FI-10: f602-start plus times in the params block and the offer added to the schema equals oracle case f602-param-added", async () => {
    await golden(
      "f602-param-added",
      await run("f602-start", [
        addTimes,
        (s): EditCommand => ({
          kind: "updateSchema",
          path: "nextflow_schema.json",
          form: schemaWith(s, times("integer")),
        }),
      ]),
    );
  });

  it("F-602 step 2 FI-11: f602-param-added with times changed to number in the schema and Float in the params block equals oracle case f602-type-fixed", async () => {
    await golden(
      "f602-type-fixed",
      await run("f602-param-added", [
        (s): EditCommand => ({
          kind: "updateSchema",
          path: "nextflow_schema.json",
          form: schemaWith(s, {
            ...times("number"),
            origin: "times",
          }),
        }),
        (): EditCommand => ({
          kind: "updateParams",
          path: "main.nf",
          params: [
            {
              origin: "greeting",
              name: "greeting",
              type: "String",
              value: "'Hello, world!'",
            },
            { origin: "suffix", name: "suffix", type: "String", value: "''" },
            { origin: "times", name: "times", type: "Float", value: "2" },
          ],
        }),
      ]),
    );
  });

  it("F-602 step 3 FI-11: f602-start with greeting renamed salutation in the schema builder equals oracle case f602-renamed (the params block, its reads, the schema entry and the config follow)", async () => {
    await golden(
      "f602-renamed",
      await run("f602-start", [
        (s): EditCommand => {
          const form = formOf(
            readSchema(texts(s)["nextflow_schema.json"] as string),
          );
          return {
            kind: "updateSchema",
            path: "nextflow_schema.json",
            form: {
              ...form,
              groups: form.groups.map((g) => ({
                ...g,
                params: g.params.map((p) =>
                  p.name === "greeting" ? { ...p, name: "salutation" } : p,
                ),
              })),
            },
          };
        },
      ]),
    );
  });
});

describe("F-603 samplesheet schema golden", () => {
  const TEMPLATE = "../../../packages/lang-2610/templates/samplesheet-multiqc";

  it("F-603 step 1 FI-13: the Samplesheet to MultiQC template plus strandedness: String? on Sample, then the missing-column fix, equals oracle case f603-column-added", async () => {
    const start = tree(TEMPLATE);
    const main = (start["main.nf"] as string).replace(
      "    fastq_2: Path?\n",
      "    fastq_2: Path?\n    strandedness: String?\n",
    );
    // the quick fix the problems panel offers on the new field
    const { diagnoser } = await diagnoseFiles(
      Object.entries({ ...start, "main.nf": main }).map(([path, text]) => ({
        path,
        text,
      })),
    );
    const found = diagnoser
      .file("main.nf")
      .find((d) => d.code === "samplesheet-missing-column");
    expect(found?.fix?.title).toBe(
      "Add column `strandedness` to assets/schema_input.json",
    );
    const fix = found?.fix as NonNullable<typeof found>["fix"] & object;
    const result = await run(start, [
      (): EditCommand => ({
        kind: "replaceFileText",
        path: "main.nf",
        text: main,
      }),
      (s): EditCommand => ({
        kind: "replaceFileText",
        path: fix.path,
        text: applyTextEdits(texts(s)[fix.path] as string, fix.edits),
      }),
    ]);
    for (const [path, text] of Object.entries(result))
      await expect(text).toMatchFileSnapshot(
        join(cases, "f603-column-added", path),
      );
    expect(
      readTree(join(cases, "f603-column-added")).map((f) => f.path),
    ).toEqual(Object.keys(result).sort());
  });
});

describe("F-414 oracle goldens", () => {
  it("F-414 step 7: importing tools/oracle/cases/f414-pipeline-repo into the blank template with the default choices produces tools/oracle/cases/f414-import-pipeline byte for byte", async () => {
    const state = await stateFor(
      Object.fromEntries(
        readTree(
          new URL("../../../lang-2610/templates/blank", import.meta.url)
            .pathname,
        ).map((f) => [f.path, f.text]),
      ),
    );
    const files = readTree(join(cases, "f414-pipeline-repo"));
    const base = {
      target: entry,
      name: "greetings",
      label: "example/greetings",
      files,
    };
    const review = pipelineReview(state, {
      target: entry,
      name: "greetings",
      paths: files.map((f) => f.path),
      files,
    });
    const configs = review.configs.filter((c) => c.ticked).map((c) => c.path);
    const plan = importPipelinePlan(state, {
      ...base,
      choices: {
        configs,
        declare: review.reads
          .filter(
            (r) =>
              r.kind === "declare" &&
              r.configs.some((c) => configs.includes(c)),
          )
          .map((r) => r.name),
      },
    });
    for (const command of plan.commands)
      commit(state, accepted(state, command));
    expect(state.model.diagnostics()).toEqual([]);
    const result = texts(state);
    for (const [path, text] of Object.entries(result))
      await expect(text).toMatchFileSnapshot(
        join(cases, "f414-import-pipeline", path),
      );
    expect(
      readTree(join(cases, "f414-import-pipeline")).map((f) => f.path),
    ).toEqual(Object.keys(result).sort());
  });
});
