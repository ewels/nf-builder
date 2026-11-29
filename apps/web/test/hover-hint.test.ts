import { describe, expect, it } from "vitest";
import { hoverHint } from "../src/popup/hover-hint";

describe("F-317 hover hint", () => {
  it("F-317 QA-11: the chord is written for the platform", () => {
    expect(hoverHint("Linux x86_64")).toBe(
      "Ctrl+K then Ctrl+I shows help for the code at the cursor.",
    );
    expect(hoverHint("MacIntel")).toBe(
      "⌘K then ⌘I shows help for the code at the cursor.",
    );
  });
});
