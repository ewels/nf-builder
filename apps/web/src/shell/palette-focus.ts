import { flushSync } from "react-dom";
import { leftViewStore } from "./left-view";

const SEARCH = 'input[aria-label="Search components"]';

/** Shows Components, then focuses and selects the palette search; false when there is no search (read-only has none). */
export function focusPaletteSearch(): boolean {
  // the search is in the Components view; the Files view hides it
  flushSync(() => leftViewStore.getState().setView("components"));
  const input = document.querySelector<HTMLInputElement>(SEARCH);
  if (input === null) return false;
  input.focus();
  input.select();
  return true;
}
