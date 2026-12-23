// F-726, UX-81, UX-84: the one formatting toolbar, which acts on the editor last used.
import { toggleMark } from "prosemirror-commands";
import { type JSX, type KeyboardEvent, useState } from "react";
import { isApplePlatform } from "../history/history-keys";
import { ActionIcon, type ActionIconName } from "../ui/action-icons";
import { IconButton } from "../ui/icon-button";
import {
  type ActiveEditor,
  setToolbar,
  useActiveEditor,
} from "./active-editor";
import { type BlockName, blockCommands } from "./plugins";
import { docSchema } from "./schema";
import "./rich-text.css";

interface Item {
  readonly label: string;
  readonly icon: ActionIconName;
  /** As `aria-keyshortcuts` writes it, with `Control` for the platform's own modifier. */
  readonly keys?: string;
  readonly enabled: (editor: ActiveEditor) => boolean;
  readonly pressed: (editor: ActiveEditor) => boolean;
  readonly run: (editor: ActiveEditor) => void;
}

function block(
  label: string,
  icon: ActionIconName,
  name: BlockName,
  keys?: string,
): Item {
  const command = blockCommands[name];
  return {
    label,
    icon,
    ...(keys ? { keys } : {}),
    // the style already in use stays enabled, so it doesn't look unavailable
    enabled: ({ format, view }) =>
      format === "blocks" &&
      (command.active(view.state) || command.run(view.state)),
    pressed: ({ view }) => command.active(view.state),
    run: ({ view }) => command.run(view.state, view.dispatch, view),
  };
}

function mark(
  label: string,
  icon: ActionIconName,
  name: "strong" | "em" | "code",
  keys: string,
): Item {
  const type = docSchema.marks[name];
  return {
    label,
    icon,
    keys,
    enabled: ({ format, view }) =>
      format !== "plain" && toggleMark(type)(view.state),
    pressed: ({ view }) => {
      const { from, to, empty, $from } = view.state.selection;
      return empty
        ? !!type.isInSet(view.state.storedMarks ?? $from.marks())
        : view.state.doc.rangeHasMark(from, to, type);
    },
    run: ({ view }) => toggleMark(type)(view.state, view.dispatch),
  };
}

const ITEMS: readonly Item[] = [
  block("Paragraph", "paragraph", "paragraph", "Control+Alt+0"),
  block("Heading 1", "heading1", "heading1", "Control+Alt+1"),
  block("Heading 2", "heading2", "heading2", "Control+Alt+2"),
  block("Heading 3", "heading3", "heading3", "Control+Alt+3"),
  mark("Bold", "bold", "strong", "Control+B"),
  mark("Italic", "italic", "em", "Control+I"),
  mark("Code", "code", "code", "Control+E"),
  {
    label: "Link",
    icon: "link",
    keys: "Control+K",
    enabled: ({ format, view }) =>
      format !== "plain" &&
      view.state.selection.$from.parent.type !== docSchema.nodes.code_block,
    pressed: ({ view }) =>
      !!docSchema.marks.link.isInSet(view.state.selection.$from.marks()),
    run: (editor) => editor.openLink(),
  },
  block("Bulleted list", "bulletList", "bulletList"),
  block("Numbered list", "orderedList", "orderedList"),
  block("Quote", "quote", "quote"),
  block("Code block", "codeBlock", "codeBlock"),
];

export function RichTextToolbar(): JSX.Element {
  const active = useActiveEditor();
  const editor = active?.view.editable ? active : null;
  const [current, setCurrent] = useState(0);
  const apple = isApplePlatform(navigator.platform);
  const enabled = ITEMS.map((item) => !!editor && item.enabled(editor));
  // one tab stop: the button last used, or the first that can be
  const stop = enabled[current] ? current : enabled.indexOf(true);

  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      active?.view.focus();
      return;
    }
    const usable = enabled.flatMap((on, i) => (on ? [i] : []));
    const at = usable.indexOf(stop);
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    const next =
      event.key === "Home"
        ? usable[0]
        : event.key === "End"
          ? usable.at(-1)
          : step
            ? usable[(at + step + usable.length) % usable.length]
            : undefined;
    if (next === undefined) return;
    event.preventDefault();
    setCurrent(next);
    event.currentTarget.querySelectorAll("button")[next]?.focus();
  };

  return (
    <div
      ref={setToolbar}
      role="toolbar"
      aria-label="Formatting"
      className="rt-toolbar"
      // capture: a shown tooltip would otherwise keep Escape to itself
      onKeyDownCapture={onKey}
      // the editor keeps the focus and its selection
      onMouseDown={(event) => event.preventDefault()}
    >
      {ITEMS.map((item, i) => (
        <IconButton
          key={item.label}
          size="sm"
          label={item.label}
          icon={<ActionIcon name={item.icon} />}
          shortcut={
            item.keys &&
            (apple
              ? item.keys.replace("Control+Alt+", "⌘⌥").replace("Control+", "⌘")
              : item.keys.replace("Control", "Ctrl"))
          }
          aria-keyshortcuts={
            item.keys &&
            (apple ? item.keys.replace("Control", "Meta") : item.keys)
          }
          pressed={!!editor && item.pressed(editor)}
          disabled={!enabled[i]}
          tabIndex={i === stop ? 0 : -1}
          onFocus={() => setCurrent(i)}
          onClick={() => editor && item.run(editor)}
        />
      ))}
    </div>
  );
}
