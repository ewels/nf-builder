import { describe, expect, it } from "vitest";
import { installedPackVersions } from "../src/packs";
import { loadPalette } from "../src/palette";
import { paletteAction } from "../src/palette-actions";

describe("F-301 F-314 palette actions", () => {
  it("F-314 UX-12: every construct, factory, non-plugins config and plugin function or factory item has an action; operators have none until F-308", async () => {
    const view = await loadPalette(installedPackVersions()[0] as string);
    const items = view.categories.flatMap((c) => [
      ...c.items,
      ...c.groups.flatMap((g) => g.items),
    ]);
    expect(items.length).toBeGreaterThan(20);
    const without = items
      .filter((i) => paletteAction(i) === null)
      .map((i) => i.key);
    expect(without).toEqual(["config:plugins"]);
    expect(paletteAction({ key: "operator:filter" })).toEqual({
      kind: "operator",
      name: "filter",
    });
    expect(paletteAction({ key: "process" })).toEqual({ kind: "process" });
    expect(paletteAction({ key: "workflow" })).toEqual({ kind: "workflow" });
    expect(paletteAction({ key: "factory:of" })).toEqual({
      kind: "factory",
      name: "of",
    });
    expect(paletteAction({ key: "config:docker" })).toEqual({
      kind: "config",
      scope: "docker",
    });
    expect(
      paletteAction({ key: "plugin:nf-schema:function:samplesheetToList" }),
    ).toEqual({
      kind: "plugin",
      id: "nf-schema",
      item: "function",
      name: "samplesheetToList",
    });
    expect(paletteAction({ key: "plugin:nf-schema:operator:x" })).toEqual({
      kind: "plugin",
      id: "nf-schema",
      item: "operator",
      name: "x",
    });
    expect(paletteAction({ key: "registry:plugin:nf-schema" })).toBeNull();
  });
});
