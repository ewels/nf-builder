import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { sha256Hex } from "../../src/edit/sha256";

describe("sha256Hex", () => {
  it("F-504 IO-32: equals node's SHA-256 for empty, block-edge and multi-part inputs", () => {
    const bytes = (n: number) =>
      Uint8Array.from({ length: n }, (_, i) => (i * 31 + 7) & 0xff);
    for (const n of [0, 1, 55, 56, 63, 64, 65, 119, 120, 1000, 5000]) {
      const whole = bytes(n);
      const expected = createHash("sha256").update(whole).digest("hex");
      expect(sha256Hex([whole]), `${n} bytes`).toBe(expected);
      const half = Math.floor(n / 2);
      expect(sha256Hex([whole.slice(0, half), whole.slice(half)])).toBe(
        expected,
      );
    }
  });
});
