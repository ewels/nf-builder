// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { ACTION_ICON_NAMES, ActionIcon } from "../src/ui/action-icons";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

describe("F-713 action icons", () => {
  it("F-713 QA-12: every named icon is a decorative 16 px svg with a shape", () => {
    expect([...ACTION_ICON_NAMES].sort()).toEqual(
      [
        "download",
        "undo",
        "redo",
        "moon",
        "more",
        "search",
        "plus",
        "minus",
        "edit",
        "code",
        "open",
        "copy",
        "layout",
        "trash",
        "paste",
        "fit",
        "connect",
        "chain",
        "disconnect",
        "lock",
        "sync",
        "github",
        "paragraph",
        "heading1",
        "heading2",
        "heading3",
        "bold",
        "italic",
        "link",
        "bulletList",
        "orderedList",
        "quote",
        "codeBlock",
      ].sort(),
    );
    for (const name of ACTION_ICON_NAMES) {
      const host = document.createElement("div");
      act(() => createRoot(host).render(<ActionIcon name={name} />));
      const svg = host.querySelector("svg");
      expect(svg?.getAttribute("viewBox"), name).toBe("0 0 16 16");
      expect(svg?.getAttribute("aria-hidden"), name).toBe("true");
      expect(svg?.querySelector("path, circle, rect"), name).not.toBeNull();
    }
  });
});
