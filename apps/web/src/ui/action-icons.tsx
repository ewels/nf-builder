// The 16 px line icons of buttons and menu items (ADR 0103, UX-26, QA-12): paths from the design's Builder and
// Components artboards; paste, connect, chain and disconnect are drawn in the same style. Decorative: the label next
// to them names the action.
import type { JSX } from "react";
import { GLYPH_PATHS } from "../shell/icons";

const SHAPES = {
  lock: <path d="M4 7.5h8v6H4zM5.5 7.5V5a2.5 2.5 0 015 0v2.5" />,
  download: <path d="M8 2.5v8M4.5 7L8 10.5 11.5 7M3 13.5h10" />,
  undo: <path d="M5 4L2 7l3 3M2 7h7.5a3.5 3.5 0 010 7H7" />,
  redo: <path d="M11 4l3 3-3 3M14 7H6.5a3.5 3.5 0 000 7H9" />,
  moon: <path d="M13 9.5A5.5 5.5 0 016.5 3 5.5 5.5 0 1013 9.5z" />,
  search: (
    <>
      <circle cx="7" cy="7" r="4.5" />
      <path d="M10.5 10.5L14 14" />
    </>
  ),
  more: (
    <>
      <circle cx="3.5" cy="8" r="0.9" />
      <circle cx="8" cy="8" r="0.9" />
      <circle cx="12.5" cy="8" r="0.9" />
    </>
  ),
  plus: <path d="M8 3v10M3 8h10" />,
  minus: <path d="M3 8h10" />,
  edit: <path d="M10.5 2.5l3 3L6 13H3v-3z" />,
  code: <path d="M5.5 4L2 8l3.5 4M10.5 4L14 8l-3.5 4" />,
  open: <path d="M3 3h10v10H3zM3 6.5h10" />,
  copy: (
    <>
      <rect x="5" y="5" width="8" height="8" rx="1.5" />
      <path d="M3 10V4a1 1 0 011-1h6" />
    </>
  ),
  layout: (
    <>
      <rect x="2" y="2" width="5" height="4" rx="1" />
      <rect x="9" y="10" width="5" height="4" rx="1" />
      <path d="M4.5 6v3.5a1 1 0 001 1H9" />
    </>
  ),
  trash: <path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.7 8.5h5.6l.7-8.5" />,
  paste: (
    <>
      <path d="M6 3H4.5a1 1 0 00-1 1v9a1 1 0 001 1h7a1 1 0 001-1V4a1 1 0 00-1-1H10" />
      <rect x="6" y="2" width="4" height="2.5" rx="1" />
    </>
  ),
  fit: <path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" />,
  connect: (
    <>
      <circle cx="3.5" cy="8" r="1.8" />
      <circle cx="12.5" cy="8" r="1.8" />
      <path d="M5.3 8h5.4" />
    </>
  ),
  chain: <path d="M3 6h10M3 10h10M10 3l3 3-3 3" />,
  sync: <path d={GLYPH_PATHS.sync} />,
  disconnect: (
    <>
      <circle cx="3.5" cy="8" r="1.8" />
      <circle cx="12.5" cy="8" r="1.8" />
      <path d="M5.3 8h1.2M9.5 8h1.2M5 12L11 4" />
    </>
  ),
} as const;

export type ActionIconName = keyof typeof SHAPES;

export const ACTION_ICON_NAMES = Object.keys(SHAPES) as ActionIconName[];

export function ActionIcon({ name }: { name: ActionIconName }): JSX.Element {
  return (
    <svg
      className="action-icon"
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {SHAPES[name]}
    </svg>
  );
}
