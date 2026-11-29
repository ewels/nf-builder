import type {
  ChainForm,
  DeclarationForm,
  FactoryForm,
  OutputsForm,
  ParamsForm,
  Projection,
} from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import {
  createEngineService,
  type DeclarationFormResult,
  type EngineRefusal,
  type ProjectChange,
} from "../../src";
import { installedPackVersions } from "../../src/packs";

const version = installedPackVersions()[0] as string;

const MAIN = [
  "nextflow.enable.types = true",
  "",
  "params {",
  "    greeting: String = 'Hello'",
  "    times: Integer = 1",
  "}",
  "",
  "workflow {",
  "    main:",
  "    names = channel.of('a', 'b')",
  "    shout = names.map { n -> n.toUpperCase() }.view()",
  "    msg = channel.of(params.greeting)",
  "",
  "    publish:",
  "    greeting_file = shout",
  "}",
  "",
  "output {",
  "    greeting_file: Channel<String> {",
  "        path 'greetings'",
  "    }",
  "}",
  "",
].join("\n");

const opened = async () => {
  const service = createEngineService();
  await service.open({ version, files: [{ path: "main.nf", text: MAIN }] });
  const projection = (
    (await service.project("main.nf", null)) as { projection: Projection }
  ).projection;
  return { service, projection };
};
const must = <T extends object>(r: T | EngineRefusal): T => {
  if ("ok" in r && r.ok === false)
    throw new Error(`refused: ${r.code}: ${r.message}`);
  return r as T;
};
const nodeId = (p: Projection, suffix: string) =>
  p.nodes.find((n) => n.id.endsWith(suffix))?.id ?? "";
const target = { path: "main.nf", workflow: null };

describe("F-305 the Code tab for params, outputs, chains and factories", () => {
  it("F-305 UX-43: formAt gives each form with the text the Code tab shows", async () => {
    const { service, projection } = await opened();
    const params = must(
      await service.formAt({ kind: "params", path: "main.nf" }),
    ) as DeclarationFormResult;
    expect(params.form.kind).toBe("params");
    expect(params.text).toBe(
      "params {\n    greeting: String = 'Hello'\n    times: Integer = 1\n}",
    );
    const outputs = must(
      await service.formAt({ kind: "outputs", path: "main.nf" }),
    ) as DeclarationFormResult;
    expect((outputs.form as OutputsForm).outputs[0]).toMatchObject({
      name: "greeting_file",
      path: "greetings",
      custom: false,
      source: "shout",
    });
    const chain = must(
      await service.formAt({
        kind: "statement",
        target,
        node: nodeId(projection, "/shout"),
      }),
    ) as DeclarationFormResult;
    expect(chain.text).toBe("names.map { n -> n.toUpperCase() }.view()");
    expect(chain.choices.operators).toContain("map");
    expect(chain.choices.factories).toContain("of");
    expect(structuredClone(chain)).toEqual(chain);
  });

  it("F-305 UX-44: parseDeclaration gives the form of edited text, and refuses text of another kind or that doesn't parse", async () => {
    const { service, projection } = await opened();
    const at = {
      kind: "statement",
      target,
      node: nodeId(projection, "/shout"),
    } as const;
    const parsed = must(
      await service.parseDeclaration({
        at,
        text: "names.map { n -> n.toLowerCase() }.filter { n -> n != 'a' }.view()",
      }),
    );
    expect((parsed.form as ChainForm).steps.map((s) => s.kind)).toEqual([
      "step",
      "step",
      "step",
    ]);
    expect(
      await service.parseDeclaration({ at, text: "channel.of('a')" }),
    ).toMatchObject({ ok: false });
    expect(
      await service.parseDeclaration({ at, text: "names.map { " }),
    ).toMatchObject({ ok: false, code: "does-not-parse" });
    const p = must(
      await service.parseDeclaration({
        at: { kind: "params", path: "main.nf" },
        text: "params {\n    other: String\n}",
      }),
    );
    expect((p.form as ParamsForm).params[0]?.name).toBe("other");
    expect(
      await service.parseDeclaration({
        at: { kind: "params", path: "main.nf" },
        text: "output {\n}",
      }),
    ).toMatchObject({ ok: false });
  });

  it("F-305 UX-44: declarationText renders a form edit over the project's text, or over the Code tab's own", async () => {
    const { service, projection } = await opened();
    const at = {
      kind: "statement",
      target,
      node: nodeId(projection, "/shout"),
    } as const;
    const read = must(await service.formAt(at));
    const form = read.form as ChainForm;
    const edited: DeclarationForm = {
      ...form,
      steps: form.steps.map((s, i) =>
        i === 0 && s.kind === "step"
          ? { ...s, closure: "n -> n.reverse()" }
          : s,
      ),
    };
    const shown = must(
      await service.declarationText({ at, base: null, form: edited }),
    );
    expect(shown.text).toBe("names.map { n -> n.reverse() }.view()");
    // an unchanged form leaves the text as it is
    expect(
      must(await service.declarationText({ at, base: null, form })).text,
    ).toBe(read.text);
    // the Code tab's own text is the base
    const based = must(
      await service.declarationText({
        at,
        base: "names.map { n -> n }.view()",
        form: {
          ...form,
          steps: [
            {
              origin: 0,
              kind: "step",
              operator: "map",
              args: "",
              closure: "n -> n",
            },
            {
              origin: 1,
              kind: "step",
              operator: "view",
              args: "",
              closure: null,
            },
          ],
        },
      }),
    );
    expect(based.text).toBe("names.map { n -> n }.view()");
    const params = must(
      await service.formAt({ kind: "params", path: "main.nf" }),
    );
    const pf = params.form as ParamsForm;
    const text = must(
      await service.declarationText({
        at: { kind: "params", path: "main.nf" },
        base: null,
        form: {
          ...pf,
          params: [
            { ...(pf.params[0] as ParamsForm["params"][number]), value: "Hi" },
            ...pf.params.slice(1),
          ],
        },
      }),
    ).text;
    expect(text).toBe(
      "params {\n    greeting: String = 'Hi'\n    times: Integer = 1\n}",
    );
  });

  it("F-305 UX-43: text that closes the wrapper workflow and injects declarations is refused for a chain and a factory, by parse, format and apply", async () => {
    const { service, projection } = await opened();
    const injected =
      "names.view()\n}\n\nworkflow INJECTED {\n    main:\n    channel.of(1).view()";
    for (const suffix of ["/shout", "/names"]) {
      const at = {
        kind: "statement",
        target,
        node: nodeId(projection, suffix),
      } as const;
      const text =
        suffix === "/shout"
          ? injected
          : injected.replace("names.view()", "channel.of(1)");
      expect(await service.parseDeclaration({ at, text })).toMatchObject({
        ok: false,
      });
      expect(await service.formatDeclaration({ at, text })).toMatchObject({
        ok: false,
      });
      const rev = must(await service.formAt(at)).revision;
      expect(
        await service.apply({ kind: "replaceDeclaration", at, text }, rev),
      ).toMatchObject({ ok: false, code: "invalid" });
    }
    // trailing text after the expression is refused too
    const at = {
      kind: "statement",
      target,
      node: nodeId(projection, "/shout"),
    } as const;
    expect(
      await service.parseDeclaration({ at, text: "names.view() names.view()" }),
    ).toMatchObject({ ok: false });
  });

  it("F-305 UX-44: declarationText renders an outputs form edit, a removed row and the empty block", async () => {
    const { service } = await opened();
    const at = { kind: "outputs", path: "main.nf" } as const;
    const read = must(await service.formAt(at));
    const form = read.form as OutputsForm;
    const edited = must(
      await service.declarationText({
        at,
        base: null,
        form: {
          ...form,
          outputs: form.outputs.map((o) => ({
            ...o,
            name: "hello_file",
            path: "hello",
          })),
        },
      }),
    );
    expect(edited.text).toBe(
      "output {\n    hello_file: Channel<String> {\n        path 'hello'\n    }\n}",
    );
    expect(
      must(await service.declarationText({ at, base: null, form })).text,
    ).toBe(read.text);
    expect(
      must(
        await service.declarationText({
          at,
          base: null,
          form: { ...form, outputs: [] },
        }),
      ).text,
    ).toBe("output {\n}");
  });

  it("F-305 UX-43: formatDeclaration prints a statement and a block as nextflow lint -format does", async () => {
    const { service, projection } = await opened();
    const at = {
      kind: "statement",
      target,
      node: nodeId(projection, "/shout"),
    } as const;
    const printed = must(
      await service.formatDeclaration({
        at,
        text: "names.map({n->n.toUpperCase()}).view( )",
      }),
    );
    expect(printed.text).toBe("names.map { n -> n.toUpperCase() }.view()");
    expect(
      must(
        await service.formatDeclaration({
          at: { kind: "params", path: "main.nf" },
          text: "params {\n  greeting:String='x'\n}",
        }),
      ).text,
    ).toBe("params {\n    greeting: String = 'x'\n}");
  });

  it("F-305 UX-43 UX-44: ReplaceDeclaration applies the Code tab's text for a chain, a factory, params and outputs, as written", async () => {
    const { service, projection } = await opened();
    const revision = must(
      await service.formAt({ kind: "params", path: "main.nf" }),
    ).revision;
    const apply = async (
      at: Parameters<typeof service.formAt>[0],
      text: string,
      rev: number,
    ) =>
      must(
        await service.apply({ kind: "replaceDeclaration", at, text }, rev),
      ) as ProjectChange;
    const chainAt = {
      kind: "statement",
      target,
      node: nodeId(projection, "/shout"),
    } as const;
    const one = await apply(chainAt, "names.map { n -> n }.view()", revision);
    expect(one.files.find((f) => f.path === "main.nf")?.text).toBe(
      MAIN.replace(
        "names.map { n -> n.toUpperCase() }.view()",
        "names.map { n -> n }.view()",
      ),
    );
    const factoryAt = {
      kind: "statement",
      target,
      node: nodeId(projection, "/names"),
    } as const;
    const two = await apply(factoryAt, "channel.of('x')", one.revision);
    expect(two.files[0]?.text).toContain("names = channel.of('x')");
    // a text of the other kind is refused
    const wrong = await service.apply(
      {
        kind: "replaceDeclaration",
        at: factoryAt,
        text: "names.map { n -> n }",
      },
      two.revision,
    );
    expect(wrong).toMatchObject({ ok: false, code: "invalid" });
    // renaming a param in the Code tab follows its reads
    const three = await apply(
      { kind: "params", path: "main.nf" },
      "params {\n    salutation: String = 'Hello'\n    times: Integer = 1\n}",
      two.revision,
    );
    const text = three.files.find((f) => f.path === "main.nf")?.text ?? "";
    expect(text).toContain("channel.of(params.salutation)");
    // and an output's publish entry
    const four = await apply(
      { kind: "outputs", path: "main.nf" },
      "output {\n    hello_file: Channel<String> {\n        path 'greetings'\n    }\n}",
      three.revision,
    );
    expect(four.files.find((f) => f.path === "main.nf")?.text).toContain(
      "hello_file = shout",
    );
  });
});
