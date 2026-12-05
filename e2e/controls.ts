// Helpers for the shared controls (F-707): a Select is a combobox button with a listbox (aria-controls), a Listbox is
// the list itself, a Segmented is a radio group. Tests reach them through these, so they don't depend on the markup.
import { expect, type Locator } from "@playwright/test";

export type OptionChoice = string | { value: string } | { label: string };

const attr = (value: string): string => JSON.stringify(value);
const escapeRegExp = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The listbox a Select trigger controls, or the Listbox itself. */
async function listOf(control: Locator): Promise<Locator> {
  if ((await control.getAttribute("role")) === "listbox") return control;
  const id = await control.getAttribute("aria-controls");
  if (id === null) throw new Error("the control has no aria-controls");
  return control.page().locator(`[id=${attr(id)}]`);
}

function optionIn(list: Locator, option: OptionChoice): Locator {
  if (typeof option === "string")
    return list.locator(`[role="option"][data-value=${attr(option)}]`);
  if ("value" in option)
    return list.locator(`[role="option"][data-value=${attr(option.value)}]`);
  return list.locator('[role="option"]').filter({
    has: list.page().locator(".option-label", {
      hasText: new RegExp(`^${escapeRegExp(option.label)}$`),
    }),
  });
}

/** Chooses an option of a Select (click, then the option) or of a Listbox (click the option). */
export async function chooseOption(
  control: Locator,
  option: OptionChoice,
): Promise<void> {
  const list = await listOf(control);
  if ((await control.getAttribute("role")) === "listbox") {
    await optionIn(list, option).click();
    return;
  }
  if ((await control.getAttribute("aria-expanded")) !== "true")
    await control.click();
  await expect(list).toBeVisible();
  await optionIn(list, option).click();
  // the list is unnamed again once closed, so the caller's label locator finds the trigger alone
  await expect(list).toBeHidden();
}

/** The value of a Select (its `data-value`) or the selected option of a Listbox. */
export async function selectedValue(control: Locator): Promise<string> {
  if ((await control.getAttribute("role")) === "listbox") {
    const chosen = control.locator('[role="option"][aria-selected="true"]');
    return (await chosen.getAttribute("data-value")) ?? "";
  }
  return (await control.getAttribute("data-value")) ?? "";
}

export async function expectSelected(
  control: Locator,
  value: string,
): Promise<void> {
  await expect.poll(() => selectedValue(control)).toBe(value);
}

/** The option values of a Select, in order; the options are mounted while it is closed. */
export async function selectOptions(control: Locator): Promise<string[]> {
  const list = await listOf(control);
  return list
    .locator('[role="option"]')
    .evaluateAll((els) => els.map((el) => el.getAttribute("data-value") ?? ""));
}

/** Clicks the segment `name` of a segmented control and waits for it to be checked. */
export async function chooseSegment(
  group: Locator,
  name: string,
): Promise<void> {
  const segment = group.getByRole("radio", { name, exact: true });
  await segment.click();
  await expect(segment).toBeChecked();
}
