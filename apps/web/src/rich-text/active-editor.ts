// F-726: the editor the one toolbar acts on, which is the last one that had the focus.
import type { EditorView } from "prosemirror-view";
import { useSyncExternalStore } from "react";

export type RichTextFormat = "blocks" | "line" | "plain";

export interface ActiveEditor {
  readonly view: EditorView;
  readonly format: RichTextFormat;
  readonly openLink: () => void;
}

let current: ActiveEditor | null = null;
let toolbar: HTMLElement | null = null;
let version = 0;
const listeners = new Set<() => void>();

/** Tells the toolbar that the editor, its selection or its text changed. */
export function editorChanged(): void {
  version++;
  for (const listener of listeners) listener();
}

export const activeEditor = (): ActiveEditor | null => current;

export function setActiveEditor(editor: ActiveEditor): void {
  current = editor;
  editorChanged();
}

export function releaseActiveEditor(view: EditorView): void {
  if (current?.view !== view) return;
  current = null;
  editorChanged();
}

/** The toolbar, for Alt+F10. */
export function setToolbar(element: HTMLElement | null): void {
  toolbar = element;
}

export function focusToolbar(): void {
  toolbar?.querySelector<HTMLElement>('button[tabindex="0"]')?.focus();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useActiveEditor(): ActiveEditor | null {
  useSyncExternalStore(subscribe, () => version);
  return current;
}
