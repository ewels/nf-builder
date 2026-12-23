// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import TextDiff from "../src/code/text-diff";
import { PushDiff } from "../src/github/push-diff";

const created = vi.hoisted(() => [] as Record<string, unknown>[]);
const sides = vi.hoisted(() => [] as string[]);
/** One side's editor: its raw options, what listens for a change of them, and what clears its name as Monaco does. */
const editors = vi.hoisted(() => {
  const side = () => {
    let options: { ariaLabel?: string } = {};
    let listener = () => {};
    return {
      updateOptions: (o: { ariaLabel?: string }) => {
        options = { ...options, ...o };
        sides.push(o.ariaLabel ?? "");
        listener();
      },
      getRawOptions: () => options,
      onDidChangeConfiguration: (run: () => void) => {
        listener = run;
        return { dispose() {} };
      },
    };
  };
  return { side, last: [] as ReturnType<typeof side>[] };
});
/** The models made, with the edits applied to each. */
const models = vi.hoisted(
  () => [] as { value: string; edits: number; set: number }[],
);
vi.mock("../src/code/languages", () => ({
  codeEditorLook: () => ({}),
  registerLanguage: async () => {},
}));
vi.mock("../src/code/monaco", () => ({
  monaco: {
    Uri: { from: (parts: unknown) => parts },
    Range: class {},
    editor: {
      createModel: (value: string) => {
        const model = { value, edits: 0, set: 0 };
        models.push(model);
        return {
          dispose() {},
          getValue: () => model.value,
          setValue(next: string) {
            model.value = next;
            model.set++;
          },
          getPositionAt: (offset: number) => ({
            lineNumber: 1,
            column: offset + 1,
          }),
          pushStackElement() {},
          pushEditOperations(_s: unknown, ops: unknown[]) {
            model.edits += ops.length;
          },
        };
      },
      createDiffEditor: (_host: unknown, options: Record<string, unknown>) => {
        created.push(options);
        const original = editors.side();
        const modified = editors.side();
        editors.last = [original, modified];
        return {
          setModel() {},
          dispose() {},
          getOriginalEditor: () => original,
          getModifiedEditor: () => modified,
        };
      },
    },
  },
}));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const rendered = async (view: React.ReactElement) => {
  created.length = 0;
  const host = document.createElement("div");
  const root = createRoot(host);
  await act(async () => root.render(view));
  await vi.waitFor(() => expect(created).toHaveLength(1));
  act(() => root.unmount());
  return created[0] ?? {};
};
const diff = {
  name: "main.nf",
  language: "plaintext" as const,
  original: "a",
  modified: "b",
  label: "Changes to main.nf",
};

describe("F-722 side by side diff", () => {
  it("F-722 step 2 UX-63: sideBySide keeps Monaco side by side however narrow it is; without it Monaco decides", async () => {
    expect(await rendered(<TextDiff {...diff} sideBySide />)).toHaveProperty(
      "useInlineViewWhenSpaceIsLimited",
      false,
    );
    expect(await rendered(<TextDiff {...diff} />)).not.toHaveProperty(
      "useInlineViewWhenSpaceIsLimited",
    );
  });

  it("F-722 QA-10: each side's input has a name of its own", async () => {
    sides.length = 0;
    await rendered(<TextDiff {...diff} />);
    expect(sides).toEqual([
      "Changes to main.nf, before",
      "Changes to main.nf, after",
    ]);
  });

  it("F-722 QA-10: a side's name that Monaco clears, as when the layout turns inline or back, is set again", async () => {
    await rendered(<TextDiff {...diff} />);
    for (const side of editors.last) side.updateOptions({ ariaLabel: "" });
    expect(editors.last.map((e) => e.getRawOptions().ariaLabel)).toEqual([
      "Changes to main.nf, before",
      "Changes to main.nf, after",
    ]);
  });

  it("F-722 step 2 UX-63: new text is an edit of the model, not a new value, so the scroll position stays", async () => {
    models.length = 0;
    const host = document.createElement("div");
    const root = createRoot(host);
    created.length = 0;
    await act(async () => root.render(<TextDiff {...diff} />));
    await vi.waitFor(() => expect(created).toHaveLength(1));
    await act(async () => root.render(<TextDiff {...diff} modified="bc" />));
    expect(models[1]).toMatchObject({ edits: 1, set: 0 });
    expect(created).toHaveLength(1);
    act(() => root.unmount());
  });

  it("F-722 step 2 UX-63: a leading byte order mark is no part of either side's text", async () => {
    models.length = 0;
    const host = document.createElement("div");
    const root = createRoot(host);
    created.length = 0;
    await act(async () =>
      root.render(
        <TextDiff {...diff} original={"\uFEFFa"} modified={"\uFEFFb"} />,
      ),
    );
    await vi.waitFor(() => expect(created).toHaveLength(1));
    expect(models.map((m) => m.value)).toEqual(["a", "b"]);
    // the same text with its mark is not a change to follow
    expect(models[1]?.edits).toBe(0);
    await act(async () =>
      root.render(
        <TextDiff {...diff} original={"\uFEFFa"} modified={"\uFEFFbc"} />,
      ),
    );
    expect(models[1]?.edits).toBe(1);
    act(() => root.unmount());
  });

  it("F-722 step 2 UX-63: the diff of a change is side by side", async () => {
    expect(
      await rendered(<PushDiff path="main.nf" original="a" modified="b" />),
    ).toHaveProperty("useInlineViewWhenSpaceIsLimited", false);
  });
});
