// When an effect may move the focus, and what a held key may do (WCAG 2.4.3, 3.2): shared by the GitHub page's forms.
import type { KeyboardEvent } from "react";

/** The user is typing somewhere, the diff's editors included: nothing takes the focus from there. */
export const inField = (el: Element | null): boolean =>
  el?.matches(
    "input, textarea, select, [contenteditable=true], [role=textbox]",
  ) === true;

/** A held Enter repeats its keydown, and each would click or submit again. Other keys repeat as usual. */
export const ignoreRepeat = (event: KeyboardEvent): void => {
  if (event.repeat && event.key === "Enter") event.preventDefault();
};
