import { describe, expect, it } from "vitest";
import { readSchema } from "../../src/schema/document";
import {
  normaliseSchemaRef,
  samplesheetLinks,
  samplesheetPaths,
} from "../../src/schema/samplesheet-links";
import { diagnoseFiles } from "../diagnostics/open";

const MAIN = `nextflow.enable.types = true

record Sample {
    id: String
    reads: Path
}

params {
    input: Channel<Sample>
    other: Channel<Record>
    maps: Channel<Map>
    ref: Path
}

workflow {
}
`;
const entry = (extra: Record<string, unknown>) => ({
  type: "string",
  format: "file-path",
  ...extra,
});
const schemaOf = (props: Record<string, unknown>) =>
  JSON.stringify({
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "object",
    $defs: { g: { type: "object", properties: props } },
    allOf: [{ $ref: "#/$defs/g" }],
  });

async function links(
  main: string,
  props: Record<string, unknown>,
  extra: { path: string; text: string }[] = [],
) {
  const text = schemaOf(props);
  const { model } = await diagnoseFiles([
    { path: "main.nf", text: main },
    { path: "nextflow_schema.json", text },
    ...extra,
  ]);
  return {
    text,
    list: samplesheetLinks({
      model,
      entryPath: "main.nf",
      schema: readSchema(text),
      schemaPath: "nextflow_schema.json",
    }),
  };
}

describe("F-603 samplesheet links", () => {
  it("FI-13 a Channel<Sample> param whose entry names a schema links Sample to it", async () => {
    const { list, text } = await links(MAIN, {
      input: entry({ schema: "assets/schema_input.json" }),
    });
    expect(list).toHaveLength(1);
    const link = list[0];
    expect(link?.param).toBe("input");
    expect(link?.schemaPath).toBe("assets/schema_input.json");
    expect(link?.record?.name).toBe("Sample");
    expect(link?.record?.path).toBe("main.nf");
    expect(link?.record?.def.fields.map((f) => f.name.name)).toEqual([
      "id",
      "reads",
    ]);
    expect(text.slice(link?.valueRange.start, link?.valueRange.end)).toBe(
      '"assets/schema_input.json"',
    );
  });

  it("FI-13 a record included from another file resolves", async () => {
    const main = `nextflow.enable.types = true

include { Sample } from './types.nf'

params {
    input: Channel<Sample>
}

workflow {
}
`;
    const { list } = await links(
      main,
      { input: entry({ schema: "assets/schema_input.json" }) },
      [
        {
          path: "types.nf",
          text: "nextflow.enable.types = true\n\nrecord Sample {\n    id: String\n}\n",
        },
      ],
    );
    expect(list[0]?.record?.path).toBe("types.nf");
    expect(list[0]?.record?.name).toBe("Sample");
  });

  it("FI-13 Channel<Record>, Channel<Map> and Path params link no record", async () => {
    const { list } = await links(MAIN, {
      other: entry({ schema: "a.json" }),
      maps: entry({ schema: "b.json" }),
      ref: entry({ schema: "c.json" }),
    });
    expect(list.map((l) => [l.param, l.record])).toEqual([
      ["other", null],
      ["maps", null],
      ["ref", null],
    ]);
  });

  it("FI-13 absolute, URL, .. and ${} schema values link nothing", async () => {
    for (const value of [
      "/etc/x.json",
      "https://example.org/s.json",
      "../s.json",
      "assets/../../s.json",
      "${projectDir}/s.json",
      "",
    ]) {
      expect(normaliseSchemaRef(value), value).toBeNull();
      const { list } = await links(MAIN, { input: entry({ schema: value }) });
      expect(list, value).toEqual([]);
    }
    expect(normaliseSchemaRef("./assets/s.json")).toBe("assets/s.json");
    expect(normaliseSchemaRef("assets//s.json")).toBe("assets/s.json");
  });

  it("FI-13 assets/schema_input.json is a samplesheet path without a link", async () => {
    const has = (p: string) =>
      p === "assets/schema_input.json" || p === "x/other.json";
    expect(samplesheetPaths([], has)).toEqual(["assets/schema_input.json"]);
    const { list } = await links(MAIN, {
      input: entry({ schema: "x/other.json" }),
    });
    expect(samplesheetPaths(list, has)).toEqual([
      "x/other.json",
      "assets/schema_input.json",
    ]);
    expect(samplesheetPaths(list, () => false)).toEqual([]);
  });
});
