// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  vi.resetModules();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.doUnmock("../src/code/languages");
  vi.doUnmock("../src/code/monaco");
});

async function render(languages: () => Promise<void>, create: () => unknown) {
  vi.doMock("../src/code/languages", () => ({
    codeEditorLook: () => ({ theme: "t" }),
    registerLanguage: languages,
  }));
  vi.doMock("../src/code/monaco", () => ({
    monaco: {
      editor: {
        createModel: () => ({ dispose: () => undefined }),
        create,
      },
    },
  }));
  const { default: ClosureEditor } = await import(
    "../src/popup/closure-editor"
  );
  const onReady = vi.fn();
  const onFail = vi.fn();
  await act(async () =>
    root.render(
      <ClosureEditor
        value="x"
        label="Closure"
        field="steps.0.closure"
        messageId="m"
        visible={false}
        onChange={() => undefined}
        onReady={onReady}
        onFail={onFail}
      />,
    ),
  );
  await new Promise((r) => setTimeout(r, 20));
  return { onReady, onFail };
}

describe("F-305 closure editor", () => {
  it("F-305 step 2: a language that fails to register, or an editor that fails to be created, reports failure instead of ready", async () => {
    const a = await render(
      () => Promise.reject(new Error("no grammar")),
      () => ({}),
    );
    expect(a.onFail).toHaveBeenCalledTimes(1);
    expect(a.onReady).not.toHaveBeenCalled();
    root.unmount();
    root = createRoot(host);
    vi.resetModules();
    const b = await render(
      () => Promise.resolve(),
      () => {
        throw new Error("no editor");
      },
    );
    expect(b.onFail).toHaveBeenCalledTimes(1);
    expect(b.onReady).not.toHaveBeenCalled();
  });
});
