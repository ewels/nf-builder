// F-726, FI-46: Markdown the editor can't represent, shown as one atom through the sanitising renderer (QA-31, IO-41).
import type { Node } from "prosemirror-model";
import type { NodeView } from "prosemirror-view";
import { renderMarkdown } from "../markdown/render-markdown";

export interface RawViewOptions {
  /** The Markdown file, which relative links resolve against. */
  readonly path: string;
  /** The file's reference definitions, without which `[a][b]` reads as text. */
  readonly defs: () => string;
  /** Opens the code at the block at `pos`. */
  readonly editInCode?: ((pos: number) => void) | undefined;
}

/** The source rendered, or `null` when that shows nothing, as for a definition or a comment. */
function rendered(
  raw: string,
  { path, defs }: RawViewOptions,
): DocumentFragment | null {
  // front matter would render as a rule and a heading
  if (/^---\n[\s\S]*\n---$/.test(raw)) return null;
  const fragment = renderMarkdown(`${raw}\n\n${defs()}`, { path });
  if (
    !fragment.textContent?.trim() &&
    !fragment.querySelector("img, hr, br, input, table")
  )
    return null;
  // nothing in here opens or takes the focus while editing (UX-84)
  for (const element of fragment.querySelectorAll("a, [data-path], summary")) {
    const href =
      element.getAttribute("href") ?? element.getAttribute("data-path");
    if (href !== null) element.setAttribute("data-href", href);
    for (const name of ["href", "target", "data-path", "role"])
      element.removeAttribute(name);
    element.setAttribute("tabindex", "-1");
  }
  for (const hint of fragment.querySelectorAll(".visually-hidden"))
    hint.remove();
  return fragment;
}

export function rawView(
  node: Node,
  getPos: () => number | undefined,
  options: RawViewOptions,
): NodeView {
  const inline = node.isInline;
  const raw = node.attrs.raw as string;
  const dom = document.createElement(inline ? "span" : "div");
  dom.className = inline ? "rt-raw rt-raw-inline" : "rt-raw rt-raw-block";
  dom.contentEditable = "false";

  const fragment = rendered(raw, options);
  if (fragment === null) {
    for (const line of raw.split("\n")) {
      const source = document.createElement("span");
      source.className = "rt-raw-source";
      source.textContent = line;
      dom.append(source);
    }
  } else {
    const only = fragment.firstElementChild;
    // inline source renders as a paragraph, which an atom in a line can't hold
    if (inline && only?.tagName === "P" && !only.nextElementSibling)
      dom.append(...only.childNodes);
    else dom.append(fragment);
  }

  let button: HTMLButtonElement | undefined;
  const { editInCode } = options;
  if (!inline && editInCode) {
    button = document.createElement("button");
    button.type = "button";
    button.className = "btn btn-sm rt-raw-edit";
    button.textContent = "Edit in code";
    button.hidden = true;
    button.addEventListener("click", () => {
      const pos = getPos();
      if (pos !== undefined) editInCode(pos);
    });
    dom.append(button);
  }

  return {
    dom,
    selectNode: () => {
      dom.classList.add("ProseMirror-selectednode");
      if (button) button.hidden = false;
    },
    deselectNode: () => {
      dom.classList.remove("ProseMirror-selectednode");
      if (button) button.hidden = true;
    },
    stopEvent: (event) => button !== undefined && event.target === button,
    ignoreMutation: () => true,
  };
}
