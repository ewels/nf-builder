import { describe, expect, it } from "vitest";
import { paletteAdd } from "../src/palette/use-palette-add";
import { toastStore } from "../src/ui/toast-store";

const shown = () => toastStore.getState().toasts.map((t) => t.text);

describe("F-301 palette add message", () => {
  it("F-301 F-319 QA-11: the same message said twice in a row is one toast whose text changes, so it is announced again", async () => {
    const item = { key: "operator:map", label: "map" };
    await paletteAdd(item, null);
    const first = shown();
    await paletteAdd(item, null);
    const second = shown();
    expect(first).toEqual(["map can't be added from the palette yet."]);
    expect(second).toHaveLength(1);
    expect(second[0]).not.toBe(first[0]);
    expect(second[0]?.trim()).toBe(first[0]);
    await paletteAdd(item, null);
    expect(shown()[0]).not.toBe(second[0]);
  });
});
