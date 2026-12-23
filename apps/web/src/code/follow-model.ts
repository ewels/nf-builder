// A Monaco model following a text that changed behind it, for the code editor and the diff (AR-30).
import { changedSpan } from "./merge-text";
import { monaco } from "./monaco";

/**
 * Replaces the model's text with `text` by the smallest edit, keeping the cursor and the editor's own undo stack; the
 * change is one undo step of its own.
 */
export function followModel(
  model: monaco.editor.ITextModel,
  text: string,
): void {
  const old = model.getValue();
  const { start, end, text: put } = changedSpan(old, text);
  const from = model.getPositionAt(start);
  const to = model.getPositionAt(end);
  model.pushStackElement();
  model.pushEditOperations(
    [],
    [
      {
        range: new monaco.Range(
          from.lineNumber,
          from.column,
          to.lineNumber,
          to.column,
        ),
        text: put,
      },
    ],
    () => null,
  );
  model.pushStackElement();
}
