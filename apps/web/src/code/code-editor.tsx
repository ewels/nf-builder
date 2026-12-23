import { nodeSourceRanges } from "@nf-builder/engine";
import type { JSX } from "react";
import { useEffect, useRef, useState } from "react";
import { canvasStore } from "../canvas/canvas-store";
import { getEngine } from "../engine/engine-client";
import { editorLanguageOf } from "../files/file-kinds";
import { markDraft } from "./draft-registry";
import { followModel } from "./follow-model";
import { codeEditorLook, registerLanguage } from "./languages";
import { problemsToMarkers } from "./markers";
import { mergeText } from "./merge-text";
import { modelFor } from "./models";
import { monaco } from "./monaco";
import { createTextSync, type PaneSyncState, withoutText } from "./text-sync";

const MARKER_OWNER = "nf-builder-refusal";

// the newest reveal request shown: an editor mounted later (another tab, a mode switch) doesn't repeat it
let handledReveal = 0;

export default function CodeEditor({
  path,
  readOnly = false,
  onSync,
  onCursor,
  mark = null,
  shared = false,
  wrap = false,
}: {
  readonly path: string;
  /** No edits and no sending: the buffer only follows the project (F-210, IO-02). */
  readonly readOnly?: boolean;
  readonly onSync: (state: PaneSyncState) => void;
  /** The cursor's line and column, for the status line (F-717). */
  readonly onCursor?: (at: { line: number; column: number }) => void;
  /** The offsets to highlight and keep in view, without taking the focus (UX-85). */
  readonly mark?: { readonly start: number; readonly end: number } | null;
  /** Another editor on the page writes this file, so a change from it is merged into unsent text (UX-85). */
  readonly shared?: boolean;
  /** Wrap long lines in any language, where the pane is narrow (UX-85). */
  readonly wrap?: boolean;
}): JSX.Element {
  const host = useRef<HTMLDivElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const report = useRef(onSync);
  report.current = onSync;
  const cursor = useRef(onCursor);
  cursor.current = onCursor;
  const marked = useRef(mark);
  marked.current = mark;
  const showMark = useRef<() => void>(undefined);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the editor reads the range through `marked`
  useEffect(() => showMark.current?.(), [mark?.start, mark?.end]);
  useEffect(() => {
    let cancelled = false;
    const language = editorLanguageOf(path);
    // the project this editor belongs to: its text is never sent to another (ADR 0004, IO-01)
    const session = canvasStore.getState().session;
    const cleanup: (() => void)[] = [];
    (async () => {
      const [text] = await Promise.all([
        getEngine().readFile(path),
        registerLanguage(language),
      ]);
      if (cancelled || host.current === null) return;
      if (canvasStore.getState().session !== session) return;
      if (text === null) {
        setProblem(`${path} is not in the project.`);
        return;
      }
      const file = modelFor(path, text);
      const { model } = file;
      // the text on its way, which comes back as a change of the project
      let sending: string | null = null;
      const sync = createTextSync(file.synced.text, {
        send: async (sent) => {
          sending = sent;
          const outcome = await canvasStore
            .getState()
            .apply({ kind: "replaceFileText", path, text: sent }, session);
          if (outcome.ok) file.synced.text = sent;
          return outcome;
        },
        onState: (state) => {
          markDraft(path, state.status !== "idle");
          if (state.status === "refused") {
            // markers describe the sent text, so only a buffer that still equals it gets them
            if (model.getValue() === state.text)
              monaco.editor.setModelMarkers(
                model,
                MARKER_OWNER,
                problemsToMarkers(state.problems, model.getLinesContent()).map(
                  (m) => ({ ...m, severity: monaco.MarkerSeverity.Error }),
                ),
              );
          } else if (state.status === "idle")
            monaco.editor.setModelMarkers(model, MARKER_OWNER, []);
          report.current(withoutText(state));
        },
      });
      const reduced = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      host.current.dataset.language = language;
      const editor = monaco.editor.create(host.current, {
        model,
        wordWrap:
          wrap || language === "markdown" || language === "plaintext"
            ? "on"
            : "off",
        ...codeEditorLook(),
        automaticLayout: true,
        fixedOverflowWidgets: true,
        minimap: { enabled: false },
        renderLineHighlightOnlyWhenFocus: true,
        ariaLabel: `Code of ${path}`,
        cursorBlinking: reduced ? "solid" : "blink",
        smoothScrolling: !reduced,
        readOnly,
        readOnlyMessage: {
          value: "nf-builder keeps this file up to date itself.",
        },
      });
      // the selection as line:column pairs, for the end-to-end tests
      const publishSelection = () => {
        const r = editor.getSelection();
        if (r !== null && host.current !== null)
          host.current.dataset.selection = `${r.startLineNumber}:${r.startColumn}-${r.endLineNumber}:${r.endColumn}`;
      };
      publishSelection();
      const publishCursor = () => {
        const at = editor.getPosition();
        if (at !== null)
          cursor.current?.({ line: at.lineNumber, column: at.column });
      };
      publishCursor();
      const onCursorMove = editor.onDidChangeCursorPosition(publishCursor);
      // F-309: select and scroll to a range; the focus stays where it is (the problems panel)
      const showReveal = () => {
        const request = canvasStore.getState().reveal;
        if (
          request === null ||
          request.path !== path ||
          request.seq <= handledReveal
        )
          return;
        handledReveal = request.seq;
        const range = monaco.Range.fromPositions(
          model.getPositionAt(request.start),
          model.getPositionAt(request.end),
        );
        editor.setSelection(range);
        editor.revealRangeInCenterIfOutsideViewport(range);
      };
      // F-717 (UX-27): the selected nodes' lines, marked whole; the first is brought into view when it is off screen, and
      // the focus never moves
      const marks = editor.createDecorationsCollection();
      const markNodes = (reveal: boolean) => {
        const { content, selection } = canvasStore.getState();
        const ranges =
          content.status === "ready"
            ? nodeSourceRanges(content.projection, path, selection)
            : [];
        const lines = ranges.map((r) =>
          monaco.Range.fromPositions(
            model.getPositionAt(r.start),
            model.getPositionAt(r.end),
          ),
        );
        // the marked lines as `first-last` pairs, for the end-to-end tests
        if (host.current !== null)
          host.current.dataset.nodeLines = lines
            .map((r) => `${r.startLineNumber}-${r.endLineNumber}`)
            .join(";");
        marks.set(
          lines.map((range) => ({
            range,
            options: {
              isWholeLine: true,
              className: "code-node-lines",
              linesDecorationsClassName: "code-node-gutter",
            },
          })),
        );
        const first = lines[0];
        if (reveal && first !== undefined)
          editor.revealRangeInCenterIfOutsideViewport(first);
      };
      markNodes(false);
      const spot = editor.createDecorationsCollection();
      const markSpot = () => {
        const at = marked.current;
        const lines = at
          ? [
              monaco.Range.fromPositions(
                model.getPositionAt(at.start),
                model.getPositionAt(at.end),
              ),
            ]
          : [];
        if (host.current !== null)
          host.current.dataset.markLines = lines
            .map((r) => `${r.startLineNumber}-${r.endLineNumber}`)
            .join(";");
        spot.set(
          lines.map((range) => ({
            range,
            options: {
              isWholeLine: true,
              className: "code-node-lines",
              linesDecorationsClassName: "code-node-gutter",
            },
          })),
        );
        // typing here must not be scrolled away from
        if (lines[0] !== undefined && !editor.hasTextFocus())
          editor.revealRangeInCenterIfOutsideViewport(lines[0]);
      };
      showMark.current = markSpot;
      markSpot();
      // the range is of the new text, which the model may only now have taken; while typing here the highlight moves
      // with the text by itself, and the offsets are those from before
      const onSpotContent = model.onDidChangeContent(() => {
        if (!editor.hasTextFocus()) markSpot();
      });
      cleanup.push(
        () => onSpotContent.dispose(),
        () => spot.clear(),
      );
      const onSelection = editor.onDidChangeCursorSelection(publishSelection);
      showReveal();
      cleanup.push(
        () => onSelection.dispose(),
        () => onCursorMove.dispose(),
        canvasStore.subscribe((state, before) => {
          if (state.reveal !== before.reveal) showReveal();
          if (
            state.selection !== before.selection ||
            state.content !== before.content
          )
            markNodes(state.selection !== before.selection);
        }),
        () => marks.clear(),
      );
      cleanup.push(() => editor.dispose());
      if (!readOnly) {
        const onContent = model.onDidChangeContent(() =>
          sync.edit(model.getValue()),
        );
        const onBlur = editor.onDidBlurEditorWidget(() => void sync.flush());
        cleanup.push(
          () => onContent.dispose(),
          () => onBlur.dispose(),
          // a flush within the same project still sends; after a project change the sync is already disposed
          () => void sync.flush(),
          // an undo or redo first sends what is pending, so a pending edit is the step that gets undone (F-209)
          canvasStore.getState().registerFlush(() => sync.flush()),
          canvasStore.subscribe((state) => {
            if (state.session !== session) sync.dispose();
          }),
        );
      }
      // a draft left in the model (refused earlier) is sent again, so its markers and status come back
      if (!readOnly && model.getValue() !== file.synced.text) {
        sync.edit(model.getValue());
        void sync.flush();
      }
      // the project changed behind the editor: a clean buffer follows it, a dirty one keeps its text
      let reading = 0;
      const follow = async () => {
        const mine = ++reading;
        const current = await getEngine().readFile(path);
        if (cancelled || mine !== reading || current === null) return;
        const value = model.getValue();
        if (value === current) return;
        if (value !== file.synced.text) {
          if (!shared || current === sending) return;
          const merged = mergeText(file.synced.text, value, current);
          if (merged === null) return;
          file.synced.text = current;
          // the model's change sends the merged text
          followModel(model, merged);
          return;
        }
        sync.reset(current);
        file.synced.text = current;
        followModel(model, current);
      };
      cleanup.push(
        canvasStore.subscribe((state, before) => {
          if (
            state.lastChange !== before.lastChange &&
            state.lastChange?.paths.includes(path)
          )
            void follow();
        }),
      );
    })().catch((error: unknown) =>
      setProblem(error instanceof Error ? error.message : String(error)),
    );
    return () => {
      cancelled = true;
      for (const undo of cleanup.reverse()) undo();
    };
  }, [path, readOnly, shared, wrap]);
  return (
    <>
      {problem === null ? null : <p className="muted">{problem}</p>}
      <div className="code-editor-host" ref={host} />
    </>
  );
}
