// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import TextDiff from "../src/code/text-diff";
import { PushDiff } from "../src/github/push-diff";

const created = vi.hoisted(() => [] as Record<string, unknown>[]);
vi.mock("../src/code/languages", () => ({
  codeEditorLook: () => ({}),
  registerLanguage: async () => {},
}));
vi.mock("../src/code/monaco", () => ({
  monaco: {
    Uri: { from: (parts: unknown) => parts },
    editor: {
      createModel: () => ({
        dispose() {},
        getValue: () => "",
        setValue() {},
      }),
      createDiffEditor: (_host: unknown, options: Record<string, unknown>) => {
        created.push(options);
        return { setModel() {}, dispose() {} };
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

  it("F-722 step 2 UX-63: the diff of a change is side by side", async () => {
    expect(
      await rendered(
        <PushDiff path="main.nf" change="modified" original="a" modified="b" />,
      ),
    ).toHaveProperty("useInlineViewWhenSpaceIsLimited", false);
  });
});
