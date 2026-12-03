// The diff of Migrate to typed (F-322, UX-45, AR-32): the legacy and the typed text of one process in Monaco's diff
// editor, read-only. A lazy chunk, so Configure-only use loads no Monaco (QA-01). The models are its own, never a file's.
import type { JSX } from "react";
import { useEffect, useRef, useState } from "react";
import { NEXTFLOW_THEME, registerLanguage } from "../code/languages";
import { monaco } from "../code/monaco";

interface Mounted {
  readonly original: monaco.editor.ITextModel;
  readonly modified: monaco.editor.ITextModel;
}

export default function MigrateDiff(props: {
  readonly name: string;
  readonly legacy: string;
  readonly typed: string;
}): JSX.Element {
  const host = useRef<HTMLDivElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [mounted, setMounted] = useState<Mounted | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const { name } = props;

  useEffect(() => {
    let cancelled = false;
    const cleanup: (() => void)[] = [];
    (async () => {
      await registerLanguage("nextflow");
      if (cancelled || host.current === null) return;
      const uri = (kind: string) =>
        monaco.Uri.from({
          scheme: "nf-builder-migrate",
          path: `/${kind}`,
          fragment: name,
        });
      const original = monaco.editor.createModel(
        latest.current.legacy,
        "nextflow",
        uri("legacy"),
      );
      const modified = monaco.editor.createModel(
        latest.current.typed,
        "nextflow",
        uri("typed"),
      );
      cleanup.push(
        () => original.dispose(),
        () => modified.dispose(),
      );
      host.current.dataset.language = "nextflow";
      const editor = monaco.editor.createDiffEditor(host.current, {
        theme: NEXTFLOW_THEME,
        automaticLayout: true,
        readOnly: true,
        originalEditable: false,
        renderSideBySide: true,
        enableSplitViewResizing: false,
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        ariaLabel: `Legacy and typed code of ${name}`,
      });
      editor.setModel({ original, modified });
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
  }, [name]);

  // the typed side follows the types the user enters
  useEffect(() => {
    if (mounted !== null && mounted.modified.getValue() !== props.typed)
      mounted.modified.setValue(props.typed);
  }, [mounted, props.typed]);

  return (
    <>
      {problem === null ? null : (
        <p className="muted">{`The code editor couldn't load. ${problem}`}</p>
      )}
      <div className="code-editor-host" ref={host} />
    </>
  );
}
