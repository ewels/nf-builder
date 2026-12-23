import type { JSX } from "react";

const CHEVRON_PATHS = {
  up: "M3 10l5-5 5 5",
  left: "M10 3 5 8l5 5",
  right: "M6 3l5 5-5 5",
  down: "M3 6l5 5 5-5",
} as const;

export function ChevronIcon({
  direction,
}: {
  readonly direction: "left" | "right" | "up" | "down";
}): JSX.Element {
  return (
    <svg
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
      <path d={CHEVRON_PATHS[direction]} />
    </svg>
  );
}

export function CheckIcon(): JSX.Element {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M3 8.5 6.5 12 13 4.5" />
    </svg>
  );
}

export function RefreshIcon(): JSX.Element {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M13 8a5 5 0 1 1-1.5-3.5M13 2.5v3h-3" />
    </svg>
  );
}

export const GLYPH_PATHS = {
  close: "M4 4l8 8M12 4l-8 8",
  plus: "M8 3v10M3 8h10",
  "new-file": "M4 2h5l3 3v9H4zM9 2v3h3M8 7.5v4M6 9.5h4",
  "new-folder": "M2 4h4l1.5 1.5H14V13H2zM8 7.5v4M6 9.5h4",
  upload: "M8 11V3M5 6l3-3 3 3M3 13h10",
  folder: "M2 4h4l1.5 1.5H14V13H2z",
  file: "M4 2h5l3 3v9H4zM9 2v3h3",
  settings:
    "M6.4 3.5L6.4 1.6L9.6 1.6L9.6 3.5A4.8 4.8 0 0 1 11.1 4.4L12.8 3.4L14.3 6.2L12.7 7.1A4.8 4.8 0 0 1 12.7 8.9L14.3 9.8L12.8 12.6L11.1 11.6A4.8 4.8 0 0 1 9.6 12.5L9.6 14.4L6.4 14.4L6.4 12.5A4.8 4.8 0 0 1 4.9 11.6L3.2 12.6L1.7 9.8L3.3 8.9A4.8 4.8 0 0 1 3.3 7.1L1.7 6.2L3.2 3.4L4.9 4.4A4.8 4.8 0 0 1 6.4 3.5zM8 6.1a1.9 1.9 0 110 3.8 1.9 1.9 0 010-3.8z",
  info: "M8 2a6 6 0 110 12A6 6 0 018 2zM8 7.5v3.5M8 5v.5",
  workflow: "M3 4h5v3H3zM8 9h5v3H8zM5.5 7v2.5H8",
  // the rail's editors (F-719)
  params:
    "M2.5 4.5h6M12 4.5h1.5M2.5 11.5h1.5M7.5 11.5h6M10.2 2.8a1.7 1.7 0 110 3.4 1.7 1.7 0 010-3.4zM5.8 9.8a1.7 1.7 0 110 3.4 1.7 1.7 0 010-3.4z",
  samplesheet: "M2.5 3h11v10h-11zM2.5 6.5h11M2.5 9.8h11M6.5 3v10",
  config:
    "M6 2.5c-1.8 0-2 .8-2 2v1.6C4 7.3 3.4 8 2.5 8c.9 0 1.5.7 1.5 1.9v1.6c0 1.2.2 2 2 2M10 2.5c1.8 0 2 .8 2 2v1.6c0 1.2.6 1.9 1.5 1.9-.9 0-1.5.7-1.5 1.9v1.6c0 1.2-.2 2-2 2",
  "metro-map":
    "M2 11.5h3.5L10 5h4M3.6 10a1.5 1.5 0 100 3 1.5 1.5 0 000-3zM12 3.5a1.5 1.5 0 100 3 1.5 1.5 0 000-3z",
  "docs-site": "M3 2.5h7.5L13 5v8.5H3zM5.5 7h5M5.5 10h5",
  error: "M8 2 14.5 13h-13zM8 6.5v3M8 11.2v.1",
  // the Welcome and States artboards' glyphs (F-714)
  search: "M7 2.5a4.5 4.5 0 110 9 4.5 4.5 0 010-9zM10.5 10.5L14 14",
  warning: "M8 2l6.5 11.5h-13zM8 6.5v3M8 11.5v.5",
  alert: "M8 2a6 6 0 110 12A6 6 0 018 2zM8 5v3.5M8 11v.5",
  external: "M9 3h4v4M13 3L7.5 8.5M11 9.5V13H3V5h3.5",
  // two curved arrows: sync with GitHub (UX-63)
  sync: "M13 6.5A5 5 0 0 0 3.6 5M3 9.5A5 5 0 0 0 12.4 11M3.5 2.5V5H6M12.5 13.5V11H10",
  template:
    "M4 2.5h8A1.5 1.5 0 0113.5 4v8a1.5 1.5 0 01-1.5 1.5H4A1.5 1.5 0 012.5 12V4A1.5 1.5 0 014 2.5zM2.5 6.5h11M6.5 6.5v7",
} as const;

export type GlyphName = keyof typeof GLYPH_PATHS;

/** An inline glyph (14 px unless `size` says 16 or 20) for the Files view, the file tabs and the states; decorative, so the control carries the name (QA-12). */
export function GlyphIcon({
  name,
  size = 14,
}: {
  readonly name: GlyphName;
  readonly size?: 14 | 16 | 20;
}): JSX.Element {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={GLYPH_PATHS[name]} />
    </svg>
  );
}

/** The grip of a row that can be dragged (F-711): six dots, drawn by the artboard's path. */
export function GripIcon(): JSX.Element {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M6 4h.01M10 4h.01M6 8h.01M10 8h.01M6 12h.01M10 12h.01" />
    </svg>
  );
}
