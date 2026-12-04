import type { SchemaForm } from "@nf-builder/engine";
import { describe, expect, it } from "vitest";
import {
  addGroup,
  addRow,
  columnsAsForm,
  columnsOfForm,
  formFromOffers,
  homeOf,
  keyOfTitle,
  newRow,
  removeGroup,
  removeRow,
  renamesOf,
  uniqueName,
  updateGroup,
  updateRow,
} from "../src/schema/schema-ops";

const a = { ...newRow("a"), origin: "a" };
const b = { ...newRow("b"), origin: "b" };
const form: SchemaForm = {
  groups: [
    { origin: "g", key: "g", title: "G", description: "", params: [a] },
    { origin: "h", key: "h", title: "H", description: "", params: [] },
  ],
  ungrouped: [b],
};

describe("F-602 schema ops", () => {
  it("FI-10: rows are updated, added, removed and located by name", () => {
    expect(
      updateRow(form, "a", { type: "integer" }).groups[0]?.params[0],
    ).toMatchObject({
      type: "integer",
    });
    expect(updateRow(form, "b", { hidden: true }).ungrouped[0]?.hidden).toBe(
      true,
    );
    expect(addRow(form, "h", newRow("c")).groups[1]?.params).toHaveLength(1);
    expect(addRow(form, null, newRow("c")).ungrouped).toHaveLength(2);
    expect(removeRow(form, "a").groups[0]?.params).toEqual([]);
    expect(homeOf(form, "a")).toBe("g");
    expect(homeOf(form, "b")).toBeNull();
    expect(homeOf(form, "zz")).toBeUndefined();
    expect(uniqueName(form, "a")).toBe("a_2");
    expect(uniqueName(form, "c")).toBe("c");
  });

  it("FI-10: a new group's key is the snake_case of its title, kept unique; only an empty group is removed", () => {
    expect(keyOfTitle(" Input & Output options ")).toBe("input_output_options");
    const next = addGroup(addGroup(form, "G"), "G");
    expect(next.groups.map((g) => g.key)).toEqual(["g", "h", "g_2", "g_3"]);
    expect(next.groups[2]?.origin).toBeNull();
    expect(updateGroup(form, "g", { title: "New" }).groups[0]?.title).toBe(
      "New",
    );
    expect(removeGroup(form, "g").groups).toHaveLength(2);
    expect(removeGroup(form, "h").groups.map((g) => g.key)).toEqual(["g"]);
  });

  it("FI-11: renamesOf lists the changed names; formFromOffers makes one group", () => {
    expect(renamesOf(updateRow(form, "a", { name: "z" }))).toEqual(
      new Map([["a", "z"]]),
    );
    expect(formFromOffers([]).groups).toEqual([]);
    expect(formFromOffers([newRow("x")]).groups[0]?.params).toHaveLength(1);
  });
});

describe("F-603 samplesheet columns as one group", () => {
  const col = (name: string, origin: string | null) => ({
    ...newRow(name),
    origin,
    exists: true,
    errorMessage: "No",
  });

  it("FI-13: the columns are one group that a params-editor change leaves as columns again, new rows with the column keys", () => {
    const columns = [col("id", "id"), col("fastq_1", "fastq_1")];
    const shared = columnsAsForm({ columns });
    expect(shared.groups.map((g) => [g.key, g.params.length])).toEqual([
      ["columns", 2],
    ]);
    expect(shared.ungrouped).toEqual([]);
    expect(columnsOfForm(shared)).toEqual({ columns });
    const grown = columnsOfForm(addRow(shared, "columns", newRow("lane")));
    expect(grown.columns.at(-1)).toMatchObject({
      name: "lane",
      origin: null,
      exists: false,
      errorMessage: "",
    });
    expect(
      columnsOfForm(updateRow(shared, "id", { exists: false })).columns[0],
    ).toMatchObject({ name: "id", exists: false });
  });
});
