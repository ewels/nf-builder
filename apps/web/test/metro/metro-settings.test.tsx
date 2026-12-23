// @vitest-environment jsdom
// The Map settings strip and its line popover (F-723, FI-55).
import {
  LINE_COLOURS,
  type MetroFile,
  type MetroFileLine,
} from "@nf-builder/engine";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LINE_COLOUR_NAMES } from "../../src/metro/line-colours";
import {
  type MetroSettingsChange,
  MetroSettingsView,
} from "../../src/metro/metro-settings";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const FILE: MetroFile = {
  waiting: [],
  title: "pipe",
  style: "nfcore",
  legend: "bottom",
  stations: [
    { id: "a", label: "A", section: null },
    { id: "b", label: "B", section: null },
  ],
  lines: [
    {
      id: "main",
      name: "Main",
      automatic: true,
      colour: "#4f7cff",
      path: [1, 0],
    },
    {
      id: "l2",
      name: "QC",
      automatic: false,
      colour: "#AB1234",
      path: [1, 0],
    },
  ],
};

interface Props {
  readonly file?: MetroFile;
  readonly disabledReason?: string | null;
  readonly refusal?: string | null;
}

function Harness({
  onChange,
  ...props
}: Props & {
  readonly onChange: (change: MetroSettingsChange) => Promise<string | null>;
}) {
  const [open, setOpen] = useState(true);
  return (
    <MetroSettingsView
      file={props.file ?? FILE}
      disabledReason={props.disabledReason ?? null}
      open={open}
      onOpenChange={setOpen}
      onChange={onChange}
    />
  );
}

async function show(props: Props = {}) {
  const onChange = vi.fn(
    async (_change: MetroSettingsChange) => props.refusal ?? null,
  );
  await act(async () =>
    root.render(<Harness {...props} onChange={onChange} />),
  );
  return onChange;
}

const title = () => host.querySelector("input") as HTMLInputElement;
const type = (input: HTMLInputElement, value: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
const key = (element: Element, name: string) =>
  act(async () => {
    element.dispatchEvent(
      new KeyboardEvent("keydown", { key: name, bubbles: true }),
    );
  });
const blur = (element: Element) =>
  act(async () => {
    element.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  });
const buttons = () => [...host.querySelectorAll("button")];
const button = (name: string) =>
  buttons().find((b) => b.textContent?.trim() === name) as HTMLButtonElement;
const line = (name: string) =>
  host.querySelector(
    `.metro-lines button[data-line="${name}"]`,
  ) as HTMLButtonElement;
const popover = () => host.querySelector<HTMLElement>('[role="dialog"]');
const radios = () => [
  ...(popover() as HTMLElement).querySelectorAll<HTMLInputElement>(
    'input[type="radio"]',
  ),
];
const nameOf = (radio: HTMLInputElement) =>
  radio.closest("label")?.textContent?.trim();
const click = (element: HTMLElement) => act(async () => element.click());

describe("F-723 map settings", () => {
  it("F-723 FI-55: every line colour has a name, and every line's colour is said with it", async () => {
    expect(Object.keys(LINE_COLOUR_NAMES)).toEqual([...LINE_COLOURS]);
    expect(LINE_COLOUR_NAMES).toEqual({
      "#4f7cff": "Blue",
      "#d95f02": "Orange",
      "#1b9e77": "Green",
      "#e7298a": "Pink",
      "#7570b3": "Purple",
      "#a6761d": "Brown",
      "#00838f": "Teal",
      "#d1495b": "Red",
    });
    await show();
    expect(line("main").textContent).toBe("MainBlue");
    expect(line("l2").textContent).toBe("QCcustom colour");
    expect(line("main").getAttribute("aria-haspopup")).toBe("dialog");
    expect(host.querySelector("section")?.getAttribute("aria-label")).toBe(
      "Map settings",
    );
  });

  it("F-723 FI-55: the title is sent on Enter or blur, once, Escape reverts, and an empty one is refused", async () => {
    const onChange = await show();
    expect(title().value).toBe("pipe");
    await blur(title());
    expect(onChange).not.toHaveBeenCalled();
    await type(title(), "other");
    await key(title(), "Escape");
    expect(title().value).toBe("pipe");
    await type(title(), "  ");
    await key(title(), "Enter");
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(
      "Enter a title.",
    );
    expect(onChange).not.toHaveBeenCalled();
    await type(title(), " New name ");
    await key(title(), "Enter");
    await blur(title());
    expect(onChange.mock.calls).toEqual([[{ title: "New name" }]]);
  });

  it("F-723 FI-55: a refusal shows in the strip", async () => {
    await show({ refusal: "Nothing was changed." });
    await type(title(), "x");
    await key(title(), "Enter");
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(
      "Nothing was changed.",
    );
  });

  it("F-723 step 1 FI-50: style and legend are sent as they are chosen", async () => {
    const onChange = await show();
    const select = (name: string) =>
      host.querySelector(
        `[role="combobox"][aria-label="${name}"]`,
      ) as HTMLButtonElement;
    const choose = async (name: string, option: string) => {
      await click(select(name));
      await click(
        [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
          (o) => o.textContent === option,
        ) as HTMLElement,
      );
    };
    await choose("Style", "Seqera");
    await choose("Legend", "Hidden");
    expect(onChange.mock.calls).toEqual([
      [{ style: "seqera" }],
      [{ legend: "none" }],
    ]);
    const help = select("Legend").getAttribute("aria-describedby") as string;
    expect(document.getElementById(help)?.textContent).toBe(
      "A corner legend moves below the map when it would cover it.",
    );
  });

  it("F-723 FI-55: the popover sends name and colour together on Apply, nothing before; Cancel and Escape discard and return the focus", async () => {
    const onChange = await show();
    await click(line("main"));
    expect(popover()?.getAttribute("aria-label")).toBe("Line Main");
    const name = popover()?.querySelector("input") as HTMLInputElement;
    expect(document.activeElement).toBe(name);
    expect(popover()?.textContent).toContain(
      "Leave it empty for the automatic name.",
    );
    expect(radios().map(nameOf)).toEqual(Object.values(LINE_COLOUR_NAMES));
    await type(name, "Reads");
    await click(radios()[3] as HTMLInputElement);
    expect(onChange).not.toHaveBeenCalled();
    await click(button("Cancel"));
    expect(popover()).toBeNull();
    expect(document.activeElement).toBe(line("main"));
    await click(line("main"));
    await key(popover() as HTMLElement, "Escape");
    expect(popover()).toBeNull();
    expect(onChange).not.toHaveBeenCalled();

    await click(line("main"));
    await type(popover()?.querySelector("input") as HTMLInputElement, "Reads");
    await click(radios()[3] as HTMLInputElement);
    await click(button("Apply"));
    expect(onChange.mock.calls).toEqual([
      [{ line: { id: "main", name: "Reads", colour: "#e7298a" } }],
    ]);
    expect(popover()).toBeNull();
    expect(document.activeElement).toBe(line("main"));
  });

  it("F-723 FI-55: Apply with no difference sends nothing, and a colour outside the palette shows as current but can't be chosen again", async () => {
    const onChange = await show();
    await click(line("l2"));
    const custom = radios()[0] as HTMLInputElement;
    expect(nameOf(custom)).toBe("Custom (#AB1234)");
    expect([custom.checked, custom.disabled]).toEqual([true, true]);
    expect(radios()).toHaveLength(9);
    await click(button("Apply"));
    expect(onChange).not.toHaveBeenCalled();
    await click(line("l2"));
    await type(popover()?.querySelector("input") as HTMLInputElement, "");
    await click(button("Apply"));
    expect(onChange.mock.calls).toEqual([[{ line: { id: "l2", name: "" } }]]);
  });

  it("F-723 FI-55: a press outside discards", async () => {
    const onChange = await show();
    await click(line("l2"));
    await act(async () => {
      document.body.dispatchEvent(
        new MouseEvent("pointerdown", { bubbles: true }),
      );
    });
    expect(popover()).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("F-723 step 5 FI-55: with a reason everything is disabled and the reason is said", async () => {
    const reason = "Edited by hand. Regenerate the map to change its settings.";
    await show({ disabledReason: reason });
    expect(host.textContent).toContain(reason);
    expect(title().disabled).toBe(true);
    for (const b of host.querySelectorAll<HTMLButtonElement>(
      '[role="combobox"], .metro-lines button',
    ))
      expect(b.disabled).toBe(true);
    expect(button("Hide").disabled).toBe(false);
    const described = title().getAttribute("aria-describedby") as string;
    expect(document.getElementById(described)?.textContent).toBe(reason);
  });

  it("F-723 FI-55: Hide leaves the heading row and Show brings the settings back; no edges, no line grid", async () => {
    await show();
    const hide = button("Hide");
    expect(hide.getAttribute("aria-expanded")).toBe("true");
    const ids = (hide.getAttribute("aria-controls") as string).split(" ");
    for (const id of ids) expect(document.getElementById(id)).not.toBeNull();
    await click(hide);
    expect(host.querySelector("h3")?.textContent).toBe("Map settings");
    expect(host.querySelector("input")).toBeNull();
    expect(button("Show").getAttribute("aria-expanded")).toBe("false");
    await click(button("Show"));
    expect(title()).not.toBeNull();
    await act(async () => root.unmount());
    root = createRoot(host);
    await show({ file: { ...FILE, lines: [] } });
    expect(host.querySelector(".metro-lines")).toBeNull();
  });

  it.each([
    ["id", { id: "l3" }, "toggle"],
    ["name", { name: "Quality" }, "l2"],
    ["colour", { colour: "#d95f02" }, "l2"],
    ["last station", { path: [0] }, "l2"],
  ])(
    "F-723 FI-55: an open popover closes when its line's %s changes underneath",
    async (_what, change, focus) => {
      await show();
      await click(line("l2"));
      const [main, l2] = FILE.lines as [MetroFileLine, MetroFileLine];
      // another object with the same line leaves it open
      await show({ file: { ...FILE, lines: [main, { ...l2 }] } });
      expect(popover()).not.toBeNull();
      await show({
        file: { ...FILE, lines: [main, { ...l2, ...change }] },
      });
      expect(popover()).toBeNull();
      expect(document.activeElement).toBe(
        focus === "toggle" ? button("Hide") : line(focus),
      );
      await show();
      expect(popover()).toBeNull();
    },
  );

  it("F-723 FI-55: text typed after Enter stays when the sent title arrives", async () => {
    const onChange = await show();
    await type(title(), "new");
    await key(title(), "Enter");
    await type(title(), "newer");
    const later = await show({ file: { ...FILE, title: "new" } });
    expect(title().value).toBe("newer");
    await type(title(), "newest");
    await key(title(), "Enter");
    await show({ file: { ...FILE, title: "newest" } });
    expect(title().value).toBe("newest");
    await show({ file: { ...FILE, title: "undone" } });
    expect(title().value).toBe("undone");
    expect(onChange.mock.calls).toEqual([[{ title: "new" }]]);
    expect(later.mock.calls).toEqual([[{ title: "newest" }]]);
  });

  it("F-723 FI-55: the title's error stays with the field until it is typed in or reverted", async () => {
    await show();
    const error = () => {
      const ids = title().getAttribute("aria-describedby")?.split(" ") ?? [];
      return ids
        .map((id) => document.getElementById(id))
        .find((el) => el?.textContent === "Enter a title.");
    };
    const empty = async () => {
      await type(title(), "");
      await key(title(), "Enter");
      expect(error()).toBeDefined();
      expect(title().getAttribute("aria-invalid")).toBe("true");
    };
    expect(title().getAttribute("aria-invalid")).toBeNull();
    await empty();
    await blur(title());
    await click(
      host.querySelector(
        '[role="combobox"][aria-label="Style"]',
      ) as HTMLButtonElement,
    );
    await click(
      [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
        (o) => o.textContent === "Seqera",
      ) as HTMLElement,
    );
    expect(error()).toBeDefined();
    expect(title().value).toBe("");
    await type(title(), "p");
    expect(error()).toBeUndefined();
    expect(title().getAttribute("aria-invalid")).toBeNull();
    await empty();
    await key(title(), "Escape");
    expect(error()).toBeUndefined();
    expect(title().value).toBe("pipe");
  });
});
