// A Monaco model following a text that changed behind it, for the code editor and the diff (AR-30).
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
  let start = 0;
  while (
    start < old.length &&
    start < text.length &&
    old[start] === text[start]
  )
    start++;
  let end = 0;
  while (
    end < old.length - start &&
    end < text.length - start &&
    old[old.length - 1 - end] === text[text.length - 1 - end]
  )
    end++;
  const from = model.getPositionAt(start);
  const to = model.getPositionAt(old.length - end);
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
        text: text.slice(start, text.length - end),
      },
    ],
    () => null,
  );
  model.pushStackElement();
}
