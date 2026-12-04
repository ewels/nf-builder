import type {
  EditCommand,
  FunctionDef,
  FunctionForm,
  ScriptSourceFile,
} from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import type { EditState } from "../../src/edit/apply";
import { functionForm } from "../../src/form/read-declarations";
import { accepted, commit, refused, stateFor, texts } from "./helpers";

const LIB = `nextflow.enable.types = true

/** Says hello. */
def greet(name: String, shout: Boolean) -> String {
    // the greeting
    return shout ? "HELLO \${name}" : "Hello \${name}"
}

def whisper(text: String) -> String {
    return text.toLowerCase()
}
`;

const MAIN = `nextflow.enable.types = true

include { greet ; whisper as quiet } from './lib/x.nf'

workflow {
    println greet('a', true)
    println quiet('B')
}
`;

const OTHER = `nextflow.enable.types = true

include { greet as hello } from './lib/x.nf'

workflow {
    println hello('c', false)
}
`;

const files = { "lib/x.nf": LIB, "main.nf": MAIN, "other.nf": OTHER };

const formOf = (state: EditState, name: string): FunctionForm => {
  const model = state.model.file("lib/x.nf");
  return functionForm(
    model?.source as ScriptSourceFile,
    model?.declarations.get(name)?.declaration as FunctionDef,
  );
};

const update = (form: FunctionForm): EditCommand => ({
  kind: "updateDeclaration",
  path: "lib/x.nf",
  name: form.name,
  form,
});

describe("F-323 UpdateDeclaration on a function", () => {
  it("F-323 step 2 AR-21: a new parameter appends `null` at every call, in the file and in includers, aliased or not", async () => {
    const state = await stateFor(files);
    const form = formOf(state, "greet");
    const result = accepted(
      state,
      update({
        ...form,
        params: [
          ...form.params,
          { origin: null, kind: "named", name: "times", type: "Integer?" },
        ],
      }),
    );
    expect(result.files.map((f) => f.path).sort()).toEqual([
      "lib/x.nf",
      "main.nf",
      "other.nf",
    ]);
    commit(state, result);
    expect(texts(state)["lib/x.nf"]).toContain(
      "def greet(name: String, shout: Boolean, times: Integer?) -> String {",
    );
    expect(texts(state)["lib/x.nf"]).toContain("/** Says hello. */");
    expect(texts(state)["main.nf"]).toContain("greet('a', true, null)");
    expect(texts(state)["other.nf"]).toContain("hello('c', false, null)");
    expect(texts(state)["main.nf"]).toContain("quiet('B')");
  });

  it("F-323 step 2: reordering and removing parameters remaps and drops arguments", async () => {
    const state = await stateFor(files);
    const form = formOf(state, "greet");
    const [name, shout] = form.params;
    const swapped = accepted(
      state,
      update({ ...form, params: [shout, name] as never }),
    );
    commit(state, swapped);
    expect(texts(state)["main.nf"]).toContain("greet(true, 'a')");
    expect(texts(state)["other.nf"]).toContain("hello(false, 'c')");
    const now = formOf(state, "greet");
    const dropped = accepted(
      state,
      update({ ...now, params: [now.params[0]] as never }),
    );
    commit(state, dropped);
    expect(texts(state)["main.nf"]).toContain("greet(true)");
    expect(texts(state)["lib/x.nf"]).toContain("def greet(shout: Boolean)");
  });

  it("F-323 step 2: a renamed parameter is renamed in an unchanged body", async () => {
    const state = await stateFor(files);
    const form = formOf(state, "greet");
    const result = accepted(
      state,
      update({
        ...form,
        params: [
          { origin: 0, kind: "named", name: "who", type: "String" },
          form.params[1] as never,
        ],
      }),
    );
    commit(state, result);
    const text = texts(state)["lib/x.nf"] ?? "";
    expect(text).toContain("def greet(who: String, shout: Boolean)");
    expect(text).toContain("${who}");
    expect(text).toContain("// the greeting");
    expect(text).not.toContain("${name}");
    // the calls need no change for a rename
    expect(texts(state)["main.nf"]).toContain("greet('a', true)");
  });

  it("F-323 step 2: return type and body change", async () => {
    const state = await stateFor(files);
    const form = formOf(state, "whisper");
    const result = accepted(
      state,
      update({
        ...form,
        returnType: "String?",
        body: "if (text == 'x') {\n    return null\n}\nreturn text.toUpperCase()",
      }),
    );
    commit(state, result);
    const text = texts(state)["lib/x.nf"] ?? "";
    expect(text).toContain("def whisper(text: String) -> String? {");
    expect(text).toContain("return text.toUpperCase()");
    expect(text).not.toContain("toLowerCase");
    expect(text).toContain("// the greeting");
    expect(formOf(state, "whisper").returnType).toBe("String?");
    const bad = refused(
      state,
      update({ ...formOf(state, "whisper"), body: "return (" }),
    );
    expect(bad.fields?.[0]?.field.section).toBe("body");
    const escaped = refused(
      state,
      update({
        ...formOf(state, "whisper"),
        body: "return 1\n}\ndef other() {\nreturn 2",
      }),
    );
    expect(escaped.fields?.[0]?.field.section).toBe("body");
  });

  it("F-323 step 2: legacy-typed parameters stay code rows and keep their nodes", async () => {
    const state = await stateFor({
      "lib/x.nf": "def mix(def a, String b, c = 1, d) {\n    return d\n}\n",
      "main.nf":
        "include { mix } from './lib/x.nf'\n\nworkflow {\n    println mix(1, 'b', 2, 3)\n}\n",
    });
    const form = formOf(state, "mix");
    expect(form.params.map((p) => p.kind)).toEqual([
      "code",
      "code",
      "code",
      "named",
    ]);
    const result = accepted(
      state,
      update({
        ...form,
        params: [
          ...form.params.slice(0, 3),
          { origin: 3, kind: "named", name: "e", type: "" },
        ],
      }),
    );
    commit(state, result);
    const text = texts(state)["lib/x.nf"] ?? "";
    // the rows keep their nodes; the printer lays the whole declaration out (LA-45), so `def a` reads `a`
    expect(text).toContain("def mix(a, b: String, c = 1, e)");
    expect(text).toContain("return e");
  });

  it("F-323 step 2: a piped use, an overload and a recursive call refuse a parameter change and change nothing", async () => {
    const add = (form: FunctionForm): FunctionForm => ({
      ...form,
      params: [
        ...form.params,
        { origin: null, kind: "named", name: "extra", type: "" },
      ],
    });
    const piped = await stateFor({
      "lib/x.nf": "def f(a) {\n    return a\n}\n",
      "main.nf":
        "include { f } from './lib/x.nf'\n\nworkflow {\n    channel.of(1) | f\n}\n",
    });
    const before = texts(piped);
    const one = refused(piped, update(add(formOf(piped, "f"))));
    expect(one.message).toMatch(/pipe/);
    expect(texts(piped)).toEqual(before);

    const overload = await stateFor({
      "lib/x.nf":
        "def g(a) {\n    return a\n}\n\ndef g(a, b) {\n    return b\n}\n",
    });
    const two = refused(overload, update(add(formOf(overload, "g"))));
    expect(two.message).toContain("more than one definition");

    const recursive = await stateFor({
      "lib/x.nf":
        "def fib(n) {\n    return n < 2 ? n : fib(n - 1) + fib(n - 2)\n}\n",
    });
    const three = refused(recursive, update(add(formOf(recursive, "fib"))));
    expect(three.message).toMatch(/calls itself/);
    // a body change alone is fine for a recursive function
    accepted(
      recursive,
      update({ ...formOf(recursive, "fib"), body: "return n" }),
    );

    const closure = await stateFor({
      "lib/x.nf": "def h(a, b) {\n    return a\n}\n",
      "main.nf":
        "include { h } from './lib/x.nf'\n\nworkflow {\n    h(1) { it }\n}\n",
    });
    const four = refused(closure, update(add(formOf(closure, "h"))));
    expect(four.message).toMatch(/closure/);
  });
});
