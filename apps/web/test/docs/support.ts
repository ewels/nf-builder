// Helpers for the docs editors' tests (F-726). jsdom has no layout, so typing is a transaction on the view.

import { TextSelection } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { act } from "react";
import { vi } from "vitest";
import { activeEditor } from "../../src/rich-text/active-editor";

// ProseMirror measures the cursor to scroll to it
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();
globalThis.ClipboardEvent ??=
  class extends Event {} as unknown as typeof ClipboardEvent;

export const box = (name: string): HTMLElement => {
  const found = document.querySelector<HTMLElement>(
    `[role="textbox"][aria-label="${name}"]`,
  );
  if (!found) throw new Error(`no editor ${name}`);
  return found;
};

/** Focuses the editor and returns its view. */
export function focus(name: string): EditorView {
  act(() => box(name).focus());
  return activeEditor()?.view as EditorView;
}

export const blur = (name: string): void => act(() => box(name).blur());

/** Types at the end of the last block. */
export function type(view: EditorView, text: string): void {
  act(() => {
    const end = TextSelection.atEnd(view.state.doc).head;
    view.dispatch(view.state.tr.insertText(text, end));
  });
}

/** Waits until `done`, letting React and the fake engine catch up. */
export async function settle(done: () => boolean) {
  await vi.waitFor(async () => {
    await act(async () => undefined);
    if (!done()) throw new Error("not yet");
  });
}
