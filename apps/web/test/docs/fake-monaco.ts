// A stand-in for Monaco, which jsdom can't run: enough of a model and an editor for the real code editor component to
// follow a file, be typed into and mark lines (F-726).
export class Range {
  constructor(
    readonly startLineNumber: number,
    readonly startColumn: number,
    readonly endLineNumber: number,
    readonly endColumn: number,
  ) {}
  static fromPositions(a: Position, b: Position): Range {
    return new Range(a.lineNumber, a.column, b.lineNumber, b.column);
  }
}

interface Position {
  readonly lineNumber: number;
  readonly column: number;
}

export class Model {
  private readonly listeners = new Set<() => void>();
  constructor(private value: string) {}
  getValue = () => this.value;
  setValue = (value: string) => {
    this.value = value;
    for (const listener of this.listeners) listener();
  };
  getLinesContent = () => this.value.split("\n");
  getPositionAt = (offset: number): Position => {
    const lines = this.value.slice(0, offset).split("\n");
    return {
      lineNumber: lines.length,
      column: (lines.at(-1) as string).length + 1,
    };
  };
  private offsetAt = (line: number, column: number) =>
    this.getLinesContent()
      .slice(0, line - 1)
      .reduce((sum, l) => sum + l.length + 1, 0) +
    column -
    1;
  pushStackElement = () => {};
  pushEditOperations = (
    _: unknown,
    [edit]: readonly { range: Range; text: string }[],
  ) => {
    if (!edit) return;
    const { range, text } = edit;
    this.setValue(
      this.value.slice(
        0,
        this.offsetAt(range.startLineNumber, range.startColumn),
      ) +
        text +
        this.value.slice(this.offsetAt(range.endLineNumber, range.endColumn)),
    );
  };
  onDidChangeContent = (listener: () => void) => {
    this.listeners.add(listener);
    return { dispose: () => this.listeners.delete(listener) };
  };
  dispose = () => this.listeners.clear();
}

export interface FakeEditor {
  readonly label: string;
  readonly model: Model;
  /** The marked lines, one array per decorations collection. */
  readonly marks: Range[][];
  disposed: boolean;
  wordWrap: string | undefined;
}

export const editors: FakeEditor[] = [];

const listener = () => ({ dispose: () => {} });

export const monaco = {
  Range,
  MarkerSeverity: { Error: 8 },
  Uri: { from: (parts: unknown) => parts },
  editor: {
    createModel: (text: string) => new Model(text),
    setModelMarkers: () => {},
    create: (
      _: unknown,
      options: {
        model: Model;
        ariaLabel: string;
        wordWrap?: string;
      },
    ) => {
      const made: FakeEditor = {
        label: options.ariaLabel,
        model: options.model,
        marks: [],
        disposed: false,
        wordWrap: options.wordWrap,
      };
      editors.push(made);
      return {
        getSelection: () => null,
        getPosition: () => null,
        hasTextFocus: () => false,
        setSelection: () => {},
        revealRangeInCenterIfOutsideViewport: () => {},
        onDidChangeCursorPosition: listener,
        onDidChangeCursorSelection: listener,
        onDidBlurEditorWidget: listener,
        createDecorationsCollection: () => {
          const at = made.marks.push([]) - 1;
          return {
            set: (list: readonly { range: Range }[]) => {
              made.marks[at] = list.map((d) => d.range);
            },
            clear: () => {
              made.marks[at] = [];
            },
          };
        },
        dispose: () => {
          made.disposed = true;
        },
      };
    },
  },
};
