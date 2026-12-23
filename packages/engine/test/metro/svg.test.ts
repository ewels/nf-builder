import type { TextPatch } from "@nf-builder/lang-core";
import { describe, expect, it } from "vitest";
import { overDrawnSvg, withSourceMarker } from "../../src/metro/svg";

const SVG = "docs/images/metro_map.svg";
const create: TextPatch = {
  kind: "create",
  path: SVG,
  text: "<svg>mine</svg>",
};
const other: TextPatch = { kind: "create", path: "a.txt", text: "a" };

describe("F-724 overDrawnSvg", () => {
  it("F-724 ADR-0051: overDrawnSvg changes only a create over a drawing", () => {
    const drawn = withSourceMarker("<svg/>", "graph LR\n");
    const lists = [[other, create], [create]];
    expect(overDrawnSvg(lists, drawn)).toEqual([
      [
        other,
        {
          kind: "edit",
          path: SVG,
          edits: [{ start: 0, end: drawn.length, text: "<svg>mine</svg>" }],
        },
      ],
      [create],
    ]);
    // nothing there, or a picture that isn't a drawing: the lists as they are
    expect(overDrawnSvg(lists, undefined)).toBe(lists);
    expect(overDrawnSvg(lists, "<svg>theirs</svg>")).toBe(lists);
    // the first patch for the path isn't a create
    const gone: TextPatch = { kind: "delete", path: SVG };
    const first = [[gone], [create]];
    expect(overDrawnSvg(first, drawn)).toEqual(first);
  });
});
