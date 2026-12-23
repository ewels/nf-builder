# 0139. Keep tooltips inside the window and close them when the pointer leaves

- Status: Accepted (agent)
- Date: 2026-12-23

## Context

The shared tooltip (ADR 0071) always opened on the side its button asked for. The header's Undo and Redo ask for the top, so 26.5 px of their 28 px high tooltips were above the window. The Theme tooltip ran 1.7 px past the right edge.

ADR 0071 also shows a tooltip "at once on focus", and the component kept it while the focus stayed. A mouse click focuses the button, so after a click on Undo the tooltip stayed when the pointer left. UX-21 says "at once on keyboard focus".

## Decision

This amends ADR 0071's Tooltips point.

- A tooltip asked for above its button opens below when it doesn't fit above and does fit below. One asked for below stays there: callers ask for it where above is covered or cut off. Both move sideways to stay 4 px inside the window.
- Rail tooltips keep their place at the right of the rail.
- Only a visible focus (`:focus-visible`) opens a tooltip. A focus from a mouse click, or one given back by script after a mouse action, doesn't.
- When the pointer leaves the button and the tooltip, the tooltip closes. It stays only if the keyboard brought the focus there before the pointer came (WCAG 1.4.13).

## Consequences

- A caller doesn't have to choose a side that fits the window. Only the window is measured, not a list that scrolls and cuts the tooltip off.
- End-to-end tests of a tooltip on focus press a key first, as script focus after a mouse click isn't visible focus.
- The place is worked out when the tooltip opens or its text changes, not while the window is resized.
- `apps/web/test/tooltip-placement.test.ts`, `apps/web/test/tooltip.test.tsx` and an end-to-end test of the header's buttons in light and dark check it.

## Alternatives

- `tooltipSide="bottom"` on Undo and Redo: fixes two buttons, and not the right edge or the next caller.
- `useAnchoredPopup`: made for lists. It closes on scrolling and an outside press, and sets a maximum height.
- The top layer (Popover API), as `DESIGN.md` asked of tooltips too: nothing would clip a tooltip, but it would then have to follow its button by script. It is the next step if clipping becomes a problem; `DESIGN.md` now says tooltips are outside it.
- CSS anchor positioning: it would need a fallback for browsers without it.
