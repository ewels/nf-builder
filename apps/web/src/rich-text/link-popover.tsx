// F-726, UX-84: a link's address, to set, remove or open. Links themselves never open while they are edited.
import type { EditorState } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import {
  type JSX,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { canvasStore } from "../canvas/canvas-store";
import { classifyLink } from "../markdown/markdown-policy";
import { useAnchoredPopup } from "../ui/popover";
import { docSchema } from "./schema";

const { link } = docSchema.marks;

export interface LinkRange {
  readonly from: number;
  readonly to: number;
  readonly href: string;
  readonly title: string | null;
}

/** The whole link the selection is in, else the selection itself. */
export function linkRange(state: EditorState): LinkRange {
  const { from, to, $from } = state.selection;
  const { parent } = $from;
  const runs: LinkRange[] = [];
  parent.forEach((child, offset) => {
    const mark = link.isInSet(child.marks);
    if (!mark) return;
    const start = $from.start() + offset;
    const { href, title } = mark.attrs as {
      href: string;
      title: string | null;
    };
    const last = runs.at(-1);
    const run = { from: start, to: start + child.nodeSize, href, title };
    if (last?.to === start && last.href === href)
      runs[runs.length - 1] = { ...run, from: last.from };
    else runs.push(run);
  });
  return (
    runs.find((run) => run.from <= from && to <= run.to) ?? {
      from,
      to,
      href: "",
      title: null,
    }
  );
}

export function LinkPopover({
  view,
  path,
  range,
  anchor,
  onClose,
}: {
  readonly view: EditorView;
  readonly path: string;
  readonly range: LinkRange;
  readonly anchor: RefObject<HTMLElement | null>;
  readonly onClose: () => void;
}): JSX.Element {
  const popup = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState(range.href);
  const message = useId();
  const { style } = useAnchoredPopup(anchor, popup, true, onClose, {
    matchWidth: false,
  });
  useEffect(() => input.current?.focus(), []);

  const target = classifyLink(url, path);
  // an anchor or a path out of the project is fine Markdown, but leads nowhere from here
  const refused =
    target.kind === "inert" &&
    (target.reason === "scheme" || target.reason === "empty");

  const done = () => {
    onClose();
    view.focus();
  };
  const apply = () => {
    if (refused) return;
    const href = url.trim();
    const mark = link.create({ href, title: range.title });
    view.dispatch(
      range.from === range.to
        ? view.state.tr.replaceSelectionWith(
            docSchema.text(href, [mark]),
            false,
          )
        : view.state.tr.addMark(range.from, range.to, mark),
    );
    done();
  };
  const remove = () => {
    view.dispatch(view.state.tr.removeMark(range.from, range.to, link));
    done();
  };
  const open = () => {
    if (target.kind === "external")
      window.open(target.url, "_blank", "noopener,noreferrer");
    else if (target.kind === "project")
      void canvasStore.getState().openPath(target.path);
  };

  return (
    <div
      ref={popup}
      popover="manual"
      role="dialog"
      aria-label="Link"
      className="rt-link-popover"
      style={style}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          done();
        }
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          apply();
        }}
      >
        <input
          ref={input}
          aria-label="URL"
          aria-describedby={message}
          placeholder="e.g. https://nextflow.io"
          spellCheck={false}
          value={url}
          onChange={(event) => setUrl(event.target.value)}
        />
        <p id={message} className="rt-link-message" aria-live="polite">
          {target.kind === "inert" && target.reason === "scheme"
            ? "Use a web or email address, or a path in this project."
            : ""}
        </p>
        <div className="rt-link-actions">
          <button
            type="submit"
            className="btn btn-sm btn-primary"
            disabled={refused}
          >
            Apply
          </button>
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            disabled={range.href === ""}
            onClick={remove}
          >
            Remove
          </button>
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            disabled={target.kind === "inert"}
            onClick={open}
          >
            Open
          </button>
        </div>
      </form>
    </div>
  );
}
