import { describe, expect, it } from "vitest";
import { type PageKeyEvent, pageKeyAction } from "../src/shell/page-keys";

const press = (over: Partial<PageKeyEvent>): PageKeyEvent => ({
  key: "f",
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  repeat: false,
  isComposing: false,
  defaultPrevented: false,
  target: null,
  ...over,
});
const context = { readOnly: false };
const target = (match: string): EventTarget =>
  ({
    closest: (selector: string) => (selector.includes(match) ? {} : null),
  }) as unknown as EventTarget;

describe("F-701 page keys", () => {
  it("F-701 UX-70: / F L; none in fields, Monaco, dialogs, with modifiers or on repeat; L inert read-only", () => {
    expect(pageKeyAction(press({ key: "/" }), context)).toBe("search");
    expect(pageKeyAction(press({ key: "f" }), context)).toBe("fit");
    expect(pageKeyAction(press({ key: "F" }), context)).toBe("fit");
    expect(pageKeyAction(press({ key: "l" }), context)).toBe("layout");
    expect(pageKeyAction(press({ key: "x" }), context)).toBeNull();
    for (const over of [
      { target: target("input") },
      { target: target("textarea") },
      { target: target(".code-editor-host") },
      { target: target("dialog") },
      { ctrlKey: true },
      { metaKey: true },
      { altKey: true },
      { shiftKey: true },
      { repeat: true },
      { isComposing: true },
      { defaultPrevented: true },
    ])
      expect(pageKeyAction(press(over), context)).toBeNull();
    // a layout that types "/" with Shift still gets the search key
    expect(pageKeyAction(press({ key: "/", shiftKey: true }), context)).toBe(
      "search",
    );
    // read-only: layout is inert, fit and search are not
    const readOnly = { readOnly: true };
    expect(pageKeyAction(press({ key: "l" }), readOnly)).toBeNull();
    expect(pageKeyAction(press({ key: "f" }), readOnly)).toBe("fit");
    expect(pageKeyAction(press({ key: "/" }), readOnly)).toBe("search");
  });
});
