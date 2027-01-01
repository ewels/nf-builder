// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RegenerateDialog } from "../src/metro/regenerate-dialog";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const flush = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
const button = (name: string) =>
  [...host.querySelectorAll("button")].find((b) =>
    b.textContent?.startsWith(name),
  );

let keys = 0;
const HEADER = "%% Built by nf-builder from the entry workflow.";
/** A map nf-builder made. */
const made = (body: string) => `${HEADER}\n${body}`;

async function show(
  generated: string | null = "new\n",
  current = made("mine\n"),
  svg: "none" | "own" | "foreign" = "none",
) {
  const props = {
    preview: async () => ({
      revision: 1,
      current,
      generated,
      stations: 2,
      title: null,
      svg,
    }),
    onRegenerate: vi.fn(async () => undefined),
    onClose: vi.fn(),
  };
  // a new dialog each time: it reads its preview once
  await act(async () =>
    root.render(<RegenerateDialog key={keys++} {...props} />),
  );
  await flush();
  return props;
}

describe("F-607 Build from workflow dialog", () => {
  it("F-712 step 4 F-607 FI-52: shows a unified diff with assets/metro_map.mmd above it; Replace map calls onRegenerate; Cancel changes nothing", async () => {
    const props = await show();
    const diff = host.querySelector("[data-testid=metro-diff]");
    expect(diff?.querySelector(".unified-diff-path")?.textContent).toBe(
      "assets/metro_map.mmd",
    );
    expect(
      [...(diff?.querySelectorAll(".diff-del .text") ?? [])].map(
        (el) => el.textContent,
      ),
    ).toContain("mine");
    expect(diff?.querySelector(".diff-add .text")?.textContent).toBe("new");
    await act(async () => button("Cancel")?.click());
    expect(props.onRegenerate).not.toHaveBeenCalled();
    const again = await show();
    await act(async () => button("Replace map")?.click());
    await flush();
    expect(again.onRegenerate).toHaveBeenCalledOnce();
    expect(again.onClose).toHaveBeenCalled();
  });

  it("F-607 FI-52: a map that is already current can't be built again", async () => {
    await show(made("mine\n"));
    expect(host.textContent).toContain("already what the workflow gives");
    expect((button("Replace map") as HTMLButtonElement).disabled).toBe(true);
  });

  it("F-720 FI-52 F-727: the first paragraph says what building replaces: a built or a foreign map", async () => {
    const lead = () => host.querySelector(".dialog-body > p")?.textContent;
    await show("new\n", made("mine\n"));
    expect(lead()).toBe(
      "Builds assets/metro_map.mmd again from the entry workflow. It replaces your map, positions and hand edits included. The title, style, legend, line names and colours and the ignored processes are kept. Undo brings your map back. Nothing changes until you confirm.",
    );
    await show("new\n", "mine\n");
    expect(lead()).toBe(
      "nf-builder didn't make assets/metro_map.mmd. This replaces it with a map built from the entry workflow. One undo brings your map back. Nothing changes until you confirm.",
    );
  });
});

describe("F-724 replacing an imported map", () => {
  const title = () => host.querySelector("h2")?.textContent;
  const box = () =>
    host.querySelector<HTMLInputElement>('input[type="checkbox"]');
  const SAVES =
    "nf-builder then saves its drawing as docs/images/metro_map.svg. Undo doesn't take that back.";

  it("F-724 step 3 FI-52: the title, Replace map, and the box for the user's SVG, unticked at first", async () => {
    const props = await show("new\n", "mine\n", "foreign");
    expect(title()).toBe("Build from workflow");
    expect(box()?.checked).toBe(false);
    expect(box()?.closest("label")?.textContent).toBe(
      "Also replace docs/images/metro_map.svg",
    );
    const help = box()?.getAttribute("aria-describedby") as string;
    expect(document.getElementById(help)?.textContent).toBe(
      "nf-builder didn't make this picture. If you leave it, the README keeps showing it. One undo brings it back.",
    );
    expect(host.textContent).not.toContain(SAVES);
    await act(async () => button("Replace map")?.click());
    await flush();
    expect(props.onRegenerate).toHaveBeenCalledWith({
      replaceSvg: false,
      replacing: true,
    });
    const ticked = await show("new\n", "mine\n", "foreign");
    await act(async () => box()?.click());
    await act(async () => button("Replace map")?.click());
    await flush();
    expect(ticked.onRegenerate).toHaveBeenCalledWith({
      replaceSvg: true,
      replacing: true,
    });
  });

  it("F-724 step 3 FI-54: with no SVG, or nf-builder's own, there is no box and the dialog says the drawing is saved", async () => {
    for (const svg of ["none", "own"] as const) {
      await show("new\n", "mine\n", svg);
      expect(box()).toBeNull();
      expect(host.textContent).toContain(SAVES);
    }
    const props = await show();
    expect(title()).toBe("Build from workflow");
    expect(host.textContent).not.toContain(SAVES);
    await act(async () => button("Replace map")?.click());
    expect(props.onRegenerate).toHaveBeenCalledWith({
      replaceSvg: false,
      replacing: false,
    });
  });

  it("F-724: with no entry workflow it says so and the button is off; a refusal shows as an alert", async () => {
    await show(null, "mine\n");
    expect(host.textContent).toContain(
      "The project has no entry workflow to draw.",
    );
    expect(host.textContent).not.toContain("already what the workflow gives");
    expect((button("Replace map") as HTMLButtonElement).disabled).toBe(true);
    const props = await show("new\n", "mine\n");
    props.onRegenerate.mockRejectedValueOnce(new Error("Nothing was changed."));
    await act(async () => button("Replace map")?.click());
    await flush();
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(
      "Nothing was changed.",
    );
  });
});
