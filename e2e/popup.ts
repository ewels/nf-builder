// Helpers for the edit popup end-to-end tests (F-303, F-304): the dialog, opening it, filling its Configure form, and
// the Code tab's editor.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { REPO_ROOT } from "../scripts/check-common.ts";
import { node } from "./canvas.ts";
import { clickCode } from "./code-view.ts";

/** The fixture the Configure tests start from: a typed entry workflow that calls a described local process. */
export const CONFIGURE_START = join(
  REPO_ROOT,
  "tools/oracle/cases/f303-configure-start",
);
export const CONFIGURE_TYPED = join(
  REPO_ROOT,
  "tools/oracle/cases/f303-configure-typed",
);
/** The call's node in both fixtures (`greet = GREET('world')`, ADR 0036). */
export const GREET_NODE = "main.nf#/greet";

export const popup = (page: Page): Locator =>
  page.getByRole("dialog", { name: /^Edit process / });

/** Double-clicks a node's title bar. */
export async function openPopupByDoubleClick(
  page: Page,
  id: string,
): Promise<void> {
  await node(page, id).locator(".canvas-node-title").first().dblclick();
}

/** Adds an input row at the end of the Inputs section and fills it. */
export async function addInput(
  page: Page,
  input: { name: string; type: string; nullable: boolean },
): Promise<void> {
  const dialog = popup(page);
  await dialog.getByRole("button", { name: "Add input", exact: true }).click();
  const rows = dialog.locator('[data-field^="inputs."][data-field$=".name"]');
  const last = (await rows.count()) - 1;
  await dialog.locator(`[data-field="inputs.${last}.name"]`).fill(input.name);
  await dialog.locator(`[data-field="inputs.${last}.type"]`).fill(input.type);
  if (input.nullable)
    await dialog
      .locator(`[data-field="inputs.${last}.type"]`)
      .locator("xpath=ancestor::li[1]")
      .getByLabel("Optional")
      .check();
}

/** Searches the directive list for `query` and picks the option named `name`. */
export async function addDirective(
  page: Page,
  query: string,
  name: string,
): Promise<void> {
  const dialog = popup(page);
  await dialog
    .getByRole("button", { name: "Add directive", exact: true })
    .click();
  await dialog.getByRole("combobox", { name: "Add a directive" }).fill(query);
  await dialog
    .getByRole("option")
    .filter({
      has: page.locator(".directive-name", {
        hasText: new RegExp(`^${name}(added)?$`),
      }),
    })
    .click();
}

/** The names of the options the directive list shows now. */
export const directiveNames = (page: Page): Promise<string[]> =>
  popup(page).locator('[role="option"] .directive-name').allTextContents();

/** The fixture the Code tab's edit ends in (F-304): GREET with a new description, `cpus 2` and a comment. */
export const CODE_EDITED = join(
  REPO_ROOT,
  "tools/oracle/cases/f304-code-edited",
);
/** A typed process laid out irregularly, called as `counted` in the entry workflow. */
export const FORMAT_START = join(
  REPO_ROOT,
  "tools/oracle/cases/f304-format-start",
);
export const COUNTED_NODE = "main.nf#/counted";

/** The declaration in a module file's text: from its doc comment to its closing brace. */
export const declarationOf = (text: string): string =>
  text.slice(text.indexOf("/**"), text.lastIndexOf("}") + 1);

/** The process `COUNT` of the formatter's golden for the format fixture (the printed form `nextflow lint -format` gives). */
export const formattedSlice = (): string =>
  declarationOf(
    readFileSync(
      join(
        REPO_ROOT,
        "packages/lang-2610/test/printer/formatted/f304-format.nf",
      ),
      "utf8",
    ),
  );

/** Switches to the Code tab and waits for the editor. */
export async function openCodeTab(page: Page): Promise<void> {
  const dialog = popup(page);
  await dialog.getByRole("tab", { name: "Code" }).click();
  await expect(dialog.locator(".monaco-editor")).toBeVisible();
}

/** The editor's text, from its rendered lines in order (Monaco draws spaces as no-break spaces). */
export async function codeText(page: Page): Promise<string> {
  return popup(page)
    .locator(".monaco-editor .view-lines .view-line")
    .evaluateAll((els) =>
      (els as HTMLElement[])
        .sort((a, b) => parseFloat(a.style.top) - parseFloat(b.style.top))
        .map((el) => (el.textContent ?? "").replace(/\u00a0/g, " "))
        .join("\n"),
    );
}

/** Replaces the whole text of the editor with `text`, pasted so Monaco doesn't auto-indent or close brackets. */
export async function typeInPopupEditor(
  page: Page,
  text: string,
): Promise<void> {
  await clickCode(popup(page));
  await page.keyboard.press("ControlOrMeta+a");
  await page.evaluate((pasted) => {
    const data = new DataTransfer();
    data.setData("text/plain", pasted);
    document.activeElement?.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData: data,
        bubbles: true,
        cancelable: true,
      }),
    );
  }, text);
}

/** The page point at the centre of the first whole word `word` in the editor's drawn lines (Monaco's tokens don't always split at it). */
export async function wordPoint(
  editor: Locator,
  word: string,
): Promise<{ x: number; y: number }> {
  const point = await editor.locator(".view-lines").evaluate((el, w) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = (n.textContent ?? "").replace(/\u00a0/g, " ");
      const m = new RegExp(`\\b${w}\\b`).exec(text);
      if (!m) continue;
      const r = document.createRange();
      r.setStart(n, m.index);
      r.setEnd(n, m.index + w.length);
      const b = r.getBoundingClientRect();
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    }
    return null;
  }, word);
  if (point === null) throw new Error(`no ${word} in the editor`);
  return point;
}

/** Moves the mouse over `word` in the editor and returns the hover widget. */
export async function hoverWord(
  page: Page,
  editor: Locator,
  word: string,
): Promise<Locator> {
  const { x, y } = await wordPoint(editor, word);
  await page.mouse.move(0, 0);
  await page.mouse.move(x - 4, y);
  await page.mouse.move(x, y);
  return editor.locator(".monaco-hover:not(.hidden)").first();
}
