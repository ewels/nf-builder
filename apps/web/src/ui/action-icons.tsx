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
  // the documentation editor's toolbar (F-726)
  paragraph: <path d="M13 3H6.5a2.75 2.75 0 000 5.5H8M8 3v10M11 3v10" />,
  heading1: <path d="M2.5 3.5v9M8.5 3.5v9M2.5 8h6M11 8.5l2-1.5v5.5" />,
  heading2: (
    <path d="M2.5 3.5v9M8.5 3.5v9M2.5 8h6M11 8.25a1.5 1.5 0 013 0c0 1.5-3 2.5-3 4.25h3" />
  ),
  heading3: (
    <path d="M2.5 3.5v9M8.5 3.5v9M2.5 8h6M11 7h3l-1.75 2.25a1.75 1.75 0 11-1.4 2.8" />
  ),
  bold: (
    <path d="M4.5 3h4a2.5 2.5 0 010 5h-4zM4.5 8h4.75a2.5 2.5 0 010 5H4.5z" />
  ),
  italic: <path d="M7 3h5M4 13h5M9.5 3l-3 10" />,
  link: (
    <path d="M6.5 9.5l3-3M7.5 4.5L9 3a2.8 2.8 0 014 4l-1.5 1.5M8.5 11.5L7 13a2.8 2.8 0 01-4-4l1.5-1.5" />
  ),
  bulletList: <path d="M6 4h8M6 8h8M6 12h8M2.5 4h.01M2.5 8h.01M2.5 12h.01" />,
  orderedList: (
    <path d="M7 4h7M7 8h7M7 12h7M2 3.5l1.25-.75v3M2 10.25a1 1 0 012 0c0 .75-2 1.5-2 3h2" />
  ),
  quote: <path d="M3 3v10M6.5 5h7M6.5 8h7M6.5 11h4" />,
  codeBlock: <path d="M2 3h12v10H2zM6 6.5L4.5 8 6 9.5M10 6.5L11.5 8 10 9.5" />,
  // GitHub's mark, filled: Primer Octicons 19.43.0 mark-github-16.svg (MIT, copyright GitHub Inc.).
  github: (
    <path
      fill="currentColor"
      stroke="none"
      d="M6.766 11.328c-2.063-.25-3.516-1.734-3.516-3.656 0-.781.281-1.625.75-2.188-.203-.515-.172-1.609.063-2.062.625-.078 1.468.25 1.968.703.594-.187 1.219-.281 1.985-.281.765 0 1.39.094 1.953.265.484-.437 1.344-.765 1.969-.687.218.422.25 1.515.046 2.047.5.593.766 1.39.766 2.203 0 1.922-1.453 3.375-3.547 3.64.531.344.89 1.094.89 1.954v1.625c0 .468.391.734.86.547C13.781 14.359 16 11.53 16 8.03 16 3.61 12.406 0 7.984 0 3.563 0 0 3.61 0 8.031a7.88 7.88 0 0 0 5.172 7.422c.422.156.828-.125.828-.547v-1.25c-.219.094-.5.156-.75.156-1.031 0-1.64-.562-2.078-1.609-.172-.422-.36-.672-.719-.719-.187-.015-.25-.093-.25-.187 0-.188.313-.328.625-.328.453 0 .844.281 1.25.86.313.452.64.655 1.031.655s.641-.14 1-.5c.266-.265.47-.5.657-.656"
    />
  ),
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
      data-icon={name}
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
