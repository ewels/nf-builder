// F-726: a field far from view is rendered text, and becomes its editor when it comes near or is used, so a pipeline
// with many declarations doesn't mount hundreds of editors.
import type { DocsField } from "@nf-builder/engine";
import { type JSX, useEffect, useRef, useState } from "react";
import { renderMarkdown } from "../markdown/render-markdown";
import { docsStore, targetKey } from "./docs-store";
import { FieldEditor, fileOf } from "./field-editor";

export function LazyField(props: {
  readonly field: DocsField;
  readonly label: string;
  readonly placeholder: string;
}): JSX.Element {
  const { field, label, placeholder } = props;
  const [active, setActive] = useState(
    () =>
      typeof IntersectionObserver === "undefined" ||
      // a refused text is shown in the editor with its reason
      docsStore
        .getState()
        .drafts.has(`${fileOf(field)}/#${targetKey(field.target)}`),
  );
  const wrap = useRef<HTMLDivElement>(null);
  const rendered = useRef<HTMLDivElement>(null);
  const used = useRef(false);

  useEffect(() => {
    const element = wrap.current;
    if (active || !element) return;
    const watch = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setActive(true);
      },
      { rootMargin: "600px" },
    );
    watch.observe(element);
    return () => watch.disconnect();
  }, [active]);

  useEffect(() => {
    if (active || !rendered.current) return;
    rendered.current.replaceChildren(
      renderMarkdown(field.text, { path: fileOf(field) }),
    );
  }, [active, field]);

  useEffect(() => {
    if (!active || !used.current) return;
    used.current = false;
    wrap.current?.querySelector<HTMLElement>('[role="textbox"]')?.focus();
  }, [active]);

  const use = () => {
    used.current = true;
    setActive(true);
  };

  return (
    <div ref={wrap}>
      {active ? (
        <FieldEditor {...props} />
      ) : (
        // biome-ignore lint/a11y/useSemanticElements: it stands in for the editor, which is a text box too
        <div
          role="textbox"
          aria-label={label}
          aria-readonly="true"
          tabIndex={0}
          className="docs-static markdown-preview"
          data-placeholder={field.text === "" ? placeholder : undefined}
          onFocus={use}
          onClick={use}
          onKeyDown={use}
        >
          <div ref={rendered} />
        </div>
      )}
    </div>
  );
}
