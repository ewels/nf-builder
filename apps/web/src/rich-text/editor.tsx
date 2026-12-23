// F-726, UX-81, UX-83, UX-84: rendered Markdown that is its own editor. The text in and out is Markdown, and only
// what was changed is written again (FI-46). Loaded with the docs preview only (ADR 0140).
import type { Node } from "prosemirror-model";
import { EditorState, Selection, type Transaction } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { type JSX, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  editorChanged,
  type RichTextFormat,
  releaseActiveEditor,
  setActiveEditor,
} from "./active-editor";
import { LinkPopover, type LinkRange, linkRange } from "./link-popover";
import { isUnwritten } from "./normalise";
import { type MarkdownSource, parseMarkdown } from "./parse";
import { editorPlugins, offSiteKey } from "./plugins";
import { printMarkdown } from "./print";
import { rawView } from "./raw-view";
import { docSchema } from "./schema";
import "../markdown/markdown.css";
import "../ui/button.css";
import "./rich-text.css";

export interface RichTextProps {
  readonly label: string;
  readonly text: string;
  readonly format: RichTextFormat;
  /** False for doc comments, which can't hold a hard break. */
  readonly hardBreaks: boolean;
  readonly final: "\n" | "";
  readonly placeholder: string;
  /** Resolves links and images. */
  readonly path: string;
  readonly describedBy?: string;
  readonly readOnly?: boolean;
  /** Characters of `text` from the start that the site leaves out. */
  readonly offSite?: number;
  readonly onChange: (text: string) => void;
  readonly onFocus?: () => void;
  readonly onBlur?: () => void;
  readonly onEditInCode?: (range: { start: number; end: number }) => void;
  /**
   * Where in `text` the block with the cursor is: while the editor has the focus, and after a text from elsewhere
   * replaces it, which moves the block.
   */
  readonly onBlock?: (
    range: { start: number; end: number },
    focused: boolean,
  ) => void;
}

/** The Markdown source of a document; null for plain text, which is taken as typed. */
function load(format: RichTextFormat, text: string) {
  if (format !== "plain") return parseMarkdown(text);
  const { nodes } = docSchema;
  const paragraph = nodes.paragraph.create(
    null,
    text ? docSchema.text(text) : null,
  );
  return { doc: nodes.doc.create(null, paragraph), source: null };
}

/**
 * What the field holds at the cursor that its Markdown doesn't say, typed spaces or a new empty paragraph, put into the
 * document that replaces it.
 */
function keepUnwritten(before: EditorState, tr: Transaction): Transaction {
  const { $head, empty } = before.selection;
  const block = $head.parent;
  if (!empty || !block.isTextblock || block.type.spec.code) return tr;
  // an empty field is one empty paragraph, which nobody typed
  if (before.doc.childCount === 1 && before.doc.firstChild?.content.size === 0)
    return tr;
  if ($head.parentOffset !== block.content.size) return tr;
  /** Where the textblock like `like`, with the text `text`, is now: the one nearest the cursor. */
  const find = (like: Node, text: string) => {
    let found: { pos: number; node: Node } | null = null;
    const far = (pos: number) => Math.abs(pos - tr.selection.head);
    tr.doc.descendants((node, pos) => {
      if (node.type !== like.type || node.textContent !== text) return;
      if (found === null || far(pos) < far(found.pos)) found = { pos, node };
    });
    return found as { pos: number; node: Node } | null;
  };
  const cursorAt = (pos: number) =>
    tr.setSelection(Selection.near(tr.doc.resolve(pos)));
  if (block.content.size === 0) {
    if ($head.depth !== 1 || block.type !== docSchema.nodes.paragraph)
      return tr;
    const i = $head.index(0);
    const previous = before.doc.maybeChild(i - 1);
    const next = before.doc.maybeChild(i + 1);
    const above = previous && find(previous, previous.textContent);
    const below = next && find(next, next.textContent);
    const at =
      i === 0
        ? 0
        : above
          ? above.pos + above.node.nodeSize
          : (below?.pos ?? null);
    if (at === null) return tr;
    tr.insert(at, block);
    return cursorAt(at + 1);
  }
  const spaces = /[ \t]+$/.exec(block.textContent)?.[0];
  if (spaces === undefined) return tr;
  const found = find(block, block.textContent.slice(0, -spaces.length));
  if (!found) return tr;
  const end = found.pos + found.node.nodeSize - 1;
  tr.insertText(spaces, end);
  return cursorAt(end + spaces.length);
}

/** How many blocks of `text` start in the part the site leaves out. */
function offSiteBlocks(text: string, offSite: number): number {
  if (offSite <= 0) return 0;
  return parseMarkdown(text).source.blocks.filter((b) => b.start < offSite)
    .length;
}

export function RichText(props: RichTextProps): JSX.Element {
  const host = useRef<HTMLDivElement>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const [link, setLink] = useState<LinkRange | null>(null);
  const latest = useRef(props);
  latest.current = props;
  /** The text the field holds: the last given to `onChange`, or taken from outside. */
  const held = useRef(props.text);
  const source = useRef<MarkdownSource | null>(null);
  const actions = useRef({
    openLink: () => {
      const view = viewRef.current;
      if (!view?.editable) return;
      const range = linkRange(view.state);
      // the popover sits at the link, which may be far down a long file
      anchor.current = {
        getBoundingClientRect: () => {
          try {
            const { left, top, bottom } = view.coordsAtPos(range.from);
            return new DOMRect(left, top, 0, bottom - top);
          } catch {
            return view.dom.getBoundingClientRect();
          }
        },
        contains: () => false,
      } as unknown as HTMLElement;
      setLink(range);
    },
  }).current;

  const attributes = (): Record<string, string> => {
    const p = latest.current;
    return {
      class: "rt-content markdown-preview",
      role: "textbox",
      "aria-label": p.label,
      "aria-multiline": String(p.format === "blocks"),
      "aria-readonly": String(!!p.readOnly),
      "aria-placeholder": p.placeholder,
      ...(p.describedBy ? { "aria-describedby": p.describedBy } : {}),
      // not contenteditable then, so it needs this to be reached
      ...(p.readOnly ? { tabindex: "0" } : {}),
    };
  };

  const stateFor = (text: string): EditorState => {
    const p = latest.current;
    const loaded = load(p.format, text);
    source.current = loaded.source;
    held.current = text;
    return EditorState.create({
      doc: loaded.doc,
      plugins: editorPlugins({
        format: p.format,
        hardBreaks: p.hardBreaks,
        placeholder: () => latest.current.placeholder,
        offSite: offSiteBlocks(text, p.offSite ?? 0),
        openLink: actions.openLink,
      }),
    });
  };

  /** Where the block at `pos` is in the text as it is now. */
  const blockRange = (view: EditorView, pos: number) => {
    const top = view.state.doc.resolve(pos).index(0);
    let index = 0;
    for (let i = 0; i < top; i++)
      if (!isUnwritten(view.state.doc.child(i))) index++;
    const block = parseMarkdown(held.current).source.blocks[index];
    const bom = held.current.startsWith("\uFEFF") ? 1 : 0;
    return block && { start: bom + block.start, end: bom + block.end };
  };

  const editInCode = (view: EditorView, pos: number) => {
    const range = blockRange(view, pos);
    if (range) latest.current.onEditInCode?.(range);
  };

  const reportBlock = (view: EditorView) => {
    if (!latest.current.onBlock) return;
    const range = blockRange(view, view.state.selection.from);
    if (range) latest.current.onBlock(range, view.hasFocus());
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: one view per field; later props are read through `latest`
  useLayoutEffect(() => {
    const mount = host.current;
    if (!mount) return;
    const p = latest.current;
    const raw = (view: EditorView) => ({
      path: p.path,
      defs: () => source.current?.defs ?? "",
      editInCode: p.onEditInCode
        ? (pos: number) => editInCode(view, pos)
        : undefined,
    });
    const view: EditorView = new EditorView(mount, {
      state: stateFor(p.text),
      editable: () => !latest.current.readOnly,
      attributes,
      nodeViews: {
        raw_block: (node, v, getPos) => rawView(node, getPos, raw(v)),
        raw_inline: (node, v, getPos) => rawView(node, getPos, raw(v)),
      },
      dispatchTransaction(tr) {
        const before = view.state.doc;
        view.updateState(view.state.apply(tr));
        editorChanged();
        const { doc } = view.state;
        if (doc !== before) {
          const text = source.current
            ? printMarkdown(doc, source.current, latest.current.final)
            : doc.textContent;
          if (text !== held.current) {
            held.current = text;
            latest.current.onChange(text);
          }
        }
        if (view.hasFocus()) reportBlock(view);
      },
      handleDOMEvents: {
        focus: () => {
          setActiveEditor({
            view,
            format: p.format,
            openLink: actions.openLink,
          });
          latest.current.onFocus?.();
          reportBlock(view);
          return false;
        },
        blur: () => {
          latest.current.onBlur?.();
          return false;
        },
      },
    });
    viewRef.current = view;
    return () => {
      releaseActiveEditor(view);
      viewRef.current = null;
      view.destroy();
    };
  }, []);

  // a text from elsewhere replaces the document and its undo history; the selection moves with the text around it
  // biome-ignore lint/correctness/useExhaustiveDependencies: `stateFor` reads only refs
  useLayoutEffect(() => {
    const view = viewRef.current;
    if (!view || props.text === held.current) return;
    const { doc, selection } = view.state;
    const state = stateFor(props.text);
    const start = doc.content.findDiffStart(state.doc.content);
    const end = doc.content.findDiffEnd(state.doc.content);
    const move = (pos: number) => {
      if (start === null || !end || pos <= start) return pos;
      const moved = pos >= end.a ? pos + end.b - end.a : Math.min(pos, end.b);
      return Math.max(start, Math.min(moved, state.doc.content.size));
    };
    const moved = state.tr.setSelection(
      Selection.near(state.doc.resolve(move(selection.head))),
    );
    view.updateState(state.apply(keepUnwritten(view.state, moved)));
    reportBlock(view);
    setLink(null);
    editorChanged();
  }, [props.text]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const count = offSiteBlocks(held.current, props.offSite ?? 0);
    if (count !== offSiteKey.getState(view.state))
      view.dispatch(view.state.tr.setMeta(offSiteKey, count));
  }, [props.offSite]);

  // label, description and read-only follow their props
  useEffect(() => {
    viewRef.current?.setProps({ attributes });
    editorChanged();
  });

  return (
    <div className="rt-editor">
      <div ref={host} />
      {link && viewRef.current ? (
        <LinkPopover
          view={viewRef.current}
          path={props.path}
          range={link}
          anchor={anchor}
          onClose={() => setLink(null)}
        />
      ) : null}
    </div>
  );
}
