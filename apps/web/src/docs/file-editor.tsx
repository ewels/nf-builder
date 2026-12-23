// F-726, FI-45, FI-46: a whole Markdown file in one editor. It holds its own file's text while mounted (AR-30), and
// saves with `replaceFileText`; only the blocks that were edited are written again.
import { type JSX, useEffect, useId, useRef, useState } from "react";
import { canvasStore, useWorkspace } from "../canvas/canvas-store";
import { getEngine } from "../engine/engine-client";
import { useReadOnly } from "../read-only/read-only-store";
import { RichText } from "../rich-text/editor";
import { LoadingState } from "../ui/state";
import { docsStore } from "./docs-store";
import { openSource } from "./open-source";
import { useDocsSync } from "./use-docs-sync";
import "./docs.css";

export function FileEditor({
  path,
  label,
  offSite,
  note,
}: {
  readonly path: string;
  readonly label: string;
  /** Characters of the text from the start that the site leaves out. */
  readonly offSite?: (text: string) => number;
  /** A line above the editor about the text as it is now. */
  readonly note?: (text: string) => string | null;
}): JSX.Element {
  const draftKey = `${path}/#file`;
  const [text, setText] = useState<string | null>(
    () => docsStore.getState().drafts.get(draftKey)?.text ?? null,
  );
  const [missing, setMissing] = useState(false);
  const readOnly = useReadOnly();
  const sync = useDocsSync({
    draftKey,
    group: `${path}/file`,
    synced: null,
    command: (value) => ({ kind: "replaceFileText", path, text: value }),
  });
  const error = useId();
  const lastChange = useWorkspace((s) => s.lastChange);
  const change = useRef(0);
  if (lastChange?.paths.includes(path)) change.current = lastChange.revision;
  const revision = change.current;
  // the newest read wins
  const reads = useRef(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `revision` reads the file again, and `sync.status` retries a change that came while text was unsent
  useEffect(() => {
    const read = ++reads.current;
    const { session } = canvasStore.getState();
    void getEngine()
      .readFile(path)
      .then((found) => {
        if (
          read !== reads.current ||
          session !== canvasStore.getState().session
        )
          return;
        setMissing(found === null);
        if (found === null) return;
        if (sync.applied() === null) {
          sync.load(found);
          setText((held) => held ?? found);
        } else if (sync.adopt(found, revision)) setText(found);
        else {
          // the code beside it changed the file while text here is unsent (UX-85)
          const merged = sync.merge(found, revision);
          if (merged === null) return;
          setText(merged);
          sync.edit(merged, merged);
        }
      });
  }, [path, revision, sync.status]);

  if (missing && text === null)
    return <p className="docs-note">{path} is not in the project.</p>;
  if (text === null) return <LoadingState>Loading…</LoadingState>;
  const about = note?.(text) ?? null;
  return (
    <div
      className="docs-field"
      data-invalid={sync.message === null ? undefined : "true"}
    >
      {about === null ? null : <p className="docs-note">{about}</p>}
      <RichText
        label={label}
        text={text}
        format="blocks"
        hardBreaks
        final={"\n"}
        placeholder={`Write ${path}…`}
        path={path}
        readOnly={readOnly}
        offSite={offSite?.(text) ?? 0}
        {...(sync.message === null ? {} : { describedBy: error })}
        onChange={(next) => {
          setText(next);
          sync.edit(next, next);
        }}
        onFocus={sync.focus}
        onBlur={sync.blur}
        onEditInCode={(range) => openSource({ path, range })}
        onBlock={(range, focused) => {
          const { at, show } = docsStore.getState();
          if (focused || at?.key === draftKey)
            show({ key: draftKey, path, range });
        }}
      />
      {sync.message === null ? null : (
        <p id={error} className="docs-error" role="alert">
          {sync.message}
        </p>
      )}
    </div>
  );
}
