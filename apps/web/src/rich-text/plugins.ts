// F-726, UX-81: the editor's keys, input rules, pasting and decorations.
import {
  baseKeymap,
  chainCommands,
  lift,
  newlineInCode,
  setBlockType,
  toggleMark,
  wrapIn,
} from "prosemirror-commands";
import { history, redo, undo } from "prosemirror-history";
import {
  InputRule,
  inputRules,
  textblockTypeInputRule,
  undoInputRule,
  wrappingInputRule,
} from "prosemirror-inputrules";
import { keymap } from "prosemirror-keymap";
import { Fragment, type MarkType, type Node, Slice } from "prosemirror-model";
import {
  liftListItem,
  sinkListItem,
  splitListItem,
  wrapInList,
} from "prosemirror-schema-list";
import {
  type Command,
  type EditorState,
  Plugin,
  PluginKey,
} from "prosemirror-state";
import { Decoration, DecorationSet, type EditorView } from "prosemirror-view";
import { focusToolbar, type RichTextFormat } from "./active-editor";
import { isUnwritten } from "./normalise";
import { parseMarkdown } from "./parse";
import { docSchema } from "./schema";

const { nodes, marks } = docSchema;

// ---------- commands shared by keys and the toolbar

/** The nearest ancestor of the selection's start that `is` accepts, and where it starts. */
function ancestor(state: EditorState, is: (node: Node) => boolean) {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth);
    if (is(node)) return { node, pos: $from.before(depth) };
  }
  return null;
}

const isList = (node: Node) =>
  node.type === nodes.bullet_list || node.type === nodes.ordered_list;

interface BlockCommand {
  readonly active: (state: EditorState) => boolean;
  readonly run: Command;
}

function heading(level: number): BlockCommand {
  const active = (state: EditorState) => {
    const { parent } = state.selection.$from;
    return parent.type === nodes.heading && parent.attrs.level === level;
  };
  return {
    active,
    run: (state, dispatch) =>
      (active(state)
        ? setBlockType(nodes.paragraph)
        : setBlockType(nodes.heading, { level }))(state, dispatch),
  };
}

function list(type: typeof nodes.bullet_list): BlockCommand {
  return {
    active: (state) => ancestor(state, isList)?.node.type === type,
    run: (state, dispatch, view) => {
      const found = ancestor(state, isList);
      if (!found) return wrapInList(type)(state, dispatch, view);
      if (found.node.type === type)
        return liftListItem(nodes.list_item)(state, dispatch, view);
      dispatch?.(
        state.tr.setNodeMarkup(found.pos, type, {
          tight: found.node.attrs.tight,
        }),
      );
      return true;
    },
  };
}

const quoted = (state: EditorState) =>
  ancestor(state, (node) => node.type === nodes.blockquote) !== null;
const coded = (state: EditorState) =>
  state.selection.$from.parent.type === nodes.code_block;

export type BlockName =
  | "paragraph"
  | "heading1"
  | "heading2"
  | "heading3"
  | "heading4"
  | "bulletList"
  | "orderedList"
  | "quote"
  | "codeBlock";

export const blockCommands: Record<BlockName, BlockCommand> = {
  paragraph: {
    active: (state) => state.selection.$from.parent.type === nodes.paragraph,
    run: setBlockType(nodes.paragraph),
  },
  heading1: heading(1),
  heading2: heading(2),
  heading3: heading(3),
  heading4: heading(4),
  bulletList: list(nodes.bullet_list),
  orderedList: list(nodes.ordered_list),
  quote: {
    active: quoted,
    run: (state, dispatch) =>
      (quoted(state) ? lift : wrapIn(nodes.blockquote))(state, dispatch),
  },
  codeBlock: {
    active: coded,
    run: (state, dispatch) =>
      setBlockType(coded(state) ? nodes.paragraph : nodes.code_block)(
        state,
        dispatch,
      ),
  },
};

// ---------- input rules

/** `**x**` and the like: the delimiters go and the text between them takes the mark. */
const markRule = (pattern: RegExp, type: MarkType) =>
  new InputRule(
    pattern,
    (state, match, start, end) => {
      const inner = match[1] as string;
      // the last delimiter character is being typed, so it isn't in the document
      const from = start + match[0].indexOf(inner);
      const tr = state.tr.delete(from + inner.length, end).delete(start, from);
      return tr
        .addMark(start, start + inner.length, type.create())
        .removeStoredMark(type);
    },
    { inCodeMark: false },
  );

const INLINE_RULES = [
  markRule(/\*\*([^*\s](?:[^*]*[^*\s])?)\*\*$/, marks.strong),
  markRule(/(?<!\*)\*([^*\s](?:[^*]*[^*\s])?)\*$/, marks.em),
  markRule(/`([^`]+)`$/, marks.code),
];

const BLOCK_RULES = [
  textblockTypeInputRule(/^(#{1,6})\s$/, nodes.heading, (match) => ({
    level: (match[1] as string).length,
  })),
  wrappingInputRule(/^\s*[-+*]\s$/, nodes.bullet_list),
  wrappingInputRule(
    /^(\d{1,9})\.\s$/,
    nodes.ordered_list,
    (match) => ({ start: Number(match[1]) }),
    (match, node) =>
      node.childCount + (node.attrs.start as number) === Number(match[1]),
  ),
  wrappingInputRule(/^\s*>\s$/, nodes.blockquote),
  textblockTypeInputRule(/^```$/, nodes.code_block),
];

// ---------- keys

const inCell: Command = (state) =>
  state.selection.$from.parent.type === nodes.table_cell;
const done: Command = () => true;

function editorKeys(format: RichTextFormat, hardBreaks: boolean) {
  const block = (command: Command): Command =>
    format === "blocks"
      ? (state, dispatch, view) => {
          command(state, dispatch, view);
          return true;
        }
      : done;
  const mark =
    (type: MarkType): Command =>
    (state, dispatch) => {
      if (format !== "plain") toggleMark(type)(state, dispatch);
      return true;
    };
  const hardBreak: Command = (state, dispatch) => {
    // a heading and a table cell are one line, so there it does nothing
    if (hardBreaks && state.selection.$from.parent.type === nodes.paragraph)
      dispatch?.(
        state.tr
          .replaceSelectionWith(nodes.hard_break.create())
          .scrollIntoView(),
      );
    return true;
  };
  // Tab is left alone: it always leaves the editor (UX-84)
  const keys: Record<string, Command> = {
    "Mod-z": (state, dispatch) => {
      undo(state, dispatch);
      return true;
    },
    "Shift-Mod-z": (state, dispatch) => {
      redo(state, dispatch);
      return true;
    },
    "Mod-y": (state, dispatch) => {
      redo(state, dispatch);
      return true;
    },
    "Mod-b": mark(marks.strong),
    "Mod-i": mark(marks.em),
    "Mod-e": mark(marks.code),
    "Mod-Alt-0": block(blockCommands.paragraph.run),
    "Mod-Alt-1": block(blockCommands.heading1.run),
    "Mod-Alt-2": block(blockCommands.heading2.run),
    "Mod-Alt-3": block(blockCommands.heading3.run),
    "Mod-Alt-4": block(blockCommands.heading4.run),
    "Mod-]": block(sinkListItem(nodes.list_item)),
    "Mod-[": block(liftListItem(nodes.list_item)),
    "Alt-F10": () => {
      focusToolbar();
      return true;
    },
    Enter:
      format === "blocks"
        ? chainCommands(inCell, splitListItem(nodes.list_item))
        : done,
    "Shift-Enter": chainCommands(newlineInCode, hardBreak),
    Backspace: undoInputRule,
  };
  if (format !== "blocks") keys["Mod-Enter"] = done;
  return keys;
}

// ---------- pasting

const mapFragment = (
  fragment: Fragment,
  change: (node: Node) => Node,
): Fragment => {
  const out: Node[] = [];
  fragment.forEach((node) => {
    out.push(
      change(node.isLeaf ? node : node.copy(mapFragment(node.content, change))),
    );
  });
  return Fragment.from(out);
};

/** A pasted table with every row as wide as the widest, and an alignment per column. */
function squareTable(table: Node): Node {
  const rows: Node[] = [];
  table.forEach((row) => {
    rows.push(row);
  });
  const width = Math.max(...rows.map((row) => row.childCount));
  const align = table.attrs.align as (string | null)[];
  return nodes.table.create(
    { align: Array.from({ length: width }, (_, i) => align[i] ?? null) },
    rows.map((row) =>
      row.copy(
        row.content.append(
          Fragment.from(
            Array.from({ length: width - row.childCount }, () =>
              nodes.table_cell.create(),
            ),
          ),
        ),
      ),
    ),
  );
}

/** The pasted text in one line, for a heading, a table cell or a one-line field. */
function oneLine(content: Fragment, plain: boolean): Fragment {
  const out: Node[] = [];
  const add = (node: Node) => {
    if (node.type === nodes.hard_break) out.push(docSchema.text(" "));
    else if (!plain) out.push(node);
    else {
      const text = node.isText ? node.text : (node.attrs.raw as string);
      if (text) out.push(docSchema.text(text));
    }
  };
  let blocks = 0;
  content.descendants((node) => {
    if (node.isInline) add(node);
    else if (node.isTextblock) {
      if (blocks++) out.push(docSchema.text(" "));
      node.forEach(add);
    } else if (node.type === nodes.raw_block) {
      if (blocks++) out.push(docSchema.text(" "));
      out.push(docSchema.text(node.attrs.raw as string));
    } else return true;
    return false;
  });
  return Fragment.from(out);
}

const takesOneLine = (format: RichTextFormat, state: EditorState) => {
  const { type } = state.selection.$from.parent;
  return (
    format !== "blocks" || type === nodes.heading || type === nodes.table_cell
  );
};

function pasting(format: RichTextFormat, hardBreaks: boolean): Plugin {
  return new Plugin({
    props: {
      clipboardTextParser(text, _context, _plain, view: EditorView) {
        if (takesOneLine(format, view.state)) {
          const line = text.replace(/[\r\n]+/g, " ");
          return new Slice(
            line ? Fragment.from(docSchema.text(line)) : Fragment.empty,
            0,
            0,
          );
        }
        const { content } = parseMarkdown(text).doc;
        const open = (node: Node | null) =>
          node?.type === nodes.paragraph ? 1 : 0;
        return new Slice(
          content,
          open(content.firstChild),
          open(content.lastChild),
        );
      },
      transformPasted(slice, view) {
        const { type } = view.state.selection.$from.parent;
        if (type === nodes.code_block) return slice;
        if (takesOneLine(format, view.state))
          return new Slice(oneLine(slice.content, format === "plain"), 0, 0);
        const content = mapFragment(slice.content, (node) => {
          if (node.type === nodes.table) return squareTable(node);
          if (node.type === nodes.hard_break && !hardBreaks)
            return docSchema.text(" ", node.marks);
          return node;
        });
        return new Slice(content, slice.openStart, slice.openEnd);
      },
    },
  });
}

// ---------- tables keep their shape

/** Refuses a change that would add, drop or merge cells, unless the whole table goes. */
const tableShape = new Plugin({
  filterTransaction(tr, state) {
    if (!tr.docChanged) return true;
    let ok = true;
    tr.doc.descendants((node) => {
      if (node.type !== nodes.table) return true;
      const width = (node.attrs.align as unknown[]).length;
      node.forEach((row) => {
        if (row.childCount !== width) ok = false;
      });
      return false;
    });
    state.doc.descendants((node, pos) => {
      if (node.type !== nodes.table) return true;
      const start = tr.mapping.map(pos, 1);
      if (tr.mapping.map(pos + node.nodeSize, -1) > start) {
        const now = tr.doc.nodeAt(start);
        if (now?.type !== nodes.table || now.childCount !== node.childCount)
          ok = false;
      }
      return false;
    });
    return ok;
  },
});

// ---------- decorations

/** How many of the first blocks the site leaves out (UX-82); set as transaction meta. */
export const offSiteKey = new PluginKey<number>("rt-off-site");

function decorations(
  placeholder: () => string,
  offSite: number,
): Plugin<number> {
  return new Plugin<number>({
    key: offSiteKey,
    state: {
      init: () => offSite,
      apply: (tr, value) => (tr.getMeta(offSiteKey) as number) ?? value,
    },
    props: {
      decorations(state) {
        const out: Decoration[] = [];
        const around = (pos: number, node: Node, attrs: object) =>
          out.push(Decoration.node(pos, pos + node.nodeSize, attrs as never));
        let dimmed = offSiteKey.getState(state) ?? 0;
        state.doc.forEach((node, pos) => {
          if (dimmed > 0 && !isUnwritten(node)) {
            around(pos, node, { class: "rt-off-site" });
            dimmed--;
          }
        });
        state.doc.descendants((node, pos) => {
          if (node.type !== nodes.table) return true;
          const align = node.attrs.align as (string | null)[];
          node.forEach((row, rowAt) => {
            row.forEach((cell, cellAt, column) => {
              if (align[column])
                around(pos + rowAt + cellAt + 2, cell, {
                  class: `rt-align-${align[column]}`,
                });
            });
          });
          return false;
        });
        const only = state.doc.firstChild;
        if (
          state.doc.childCount === 1 &&
          only?.type === nodes.paragraph &&
          only.childCount === 0
        )
          around(0, only, {
            class: "rt-empty",
            "data-placeholder": placeholder(),
          });
        return DecorationSet.create(state.doc, out);
      },
    },
  });
}

export function editorPlugins(options: {
  readonly format: RichTextFormat;
  readonly hardBreaks: boolean;
  readonly placeholder: () => string;
  readonly offSite: number;
  readonly openLink: () => void;
}): Plugin[] {
  const { format, hardBreaks } = options;
  const rules =
    format === "blocks"
      ? [...BLOCK_RULES, ...INLINE_RULES]
      : format === "line"
        ? INLINE_RULES
        : [];
  return [
    inputRules({ rules }),
    keymap({
      ...editorKeys(format, hardBreaks),
      "Mod-k": () => {
        if (format !== "plain") options.openLink();
        return true;
      },
    }),
    // what the keys above don't take: a split, a join, a selection
    keymap(baseKeymap),
    history(),
    pasting(format, hardBreaks),
    tableShape,
    decorations(options.placeholder, options.offSite),
  ];
}
