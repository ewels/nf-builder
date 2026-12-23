import { describe, expect, it } from "vitest";
import { metroErrorText } from "../../src/metro/error-text";

describe("F-724 metro error text", () => {
  it("F-724 step 4: a Python traceback gives its reason alone, on one line or several", () => {
    const trace = [
      "Traceback (most recent call last):",
      '  File "/lib/pyodide/_base.py", line 597, in eval_code_async',
      "    await CodeRunner(",
      "          ^^^^^^^^^^^",
      '  File "/lib/nf_metro/parser.py", line 40, in parse',
      "    raise ValueError(message)",
      "ValueError: Line 3: no stations",
      "",
    ].join("\n");
    expect(metroErrorText(trace)).toBe("Line 3: no stations");
    expect(
      metroErrorText(
        `${trace.trim()}\nand more:\n  a[A]\n`.replace(
          "ValueError: ",
          "nf_metro.errors.EmptyGraphError: ",
        ),
      ),
    ).toBe("Line 3: no stations\nand more:\n  a[A]");
  });

  it("F-724 step 4: a leading exception class goes, with or without a traceback", () => {
    for (const name of [
      "ValueError",
      "KeyError",
      "nf_metro.errors.EmptyGraphError",
      "StopException",
    ])
      expect(metroErrorText(`${name}: the map defines no stations`)).toBe(
        "the map defines no stations",
      );
  });

  it("F-724 step 4: other text is unchanged", () => {
    for (const text of [
      "boom",
      "two\nlines",
      "Line 3: no stations",
      "Warning: kept",
      "see ValueError: kept",
      "nf metro Error: kept",
    ])
      expect(metroErrorText(text)).toBe(text);
  });
});
