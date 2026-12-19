import { describe, expect, it } from "vitest";
import {
  isEditableTarget,
  modesFor,
  openingMode,
  shownMode,
  VIEW_MODES,
  type ViewModeKey,
  viewModeForKey,
} from "../src/views/view-mode";

const press = (over: Partial<ViewModeKey>): ViewModeKey => ({
  key: "g",
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  repeat: false,
  isComposing: false,
  defaultPrevented: false,
  target: null,
  ...over,
});

/** A target whose `closest` matches when the selector names `match`. */
const target = (match: string): EventTarget =>
  ({
    closest: (selector: string) => (selector.includes(match) ? {} : null),
  }) as unknown as EventTarget;

describe("F-208 view modes", () => {
  it("F-208 step 1 UX-70: viewModeForKey maps g, s and c, in either case, to Graph, Split and Code", () => {
    expect(VIEW_MODES.map((m) => m.mode)).toEqual(["graph", "split", "code"]);
    for (const [key, mode] of [
      ["g", "graph"],
      ["G", "graph"],
      ["s", "split"],
      ["S", "split"],
      ["c", "code"],
      ["C", "code"],
    ] as const)
      expect(viewModeForKey(press({ key }))).toBe(mode);
    expect(viewModeForKey(press({ key: "x" }))).toBeNull();
    expect(viewModeForKey(press({ key: "Enter" }))).toBeNull();
  });

  it("F-208 UX-70: modifier keys, repeats, composition, prevented events and editable targets (input, textarea, contenteditable, .code-editor-host) give no mode", () => {
    for (const over of [
      { ctrlKey: true },
      { metaKey: true },
      { altKey: true },
      { repeat: true },
      { isComposing: true },
      { defaultPrevented: true },
      { target: target("input") },
      { target: target("textarea") },
      { target: target("[contenteditable]") },
      { target: target(".code-editor-host") },
    ])
      expect(viewModeForKey(press(over))).toBeNull();
    // a target that is not an element (the document) is not text entry
    expect(isEditableTarget(null)).toBe(false);
    expect(isEditableTarget({} as EventTarget)).toBe(false);
    expect(viewModeForKey(press({ target: target("nothing") }))).toBe("graph");
  });

  it("F-208 UX-70: a target inside a dialog gives no mode", () => {
    expect(viewModeForKey(press({ target: target("dialog") }))).toBeNull();
  });
});

describe("F-703 shown mode", () => {
  it("F-703 UX-04 UX-27: read-only, a tab in Split or Code mode shows only its graph and keeps its mode", () => {
    for (const mode of ["graph", "split", "code"] as const) {
      expect(shownMode(mode, true)).toBe("graph");
      expect(shownMode(mode, false)).toBe(mode);
    }
  });

  it("F-605 UX-27 UX-70: workflow tabs offer Graph, Split and Code, Markdown tabs Preview, Split and Code, other file tabs none; G, S and C pick the first, second and third mode", () => {
    const names = (kind: "workflow" | "file", path: string) =>
      modesFor(kind, path).map((m) => m.mode);
    expect(names("workflow", "main.nf")).toEqual(["graph", "split", "code"]);
    expect(names("file", "README.md")).toEqual(["preview", "split", "code"]);
    expect(names("file", "docs/a.markdown")).toEqual([
      "preview",
      "split",
      "code",
    ]);
    expect(names("file", "README.MD")).toEqual([]);
    expect(names("file", "conf/params.yml")).toEqual([]);
    const md = modesFor("file", "README.md");
    expect(viewModeForKey(press({ key: "g" }), md)).toBe("preview");
    expect(viewModeForKey(press({ key: "S" }), md)).toBe("split");
    expect(viewModeForKey(press({ key: "c" }), md)).toBe("code");
    expect(viewModeForKey(press({ key: "g" }), [])).toBeNull();
  });
});

describe("F-601 view mode labels", () => {
  const label = (
    kind: "workflow" | "file" | "config" | "schema",
    mode: string,
  ) => modesFor(kind, "x").find((m) => m.mode === mode)?.label;
  it("F-601 UX-27: a config tab calls Graph mode Form; other tabs keep their labels", () => {
    expect(label("config", "graph")).toBe("Form");
    expect(label("config", "split")).toBe("Split");
    expect(label("config", "code")).toBe("Code");
    expect(label("workflow", "graph")).toBe("Graph");
  });

  it("F-602 UX-27: a schema tab gets Form, Split and Code", () => {
    expect(modesFor("schema", "nextflow_schema.json")).toEqual(
      modesFor("config", "nextflow.config"),
    );
    expect(label("schema", "graph")).toBe("Form");
  });
});

describe("F-604 meta.yml modes", () => {
  it("F-604 UX-27: meta.yml tabs offer Form, Split, Code", () => {
    const modes = modesFor("moduleSpec", "modules/local/a/meta.yml");
    expect(modes.map((m) => [m.mode, m.label, m.key])).toEqual([
      ["graph", "Form", "g"],
      ["split", "Split", "s"],
      ["code", "Code", "c"],
    ]);
  });
});

describe("F-716 metro modes", () => {
  it("F-716 step 4 UX-27 FI-55: assets/metro_map.mmd offers Preview, Split and Code; another .mmd offers none", () => {
    expect(
      modesFor("file", "assets/metro_map.mmd").map((m) => m.label),
    ).toEqual(["Preview", "Split", "Code"]);
    expect(modesFor("file", "docs/flow.mmd")).toEqual([]);
  });

  it('F-411 UX-27: modesFor("changes") is empty, so the panel bar has no toggle', () => {
    expect(modesFor("changes", "")).toEqual([]);
  });
});

describe("UX-27 ADR-0127 openingMode", () => {
  it("UX-27 ADR-0127: a tab that offers the preferred mode opens in it, otherwise in its default", () => {
    expect(openingMode("workflow", "main.nf", "graph", "split")).toBe("split");
    expect(openingMode("config", "a.config", "graph", "code")).toBe("code");
    expect(openingMode("file", "README.md", "preview", "split")).toBe("split");
    expect(openingMode("workflow", "main.nf", "graph", null)).toBe("graph");
    expect(openingMode("file", "README.md", "preview", null)).toBe("preview");
    // a code-only file and the Changes tab offer no modes
    expect(openingMode("file", "data.txt", "code", "split")).toBe("code");
    expect(openingMode("changes", "", "graph", "code")).toBe("graph");
  });
});
