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
          "KeyError: ",
        ),
      ),
    ).toBe("KeyError: Line 3: no stations\nand more:\n  a[A]");
  });

  it("F-724 step 4: other text is unchanged", () => {
    for (const text of ["boom", "two\nlines", "ValueError: kept"])
      expect(metroErrorText(text)).toBe(text);
  });
});
