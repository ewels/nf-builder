// The small Monaco editor behind `ClosureField` (F-305, UX-41, LA-24, AR-32): one closure's text in a model of its own,
// never a file's (ADR 0048). A lazy chunk, so Configure-only use loads no Monaco (QA-01).
import type { JSX } from "react";
import { useEffect, useRef } from "react";
import { NEXTFLOW_THEME, registerLanguage } from "../code/languages";
import { monaco } from "../code/monaco";

export interface ClosureEditorProps {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly label: string;
  /** The `data-field` of the editor's host, so a refusal can mark it. */
  readonly field: string;
  readonly invalid?: string;
}

export default function ClosureEditor(props: ClosureEditorProps): JSX.Element {
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  latest.current = props;
  const model = useRef<monaco.editor.ITextModel | null>(null);

  useEffect(() => {
    let cancelled = false;
    const cleanup: (() => void)[] = [];
    void (async () => {
      await registerLanguage("nextflow");
      if (cancelled || host.current === null) return;
      const text = monaco.editor.createModel(latest.current.value, "nextflow");
      model.current = text;
      cleanup.push(() => {
        model.current = null;
        text.dispose();
      });
      host.current.dataset.language = "nextflow";
      const editor = monaco.editor.create(host.current, {
        model: text,
        theme: NEXTFLOW_THEME,
        automaticLayout: true,
        fixedOverflowWidgets: true,
        minimap: { enabled: false },
        lineNumbers: "off",
        folding: false,
        scrollBeyondLastLine: false,
        renderLineHighlightOnlyWhenFocus: true,
        ariaLabel: latest.current.label,
      });
      cleanup.push(() => editor.dispose());
      // Escape hides an open hover and must not also close the dialog (QA-11)
      const el = host.current;
      const onEscape = (event: KeyboardEvent) => {
        if (
          event.key === "Escape" &&
          [...el.querySelectorAll<HTMLElement>(".monaco-hover")].some(
            (h) => h.getClientRects().length > 0,
          )
        )
          event.preventDefault();
      };
      el.addEventListener("keydown", onEscape, true);
      cleanup.push(() => el.removeEventListener("keydown", onEscape, true));
      const onContent = text.onDidChangeContent(() =>
        latest.current.onChange(text.getValue()),
      );
      cleanup.push(() => onContent.dispose());
    })();
    return () => {
      cancelled = true;
      for (const undo of cleanup.reverse()) undo();
    };
  }, []);

  // the draft changed from outside (a revert): the model follows
  useEffect(() => {
    if (model.current !== null && model.current.getValue() !== props.value)
      model.current.setValue(props.value);
  }, [props.value]);

  return (
    <span className="closure-field">
      <div
        className="closure-editor-host"
        data-field={props.field}
        data-invalid={props.invalid === undefined ? undefined : true}
        ref={host}
      />
      {props.invalid === undefined ? null : (
        <span className="popup-problem">{props.invalid}</span>
      )}
    </span>
  );
}
