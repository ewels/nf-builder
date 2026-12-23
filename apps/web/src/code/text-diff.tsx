// A read-only side-by-side diff in Monaco's diff editor (F-322, F-604, UX-45, AR-32): the legacy and typed text of one
// process in Migrate to typed, a meta.yml before and after Update from process. A lazy chunk, so a form-only session
// loads no Monaco (QA-01). The models are its own, never a file's.
import type { JSX } from "react";
import { useEffect, useRef, useState } from "react";
import type { EditorLanguage } from "../files/file-kinds";
import { followModel } from "./follow-model";
import { codeEditorLook, registerLanguage } from "./languages";
import { monaco } from "./monaco";

/** The text without a byte order mark, which the model made from it holds apart: an edit would add it as a character. */
const bare = (text: string): string => text.replace(/^\uFEFF/, "");

interface Mounted {
  readonly original: monaco.editor.ITextModel;
  readonly modified: monaco.editor.ITextModel;
}

export default function TextDiff(props: {
  /** Names the models and the editor's label. */
  readonly name: string;
  readonly language: EditorLanguage;
  readonly original: string;
  readonly modified: string;
  /** The editor's accessible name. */
  readonly label: string;
  /** Stays side by side however narrow it is; otherwise Monaco turns inline at 900 px (F-722). */
  readonly sideBySide?: boolean;
}): JSX.Element {
  const host = useRef<HTMLDivElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [mounted, setMounted] = useState<Mounted | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const { name, language, label } = props;

  useEffect(() => {
    let cancelled = false;
    const cleanup: (() => void)[] = [];
    (async () => {
      await registerLanguage(language);
      if (cancelled || host.current === null) return;
      const uri = (kind: string) =>
        monaco.Uri.from({
          scheme: "nf-builder-diff",
          path: `/${kind}`,
          fragment: name,
        });
      const original = monaco.editor.createModel(
        bare(latest.current.original),
        language,
        uri("original"),
      );
      const modified = monaco.editor.createModel(
        bare(latest.current.modified),
        language,
        uri("modified"),
      );
      cleanup.push(
        () => original.dispose(),
        () => modified.dispose(),
      );
      host.current.dataset.language = language;
      const editor = monaco.editor.createDiffEditor(host.current, {
        ...codeEditorLook(),
        automaticLayout: true,
        readOnly: true,
        originalEditable: false,
        renderSideBySide: true,
        ...(latest.current.sideBySide === true
          ? { useInlineViewWhenSpaceIsLimited: false }
          : {}),
        enableSplitViewResizing: false,
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        ariaLabel: label,
      });
      editor.setModel({ original, modified });
      // the diff editor clears each side's own label whenever it lays its options out again, as when it turns inline
      // or back (QA-10)
      for (const [side, name] of [
        [editor.getOriginalEditor(), `${label}, before`],
        [editor.getModifiedEditor(), `${label}, after`],
      ] as const) {
        const keep = () => {
          if (side.getRawOptions().ariaLabel !== name)
            side.updateOptions({ ariaLabel: name });
        };
        const listener = side.onDidChangeConfiguration(keep);
        cleanup.push(() => listener.dispose());
        keep();
      }
      cleanup.push(() => editor.dispose());
      setMounted({ original, modified });
      cleanup.push(() => setMounted(null));
    })().catch((error: unknown) =>
      setProblem(error instanceof Error ? error.message : String(error)),
    );
    return () => {
      cancelled = true;
      for (const undo of cleanup.reverse()) undo();
    };
  }, [name, language, label]);

  // the modified side follows its prop (the types the user enters in Migrate to typed, an undo on the GitHub page) by
  // an edit, so the scroll position stays
  useEffect(() => {
    if (mounted === null) return;
    const text = bare(props.modified);
    if (mounted.modified.getValue() !== text)
      followModel(mounted.modified, text);
  }, [mounted, props.modified]);

  return (
    <>
      {problem === null ? null : (
        <p className="muted">{`The code editor couldn't load. ${problem}`}</p>
      )}
      <div className="code-editor-host" ref={host} />
    </>
  );
}
