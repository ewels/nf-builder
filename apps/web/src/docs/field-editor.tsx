// F-726, FI-45: one description, edited where it is shown and saved to where nf-docs reads it.
import { type DocsField, normaliseDocText } from "@nf-builder/engine";
import { type JSX, useEffect, useId, useState } from "react";
import { useReadOnly } from "../read-only/read-only-store";
import type { RichTextFormat } from "../rich-text/active-editor";
import { RichText } from "../rich-text/editor";
import { PAGE_PATHS } from "../shell/page-files";
import { docsStore, targetKey, useDocs } from "./docs-store";
import { useDocsSync } from "./use-docs-sync";
import "./docs.css";

/** The editor's format and whether Shift+Enter breaks a line, fixed when it mounts so typing can't switch them. */
function formatOf({ target, text }: DocsField): {
  readonly format: RichTextFormat;
  readonly hardBreaks: boolean;
} {
  const short: RichTextFormat = text.includes("\n") ? "blocks" : "line";
  if (target.kind === "declaration")
    return {
      format: target.field.kind === "description" ? "blocks" : "line",
      hardBreaks: false,
    };
  if (target.field === "title") return { format: "plain", hardBreaks: false };
  if (target.field === "helpText")
    return { format: "blocks", hardBreaks: true };
  return { format: short, hardBreaks: true };
}

export const fileOf = ({ target }: DocsField): string =>
  target.kind === "declaration" ? target.path : PAGE_PATHS.params;

export function FieldEditor({
  field,
  label,
  placeholder,
}: {
  readonly field: DocsField;
  readonly label: string;
  readonly placeholder: string;
}): JSX.Element {
  const { target } = field;
  const key = targetKey(target);
  const draftKey = `${fileOf(field)}/#${key}`;
  /** As it is sent: a doc comment gives back less than was typed. */
  const sent = (text: string): string =>
    target.kind === "declaration"
      ? normaliseDocText(
          text,
          target.field.kind === "description" ? "description" : "tag",
        )
      : text;
  // the text as typed: RichText takes any other text for a change from outside
  const [text, setText] = useState(
    () => docsStore.getState().drafts.get(draftKey)?.text ?? field.text,
  );
  const [{ format, hardBreaks }] = useState(() => formatOf(field));
  const revision = useDocs((s) => s.revision);
  const readOnly = useReadOnly();
  const sync = useDocsSync({
    draftKey,
    group: key,
    synced: field.text,
    command: (value) => ({ kind: "editDocs", target, text: value }),
  });
  const error = useId();
  const show = () =>
    docsStore.getState().show({ key: draftKey, ...field.place });
  // the code's highlight follows the text while this is the field in use (UX-85)
  // biome-ignore lint/correctness/useExhaustiveDependencies: the range is what moves
  useEffect(() => {
    if (docsStore.getState().at?.key === draftKey) show();
  }, [field.place.range.start, field.place.range.end]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `sync.status` retries a change that came while text was unsent
  useEffect(() => {
    if (sync.adopt(field.text, revision) && sent(text) !== field.text)
      setText(field.text);
  }, [field.text, revision, sync.status]);

  return (
    <div
      className="docs-field"
      data-invalid={sync.message === null ? undefined : "true"}
    >
      <RichText
        label={label}
        text={text}
        format={format}
        hardBreaks={hardBreaks}
        final=""
        placeholder={placeholder}
        path={fileOf(field)}
        readOnly={readOnly || field.locked !== null}
        {...(sync.message === null ? {} : { describedBy: error })}
        onChange={(next) => {
          setText(next);
          sync.edit(sent(next), next);
        }}
        onFocus={() => {
          sync.focus();
          show();
        }}
        onBlur={sync.blur}
      />
      {sync.message === null ? null : (
        <p id={error} className="docs-error" role="alert">
          {sync.message}
        </p>
      )}
    </div>
  );
}
