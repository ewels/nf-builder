import { describe, expect, it } from "vitest";
import { createEngineService } from "../../src";
import { installedPackVersions } from "../../src/packs";
import { declaration, viewOf } from "./helpers";

const version = installedPackVersions()[0] as string;

const REGISTRY = "This is a registry module, so its text is read-only.";

const typedProcess = (name: string, extra = "") => `nextflow.enable.types = true

/**
 * Own text.
 *
 * @param a Da
 * @return o1 R1
 */
process ${name} {
    input:
    a: Integer

    output:
    o1: Path = file('a')

    script:
    'x'
}
${extra}`;

describe("F-726 docsView", () => {
  it("F-726 UX-85: a field's place is its own lines, the declaration's first line, or its schema key", async () => {
    const schema = JSON.stringify(
      {
        title: "T",
        $defs: {
          g: { title: "G", properties: { a: { type: "string" } } },
        },
      },
      null,
      2,
    );
    const nf = `${typedProcess("A")}
process B {
    script:
    'x'
}
`;
    const view = await viewOf({
      "main.nf": nf,
      "nextflow_schema.json": schema,
    });
    const slice = (
      place:
        | { path: string; range: { start: number; end: number } }
        | undefined,
    ) =>
      (place?.path === "main.nf" ? nf : schema).slice(
        place?.range.start,
        place?.range.end,
      );
    const [a, b] = view.processes;
    // a description is its text's lines, an input or output its tag's
    expect(slice(a?.description.place)).toBe(" * Own text.");
    expect(slice(a?.inputs[0]?.field?.place)).toBe(" * @param a Da");
    expect(slice(a?.outputs[0]?.field?.place)).toBe(" * @return o1 R1");
    expect(b?.description.place.path).toBe("main.nf");
    expect(slice(b?.description.place)).toBe("process B {");
    expect(slice(view.title?.place)).toBe('"title": "T"');
    expect(slice(view.description?.place)).toBe("{");
    const group = view.groups[0];
    expect(slice(group?.title?.place)).toBe('"title": "G"');
    // no key yet: the whole member
    expect(slice(group?.description?.place)).toMatch(/^"g": \{[\s\S]*\}$/);
    expect(slice(group?.params[0]?.helpText.place)).toMatch(/^"a": \{/);
  });

  it("F-726 UX-85: a field's place is as narrow as its tag or key, else the comment or member", async () => {
    const nf = `nextflow.enable.types = true

/** First line.
 *
 * Second paragraph.
 * @param a Da,
 *        continued
 * @return Unnamed
 */
process A {
    input:
    a: Integer
    b: Integer

    output:
    file('a')

    script:
    'x'
}
`;
    const schema = JSON.stringify(
      {
        properties: {
          p: { type: "string", description: "D", help_text: "H" },
        },
      },
      null,
      2,
    );
    for (const eol of ["\n", "\r\n"]) {
      const text = nf.replaceAll("\n", eol);
      const view = await viewOf({
        "main.nf": text,
        "nextflow_schema.json": schema,
      });
      const a = view.processes[0];
      const slice = (
        place:
          | { path: string; range: { start: number; end: number } }
          | undefined,
      ) =>
        (place?.path === "main.nf" ? text : schema)
          .slice(place?.range.start, place?.range.end)
          .replaceAll("\r\n", "\n");
      expect(slice(a?.description.place)).toBe(
        "/** First line.\n *\n * Second paragraph.",
      );
      expect(slice(a?.inputs[0]?.field?.place)).toBe(
        " * @param a Da,\n *        continued",
      );
      // no tag yet: the whole comment
      expect(slice(a?.inputs[1]?.field?.place)).toMatch(/^\/\*\*[\s\S]*\*\/$/);
      expect(slice(a?.outputs[0]?.field?.place)).toBe(" * @return Unnamed");
      const p = view.groups[0]?.params[0];
      expect(slice(p?.description.place)).toBe('"description": "D"');
      expect(slice(p?.helpText.place)).toBe('"help_text": "H"');
    }
  });

  it("F-726 FI-45: groups follow the file's order, with Other first and hidden params listed", async () => {
    const view = await viewOf({
      "nextflow_schema.json": JSON.stringify(
        {
          title: "Demo pipeline parameters",
          description: "About",
          $defs: {
            b_opts: {
              title: "B options",
              properties: {
                hid: {
                  type: "string",
                  hidden: true,
                  description: "Hidden",
                  help_text: "Help",
                  default: "x",
                  pattern: "^x$",
                },
              },
              required: ["hid"],
            },
            manifest: { properties: { nope: { type: "string" } } },
            a_opts: { properties: { z: { type: "integer" } } },
          },
          allOf: [{ $ref: "#/$defs/a_opts" }, { $ref: "#/$defs/b_opts" }],
          properties: { top: { type: "string", description: "Top" } },
        },
        null,
        2,
      ),
    });
    expect(view.schema).toBe("ok");
    expect(view.title?.text).toBe("Demo pipeline parameters");
    expect(view.description?.text).toBe("About");
    expect(view.groups.map((g) => [g.key, g.heading])).toEqual([
      [null, "Other"],
      ["b_opts", "B options"],
      ["a_opts", "a_opts"],
    ]);
    expect(view.groups[0]?.title).toBeNull();
    const hid = view.groups[1]?.params[0];
    expect(hid).toMatchObject({
      name: "hid",
      type: "string",
      default: "x",
      pattern: "^x$",
      required: true,
      hidden: true,
      place: { path: "nextflow_schema.json" },
      description: {
        text: "Hidden",
        target: {
          kind: "param",
          group: "b_opts",
          name: "hid",
          field: "description",
        },
      },
      helpText: { text: "Help" },
    });
    expect(hid?.place.line).toBeGreaterThan(1);
  });

  it('F-726 UX-80: the heading drops "pipeline parameters", then falls back to manifest.name', async () => {
    const schema = (title: string) => JSON.stringify({ title });
    const config = "manifest {\n    name = 'me/demo'\n}\n";
    expect(
      (
        await viewOf({
          "nextflow_schema.json": schema("Demo Pipeline Parameters"),
          "nextflow.config": config,
        })
      ).heading,
    ).toBe("Demo");
    expect(
      (
        await viewOf({
          "nextflow_schema.json": "{}",
          "nextflow.config": config,
        })
      ).heading,
    ).toBe("me/demo");
    const none = await viewOf({ "main.nf": "workflow {\n}\n" });
    expect(none).toMatchObject({
      heading: "Pipeline",
      title: null,
      description: null,
      schema: "missing",
      readme: null,
      groups: [],
    });
    expect((await viewOf({ "readme.md": "# x\n" })).readme).toBe("readme.md");
    expect(
      (await viewOf({ "readme.md": "# x\n", "README.md": "# y\n" })).readme,
    ).toBe("README.md");
    expect((await viewOf({ "README.rst": "x\n" })).readme).toBeNull();
  });

  it("F-726 FI-45: registry modules and doubled names are locked, with the reason", async () => {
    const view = await viewOf({
      "main.nf":
        "workflow {\n}\n\ndef f(a) {\n    a\n}\n\ndef f(a, b) {\n    a\n}\n",
      "modules/nf-core/tool/main.nf": typedProcess("TOOL"),
      "modules/nf-core/tool/meta.yml": "name: tool\n",
      "other.nf": typedProcess("TOOL"),
    });
    const [registry, local] = view.processes.filter((p) => p.name === "TOOL");
    expect(registry?.registry).toBe(true);
    expect(registry?.duplicate).toBe(true);
    for (const field of [
      registry?.description,
      ...(registry?.inputs ?? []).map((r) => r.field),
      ...(registry?.outputs ?? []).map((r) => r.field),
    ])
      expect(field?.locked).toBe(REGISTRY);
    expect(local?.registry).toBe(false);
    expect(local?.duplicate).toBe(true);
    expect(local?.description.locked).toBeNull();
    expect(view.functions[0]?.description.locked).toBe(
      "Two declarations here are called f, so this can only be edited in code.",
    );
    expect(view.functions[0]?.duplicate).toBe(false);
  });

  it("F-726 FI-45: meta.yml inputs replace the process's on the site", async () => {
    const view = await viewOf({
      "modules/local/m/main.nf": typedProcess("M"),
      "modules/local/m/meta.yml":
        "name: m\ndescription: Meta **text**\ninput:\n  - - a:\n        type: integer\n        description: From meta\n",
      "modules/local/n/main.nf": typedProcess("N"),
      "modules/local/n/meta.yml": "name: [\n",
    });
    const m = declaration(view.processes, "M");
    expect(m.meta).toEqual({
      path: "modules/local/m/meta.yml",
      description: "Meta **text**",
    });
    expect(m.inputs.map((r) => r.field?.onSite)).toEqual([false]);
    expect(m.outputs.map((r) => r.field?.onSite)).toEqual([true]);
    expect(m.description.onSite).toBe(true);
    expect(m.place).toMatchObject({ path: "modules/local/m/main.nf", line: 9 });
    expect(declaration(view.processes, "N").meta).toBeNull();
  });

  it("F-726 UX-80: an unreadable schema is reported and a script that doesn't parse is left out", async () => {
    const view = await viewOf({
      "nextflow_schema.json": "{ not json",
      "main.nf":
        "/** Second. */\nworkflow B {\n    main:\n    x = 1\n}\n\n/** Entry. */\nworkflow {\n}\n\nworkflow A {\n    main:\n    x = 1\n}\n\nrecord R {\n    id: String\n}\n",
      "broken.nf": "process BROKEN {\n    script:\n",
    });
    expect(view).toMatchObject({
      schema: "unreadable",
      title: null,
      description: null,
      groups: [],
    });
    expect(view.processes).toEqual([]);
    expect(view.workflows.map((w) => w.name)).toEqual([null, "A", "B"]);
    expect(view.workflows[0]?.description.text).toBe("Entry.");
  });

  it("F-726 AR-23: the service answers docsView with the revision", async () => {
    const service = createEngineService();
    expect(await service.docsView()).toMatchObject({
      ok: false,
      code: "no-project",
    });
    const summary = await service.open({
      version,
      files: [{ path: "main.nf", text: "workflow {\n}\n" }],
    });
    expect(await service.docsView()).toMatchObject({
      revision: summary.revision,
      view: { heading: "Pipeline", workflows: [{ name: null }] },
    });
  });
});
