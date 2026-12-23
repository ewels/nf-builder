import { expect, type Locator } from "@playwright/test";

/** Focuses the control as a keyboard user does: a script's focus after a mouse click isn't `:focus-visible`. */
export async function keyboardFocus(control: Locator): Promise<void> {
  await control.focus();
  await control.page().keyboard.press("Shift+Tab");
  await control.page().keyboard.press("Tab");
  await expect(control).toBeFocused();
}
