// @vitest-environment jsdom
// jsdom has no layout, so these drive the view through its own handlers and transactions.
import { NodeSelection, TextSelection } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { activeEditor } from "../../src/rich-text/active-editor";
import { RichText, type RichTextProps } from "../../src/rich-text/editor";
import { RichTextToolbar } from "../../src/rich-text/toolbar";
import "../docs/support";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mounted: Root[] = [];
afterEach(() => {
  act(() => {
    for (const root of mounted.splice(0)) root.unmount();
  });
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

const base: RichTextProps = {
  label: "Description of FASTQC",
  text: "",
  format: "blocks",
  hardBreaks: true,
  final: "",
  placeholder: "Describe FASTQC…",
  path: "README.md",
  onChange: () => {},
};

function mount(props: Partial<RichTextProps> = {}) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  mounted.push(root);
  const changes: string[] = [];
  const render = (next: Partial<RichTextProps>) =>
    act(() =>
      root.render(
        <>
          <RichTextToolbar />
          <RichText
            {...base}
            onChange={(text) => changes.push(text)}
            {...props}
            {...next}
          />
        </>,
      ),
    );
  render({});
  const box = () => host.querySelector('[role="textbox"]') as HTMLElement;
  act(() => box().focus());
  const view = () => activeEditor()?.view as EditorView;
  return { host, box, view, changes, render };
}

/** Puts the cursor after the first `after` in the document, or at its end. */
function cursor(view: EditorView, after?: string) {
  let pos = view.state.doc.content.size - 1;
  if (after !== undefined)
    view.state.doc.descendants((node, at) => {
      const i = node.isText ? (node.text ?? "").indexOf(after) : -1;
      if (i >= 0) pos = at + i + after.length;
    });
  act(() =>
    view.dispatch(
      view.state.tr.setSelection(TextSelection.create(view.state.doc, pos)),
    ),
  );
}

function select(view: EditorView, word: string) {
  cursor(view, word);
  const to = view.state.selection.from;
  act(() =>
    view.dispatch(
      view.state.tr.setSelection(
        TextSelection.create(view.state.doc, to - word.length, to),
      ),
    ),
  );
}

function type(view: EditorView, text: string) {
  for (const char of text) {
    act(() => {
      const { from, to } = view.state.selection;
      const insert = () => view.state.tr.insertText(char, from, to);
      if (
        !view.someProp("handleTextInput", (f) =>
          f(view, from, to, char, insert),
        )
      )
        view.dispatch(insert());
    });
  }
}

function press(view: EditorView, key: string, init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  act(() => {
    view.dom.dispatchEvent(event);
  });
  return event;
}

const button = (host: HTMLElement, name: string) =>
  host.querySelector(`button[aria-label="${name}"]`) as HTMLButtonElement;

const paste = (view: EditorView, html: string) =>
  act(() => {
    view.pasteHTML(html);
  });

const pasteText = (view: EditorView, text: string) =>
  act(() => {
    view.pasteText(text);
  });

describe("F-726 rich text editor", () => {
  it('F-726 UX-81: typing "## " makes a heading, and **x** makes bold', () => {
    const { view, changes } = mount();
    type(view(), "## Title");
    expect(changes.at(-1)).toBe("## Title");
    press(view(), "Enter");
    type(view(), "a **x** y");
    expect(changes.at(-1)).toBe("## Title\n\na **x** y");
    expect(view().dom.querySelector("strong")?.textContent).toBe("x");
  });

  it("F-726 UX-81: *x*, `x`, lists, quotes and fences format as they are typed, and not in code", () => {
    const cases: [string, string][] = [
      ["a *x* b", "a *x* b"],
      ["a `x` b", "a `x` b"],
      ["- one", "- one"],
      ["3. three", "3. three"],
      ["> said", "> said"],
      ["```x", "```\nx\n```"],
      ["```## **y**", "```\n## **y**\n```"],
      ["`a` b", "`a` b"],
    ];
    for (const [typed, markdown] of cases) {
      const { view, changes } = mount();
      type(view(), typed);
      expect(changes.at(-1), typed).toBe(markdown);
    }
  });

  it("F-726 UX-81: Enter in a list starts an item, and Ctrl+] and Ctrl+[ indent and outdent", () => {
    const { view, changes } = mount({ text: "- one" });
    cursor(view(), "one");
    press(view(), "Enter");
    type(view(), "two");
    expect(changes.at(-1)).toBe("- one\n- two");
    press(view(), "]", { ctrlKey: true });
    expect(changes.at(-1)).toBe("- one\n  - two");
    press(view(), "[", { ctrlKey: true });
    expect(changes.at(-1)).toBe("- one\n- two");
  });

  it("F-726 UX-81: Ctrl+B, I and E and Ctrl+Alt+2 format, and Ctrl+Z undoes in the field", () => {
    const { view, changes } = mount({ text: "one two three" });
    select(view(), "one");
    press(view(), "b", { ctrlKey: true });
    select(view(), "two");
    press(view(), "i", { ctrlKey: true });
    select(view(), "three");
    press(view(), "e", { ctrlKey: true });
    expect(changes.at(-1)).toBe("**one** *two* `three`");
    press(view(), "2", { ctrlKey: true, altKey: true });
    expect(changes.at(-1)).toBe("## **one** *two* `three`");
    for (let i = 0; i < 5; i++) press(view(), "z", { ctrlKey: true });
    expect(changes.at(-1)).toBe("one two three");
    expect(press(view(), "z", { ctrlKey: true }).defaultPrevented).toBe(true);
    press(view(), "y", { ctrlKey: true });
    expect(changes.at(-1)).toBe("**one** two three");
  });

  it("F-726 UX-81: in a one-line field Enter does nothing and block buttons are disabled", () => {
    const { host, view, changes, box } = mount({
      text: "one",
      format: "line",
    });
    cursor(view());
    press(view(), "Enter");
    expect(view().state.doc.childCount).toBe(1);
    type(view(), " - x");
    pasteText(view(), "a\nb");
    expect(changes.at(-1)).toBe("one - xa b");
    expect(box().getAttribute("aria-multiline")).toBe("false");
    for (const name of ["Heading 1", "Bulleted list", "Quote", "Code block"])
      expect(button(host, name).disabled, name).toBe(true);
    expect(button(host, "Bold").disabled).toBe(false);
  });

  it("F-726 UX-81: a one-line field takes only the inline input rules", () => {
    const { view, changes } = mount({ format: "line" });
    type(view(), "# a **b**");
    expect(view().state.doc.firstChild?.type.name).toBe("paragraph");
    expect(changes.at(-1)).toBe("\\# a **b**");
  });

  it("F-726 UX-81: a plain field takes text as typed", () => {
    const { host, view, changes } = mount({
      format: "plain",
      text: "A *b* <c>",
    });
    expect(view().dom.textContent).toBe("A *b* <c>");
    cursor(view());
    type(view(), " **d**");
    paste(view(), "<p><strong>e</strong></p><p>f</p>");
    expect(changes.at(-1)).toBe("A *b* <c> **d**e f");
    expect(button(host, "Bold").disabled).toBe(true);
  });

  it("F-726 UX-81: Shift+Enter breaks a paragraph only with hard breaks, never a heading or cell", () => {
    const text = "## Head\n\nbody\n\n| a |\n| --- |\n| b |";
    const soft = mount({ text, hardBreaks: false });
    cursor(soft.view(), "bo");
    expect(
      press(soft.view(), "Enter", { shiftKey: true }).defaultPrevented,
    ).toBe(true);
    expect(soft.changes).toEqual([]);

    const hard = mount({ text });
    for (const at of ["Hea", "a", "b"]) {
      cursor(hard.view(), at);
      press(hard.view(), "Enter", { shiftKey: true });
    }
    expect(hard.changes).toEqual([]);
    cursor(hard.view(), "bo");
    press(hard.view(), "Enter", { shiftKey: true });
    expect(hard.changes.at(-1)).toContain("bo  \ndy");
  });

  it("F-726 UX-81: a table keeps its shape: Enter does nothing and cells can't be merged", () => {
    const text = "intro\n\n| a | b |\n| :-- | --: |\n| c | d |";
    const { view, changes } = mount({ text });
    cursor(view(), "c");
    press(view(), "Enter");
    expect(changes).toEqual([]);
    const at = (word: string) => {
      cursor(view(), word);
      return view().state.selection.from;
    };
    for (const [from, to] of [
      [at("c"), at("d")],
      [at("int"), at("c")],
    ]) {
      act(() =>
        view().dispatch(view().state.tr.delete(from as number, to as number)),
      );
    }
    paste(view(), "<p>x</p><p>y</p>");
    const table = view().state.doc.lastChild;
    expect(table?.childCount).toBe(2);
    expect(table?.firstChild?.childCount).toBe(2);
    // the whole table may go
    act(() =>
      view().dispatch(
        view().state.tr.delete(
          view().state.doc.firstChild?.nodeSize ?? 0,
          view().state.doc.content.size,
        ),
      ),
    );
    expect(view().state.doc.childCount).toBe(1);
  });

  it("F-726 UX-81: a pasted table's alignment matches its columns", () => {
    const { view, changes } = mount();
    paste(
      view(),
      "<table><tr><th><p>a</p></th><th>b</th></tr><tr><td>c</td></tr></table>",
    );
    const table = view().state.doc.content.content.find(
      (n) => n.type.name === "table",
    );
    expect(table?.attrs.align).toHaveLength(2);
    expect(changes.at(-1)).toContain("| a | b |\n| --- | --- |\n| c |");
  });

  it("F-726 UX-83: an outside change keeps the focus and moves the selection", () => {
    const { view, render, box, changes } = mount({ text: "one two" });
    cursor(view(), "two");
    render({ text: "zero, one two" });
    expect(document.activeElement).toBe(box());
    expect(box().textContent).toBe("zero, one two");
    expect(view().state.selection.from).toBe(14);
    expect(changes).toEqual([]);
    // the field's own text coming back changes nothing
    type(view(), "!");
    const state = view().state;
    render({ text: "zero, one two!" });
    expect(view().state).toBe(state);
    // and its undo history starts again after an outside change
    render({ text: "other" });
    press(view(), "z", { ctrlKey: true });
    expect(box().textContent).toBe("other");
  });

  it("F-726 UX-84: the box has its name, Tab isn't handled, and the toolbar is one tab stop", () => {
    const { host, box, view } = mount({
      text: "- one",
      describedBy: "hint",
    });
    expect(box().getAttribute("aria-label")).toBe("Description of FASTQC");
    expect(box().getAttribute("aria-multiline")).toBe("true");
    expect(box().getAttribute("aria-readonly")).toBe("false");
    expect(box().getAttribute("aria-describedby")).toBe("hint");
    expect(press(view(), "Tab").defaultPrevented).toBe(false);
    expect(press(view(), "Tab", { shiftKey: true }).defaultPrevented).toBe(
      false,
    );

    const toolbar = host.querySelector('[role="toolbar"]') as HTMLElement;
    expect(toolbar.getAttribute("aria-label")).toBe("Formatting");
    const stops = () =>
      [...toolbar.querySelectorAll("button")].filter((b) => b.tabIndex === 0);
    expect(stops()).toHaveLength(1);
    press(view(), "F10", { altKey: true });
    expect(document.activeElement).toBe(stops()[0]);
    const key = (name: string) =>
      act(() => {
        document.activeElement?.dispatchEvent(
          new KeyboardEvent("keydown", { key: name, bubbles: true }),
        );
      });
    const first = document.activeElement;
    key("ArrowRight");
    expect(document.activeElement).not.toBe(first);
    expect(stops()).toEqual([document.activeElement]);
    key("Home");
    expect(document.activeElement).toBe(first);
    key("End");
    // a list item's text can't be a code block or a quote, so those are skipped
    expect(document.activeElement?.getAttribute("aria-label")).toBe(
      "Numbered list",
    );
    key("Escape");
    expect(document.activeElement).toBe(box());
    expect(button(host, "Bulleted list").getAttribute("aria-pressed")).toBe(
      "true",
    );
    const down = new MouseEvent("mousedown", {
      bubbles: true,
      cancelable: true,
    });
    button(host, "Bold").dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
  });

  it("F-726 UX-84: with no editor used yet, every toolbar button is disabled", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    mounted.push(root);
    act(() => root.render(<RichTextToolbar />));
    const buttons = [...host.querySelectorAll("button")];
    expect(buttons.length).toBeGreaterThan(8);
    expect(buttons.every((b) => b.disabled)).toBe(true);
  });

  it("F-726 UX-81: toolbar buttons make and unmake blocks", () => {
    const { host, view, changes } = mount({ text: "one" });
    const click = (name: string) => act(() => button(host, name).click());
    for (const [name, markdown] of [
      ["Heading 1", "# one"],
      ["Heading 1", "one"],
      ["Bulleted list", "- one"],
      ["Numbered list", "1. one"],
      ["Numbered list", "one"],
      ["Quote", "> one"],
      ["Quote", "one"],
      ["Code block", "```\none\n```"],
      ["Paragraph", "one"],
    ]) {
      cursor(view(), "on");
      click(name as string);
      expect(changes.at(-1), name).toBe(markdown);
    }
  });

  it("F-726 UX-81: the style in use is pressed and not disabled", () => {
    const { host, view } = mount({ text: "- one" });
    cursor(view(), "one");
    for (const name of ["Paragraph", "Bulleted list"]) {
      expect(button(host, name).disabled, name).toBe(false);
      expect(button(host, name).getAttribute("aria-pressed"), name).toBe(
        "true",
      );
    }
  });

  it("F-726 UX-84: a read-only field can be read but not changed", () => {
    const { host, box } = mount({ text: "one", readOnly: true });
    expect(box().getAttribute("contenteditable")).toBe("false");
    expect(box().getAttribute("aria-readonly")).toBe("true");
    expect(box().tabIndex).toBe(0);
    expect(button(host, "Bold").disabled).toBe(true);
  });

  it("F-726 UX-81: an empty field shows its placeholder", () => {
    const { host, box, view } = mount();
    const placeholder = () =>
      host
        .querySelector("[data-placeholder]")
        ?.getAttribute("data-placeholder");
    expect(placeholder()).toBe("Describe FASTQC…");
    expect(box().getAttribute("aria-placeholder")).toBe("Describe FASTQC…");
    type(view(), "a");
    expect(placeholder()).toBeUndefined();
  });

  it("F-726 UX-82: the blocks the site leaves out stay dimmed while edited", () => {
    const { host, view } = mount({
      text: "# T\n\nbadge\n\nbody",
      offSite: 10,
    });
    const dimmed = () =>
      [...host.querySelectorAll(".rt-off-site")].map((e) => e.textContent);
    expect(dimmed()).toEqual(["T", "badge"]);
    cursor(view(), "T");
    type(view(), "!");
    expect(dimmed()).toEqual(["T!", "badge"]);
  });

  it("F-726 QA-31: a script, an onerror and a javascript: link in the source reach no live element", () => {
    const text = [
      '<script>alert("a")</script>',
      '<div onclick="alert(1)">d<img src="x" onerror="alert(2)"></div>',
      "[l](javascript:alert(3)) and <b onmouseover=alert(4)>b</b>",
      '<a href="https://example.com">out</a>',
    ].join("\n\n");
    const { box } = mount({ text });
    expect(box().querySelector("script, iframe")).toBeNull();
    for (const el of box().querySelectorAll("*")) {
      for (const { name } of el.attributes)
        expect(name.startsWith("on"), `${el.tagName} ${name}`).toBe(false);
      expect(el.hasAttribute("href")).toBe(false);
    }
  });

  it("F-726 QA-31: pasted HTML keeps only schema content", () => {
    const { view, changes } = mount();
    paste(
      view(),
      '<h2 style="color:red" onclick="x()">T</h2><script>x()</script><style>p{}</style>' +
        '<p><a href="javascript:x()">bad</a> <a href="https://example.com">good</a> ' +
        '<img src="https://example.com/a.png" alt="i"><span style="font-weight:bold">s</span></p>' +
        '<div data-rt-raw="made-up">gone</div><iframe src="https://example.com"></iframe>',
    );
    const markdown = changes.at(-1) ?? "";
    expect(markdown).toContain("## T");
    expect(markdown).toContain("bad [good](https://example.com) s");
    expect(markdown).not.toMatch(/javascript|x\(\)|<|a\.png|made-up/);
  });

  it("F-726 QA-31: a raw atom copied in the app comes back, and one it never saw doesn't", () => {
    const { view, changes } = mount({ text: "<hr>\n\nafter" });
    act(() =>
      view().dispatch(
        view().state.tr.setSelection(NodeSelection.create(view().state.doc, 0)),
      ),
    );
    const { dom } = view().serializeForClipboard(
      view().state.selection.content(),
    );
    cursor(view(), "after");
    paste(view(), dom.innerHTML);
    expect(changes.at(-1)).toBe("<hr>\n\nafter\n\n<hr>");
    cursor(view(), "after");
    paste(view(), '<div data-rt-raw="nope"></div>');
    expect(changes.at(-1)).toBe("<hr>\n\nafter\n\n<hr>");
  });

  it("F-726 UX-81: pasted text is read as Markdown, except in a code block", () => {
    const first = mount();
    pasteText(first.view(), "**b** and\n\n- c");
    expect(first.changes.at(-1)).toBe("**b** and\n\n- c");
    const code = mount({ text: "```\nx\n```" });
    cursor(code.view(), "x");
    pasteText(code.view(), "**b**");
    expect(code.changes.at(-1)).toBe("```\nx**b**\n```");
  });

  it("F-726 IO-41: an image makes no request", () => {
    const fetched = vi.fn();
    vi.stubGlobal("fetch", fetched);
    const { box, view } = mount({
      text: "![a](https://example.com/a.png)\n\n<img src='https://example.com/b.png'>",
    });
    paste(view(), '<img src="https://example.com/c.png">');
    expect(box().querySelector('img[src^="http"]')).toBeNull();
    expect(box().textContent).toContain("[a]");
    expect(fetched).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("F-726 FI-46: a selected raw block offers Edit in code with its range; definitions show as written", () => {
    const ranges: { start: number; end: number }[] = [];
    const text = "one\n\n<hr>\n\n[r]: https://example.com\n";
    const { box, view } = mount({
      text,
      final: "\n",
      onEditInCode: (range) => ranges.push(range),
    });
    const [rule, definition] = box().querySelectorAll(".rt-raw-block");
    expect(rule?.querySelector("hr")).not.toBeNull();
    expect(definition?.textContent).toContain("[r]: https://example.com");
    const edit = () => rule?.querySelector("button");
    expect(edit()?.hidden).toBe(true);
    cursor(view(), "one");
    type(view(), " more");
    let pos = 0;
    view().state.doc.forEach((node, at) => {
      if (node.attrs.raw === "<hr>") pos = at;
    });
    act(() =>
      view().dispatch(
        view().state.tr.setSelection(
          NodeSelection.create(view().state.doc, pos),
        ),
      ),
    );
    expect(edit()?.hidden).toBe(false);
    act(() => edit()?.click());
    // offsets are those of the text as it is now
    expect(ranges).toEqual([{ start: 10, end: 14 }]);
  });

  it("F-726 UX-84: a link has no href, and Open refuses an unsafe scheme", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const { host, view, changes } = mount({
      text: "[site](https://example.com) word",
    });
    const link = () => view().dom.querySelector("a.rt-link");
    expect(link()?.getAttribute("data-href")).toBe("https://example.com");
    expect(link()?.hasAttribute("href")).toBe(false);

    const input = () =>
      host.querySelector('input[aria-label="URL"]') as HTMLInputElement;
    const setUrl = (value: string) =>
      act(() => {
        Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value",
        )?.set?.call(input(), value);
        input().dispatchEvent(new Event("input", { bubbles: true }));
      });
    const named = (name: string) =>
      [...host.querySelectorAll("button")].find(
        (b) => b.textContent === name,
      ) as HTMLButtonElement;

    // jsdom can't focus inside a popover, so the call is what is checked
    const focused = vi.spyOn(HTMLInputElement.prototype, "focus");
    cursor(view(), "si");
    press(view(), "k", { ctrlKey: true });
    expect(input().value).toBe("https://example.com");
    expect(focused.mock.contexts).toEqual([input()]);
    act(() => named("Open").click());
    expect(open).toHaveBeenCalledWith(
      "https://example.com",
      "_blank",
      "noopener,noreferrer",
    );
    setUrl("javascript:alert(1)");
    expect(named("Open").disabled).toBe(true);
    expect(named("Apply").disabled).toBe(true);
    setUrl("docs/usage.md");
    act(() => named("Apply").click());
    expect(changes.at(-1)).toBe("[site](docs/usage.md) word");
    expect(input()).toBeNull();

    select(view(), "word");
    act(() => button(host, "Link").click());
    setUrl("https://example.org");
    act(() => named("Apply").click());
    expect(changes.at(-1)).toBe(
      "[site](docs/usage.md) [word](https://example.org)",
    );
    cursor(view(), "wo");
    press(view(), "k", { ctrlKey: true });
    act(() => named("Remove").click());
    expect(changes.at(-1)).toBe("[site](docs/usage.md) word");
  });
});

describe("F-726 what Markdown doesn't write, through a change from elsewhere", () => {
  const type = (view: EditorView, text: string) =>
    act(() => view.dispatch(view.state.tr.insertText(text)));

  it.each(["mine\n", "Intro.\n\nmine\n"])(
    "F-726 UX-85: a typed space stays (%j)",
    (before) => {
      const { view, render, changes } = mount({ text: before, final: "\n" });
      cursor(view());
      type(view(), " ");
      render({ text: `Uno.\n\n${before}` });
      type(view(), "more");
      expect(changes.at(-1)).toBe(
        `Uno.\n\n${before.replace("mine", "mine more")}`,
      );
    },
  );

  it("F-726 UX-85: an empty new paragraph stays", () => {
    const { view, render, changes } = mount({
      text: "mine\n\nlast\n",
      final: "\n",
    });
    cursor(view(), "mine");
    press(view(), "Enter");
    render({ text: "mine\n\nlast, and more\n" });
    type(view(), "new");
    expect(changes.at(-1)).toBe("mine\n\nnew\n\nlast, and more\n");
  });
});

describe("F-726 a text from elsewhere in an empty field", () => {
  it.each(["line", "blocks", "plain"] as const)(
    "F-726 UX-85: a %s field takes it with no empty paragraph before it",
    (format) => {
      for (const focused of [false, true]) {
        const { box, render } = mount({ format, text: "" });
        if (!focused) act(() => box().blur());
        render({ text: "Written elsewhere." });
        expect(box().querySelectorAll("p")).toHaveLength(1);
        expect(box().textContent).toBe("Written elsewhere.");
      }
    },
  );
});
