// The documentation share cards (1200x630). sharp draws an SVG base, then lays the text on top from the Inter files we
// ship (a character Inter lacks still falls back to the machine's fonts): <text> in the SVG would take whatever font the
// machine has.
import { createRequire } from "node:module";
import sharp from "sharp";
import { readTokens } from "../../../scripts/gen-design.ts";
import mark from "./assets/mark.svg?raw";
import { NODES } from "./hero-pipeline.ts";

type Colour = (name: string) => string;

const resolve = createRequire(import.meta.url).resolve;
const face = (font: string, file: string) => ({
  font,
  fontfile: resolve(`@expo-google-fonts/inter/${file}`),
});
const REGULAR = face("Inter", "400Regular/Inter_400Regular.ttf");
const SEMIBOLD = face("Inter Semi-Bold", "600SemiBold/Inter_600SemiBold.ttf");
const BOLD = face("Inter Bold", "700Bold/Inter_700Bold.ttf");

interface Style {
  face: typeof REGULAR;
  size: number;
  fill: string;
  /** In em. */
  tracking?: number;
}

const escapeMarkup = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** Pango measures in 1024ths of a point, and a point is a pixel at 72 dpi. */
const units = (px: number) => Math.round(px * 1024);

async function render(
  markup: string,
  { face: { font, fontfile }, size }: Style,
) {
  const { data, info } = await sharp({
    text: {
      text: markup,
      font: `${font} ${size}`,
      fontfile,
      dpi: 72,
      rgba: true,
    },
  })
    .png()
    .toBuffer({ resolveWithObject: true });
  return { input: data, width: info.width, height: info.height };
}

const span = (text: string, { fill, size, tracking = 0 }: Style) =>
  `<span foreground="${fill}" letter_spacing="${units(tracking * size)}">${escapeMarkup(text)}</span>`;

/**
 * A line of text whose ink starts at `x` (or ends or centres there) and which stands on `baseline`. sharp crops to the
 * ink, so an invisible full stop raised by a known amount marks where the top of the image is.
 */
async function line(
  text: string,
  style: Style,
  x: number,
  baseline: number,
  anchor: "start" | "middle" | "end" = "start",
) {
  const rise = Math.round(style.size * 1.2);
  const [ink, dot, marked] = await Promise.all([
    render(span(text, style), style),
    render(".", style),
    render(
      `${span(text, style)}<span alpha="1" rise="${units(rise)}">.</span>`,
      style,
    ),
  ]);
  const shift = { start: 0, middle: ink.width / 2, end: ink.width }[anchor];
  return {
    input: marked.input,
    left: Math.round(x - shift),
    top: Math.round(baseline - rise - dot.height),
  };
}

/* Layout of a page title */

/** Inside the single box, 48 px or more clear of its ports and edges. */
export const TITLE_AREA = { x: 128, y: 146, width: 944, height: 252 };
const TITLE: Style = {
  face: SEMIBOLD,
  size: 124,
  fill: "black", // only measured with; a card sets its own
  tracking: -0.03,
};
const LEADING = 1.1;
const CAP = 0.727;
const DESCENT = 0.242;

/** Every way of breaking the words into `count` lines. */
function breaks(words: string[], count: number): string[][] {
  if (count === 1) return [[words.join(" ")]];
  return words
    .slice(0, words.length - count + 1)
    .flatMap((_, i) =>
      breaks(words.slice(i + 1), count - 1).map((rest) => [
        words.slice(0, i + 1).join(" "),
        ...rest,
      ]),
    );
}

export interface TitleLayout {
  lines: string[];
  size: number;
  width: number;
  height: number;
}

/** The largest size at which the title fits, on as few lines as that allows, the lines as even as they can be. */
export async function layoutTitle(title: string): Promise<TitleLayout> {
  const words = title.split(/\s+/).filter(Boolean);
  const reference = { ...TITLE, size: 100 };
  const widths = new Map<string, number>();
  const options = [1, 2, 3]
    .filter((n) => n <= words.length)
    .map((n) => breaks(words, n));
  for (const text of new Set(options.flat(2))) {
    widths.set(text, (await render(span(text, reference), reference)).width);
  }
  const widest = (lines: string[]) =>
    Math.max(...lines.map((l) => widths.get(l) as number));
  const squares = (lines: string[]) =>
    lines.reduce((sum, l) => sum + (widths.get(l) as number) ** 2, 0);
  const balanced = options.map(
    (all) =>
      all.sort(
        (a, b) => widest(a) - widest(b) || squares(a) - squares(b),
      )[0] as string[],
  );
  for (let size = TITLE.size; size >= 32; size -= 2) {
    for (const lines of balanced) {
      const width = Math.ceil((widest(lines) * size) / 100);
      const height = Math.ceil(
        ((lines.length - 1) * LEADING + CAP + 2 * DESCENT) * size,
      );
      if (width <= TITLE_AREA.width && height <= TITLE_AREA.height) {
        return { lines, size, width, height };
      }
    }
  }
  throw new Error(`The title does not fit a share card: ${title}`);
}

/* Drawing */

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
  header: number;
  kind: string;
  border?: { colour: string; width: number };
}

function box(
  { x, y, width, height, header, kind, border }: Box,
  colour: Colour,
) {
  const b = border?.width ?? 2;
  const r = 14 - b;
  const rect = `width="${width}" height="${height}" rx="14"`;
  return `<rect x="${x}" y="${y + 12}" ${rect} fill="black" opacity=".35" filter="url(#blur)"/>
<rect x="${x}" y="${y}" ${rect} fill="${colour("surface")}"/>
<path d="M${x + b} ${y + b + header}V${y + b + r}a${r} ${r} 0 0 1 ${r} -${r}H${x + width - b - r}a${r} ${r} 0 0 1 ${r} ${r}V${y + b + header}Z" fill="${colour(`kind-${kind}-bg`)}"/>
<rect x="${x + b / 2}" y="${y + b / 2}" width="${width - b}" height="${height - b}" rx="${14 - b / 2}" fill="none" stroke="${border?.colour ?? colour("border")}" stroke-width="${b}"/>`;
}

const wire = (d: string, stroke: string, width: number) =>
  `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;

const port = (x: number, y: number, stroke: string, fill: string) =>
  `<circle cx="${x}" cy="${y}" r="10.5" fill="${fill}" stroke="${stroke}" stroke-width="5"/>`;

/**
 * The four boxes of the home card, at the card's own coordinates. `centre` is where the word's ink is centred: a browser
 * centres the word's advance, which puts the ink a little off the middle of the box.
 */
const PIPELINE: Record<
  string,
  { x: number; y: number; width: number; centre: number }
> = {
  build: { x: 64, y: 40, width: 288, centre: 209 },
  nextflow: { x: 520, y: 40, width: 472, centre: 759.5 },
  pipelines: { x: 200, y: 276, width: 472, centre: 438 },
  visually: { x: 752, y: 276, width: 384, centre: 944.5 },
};

function pipeline(colour: Colour) {
  const ground = colour("canvas-bg");
  const grey = colour("text-subtle");
  const accent = colour("accent");
  const boxes = NODES.map((node) => ({
    ...(PIPELINE[node.id] as (typeof PIPELINE)[string]),
    height: 172,
    header: 44,
    kind: node.kind,
    word: node.word,
    label: node.label,
    border: node.id === "visually" ? { colour: accent, width: 3 } : undefined,
  }));
  const shapes = [
    wire("M352 146H520", grey, 5),
    wire(
      "M992 146C1112 146 1112 244 992 244H200C80 244 80 362 200 362",
      grey,
      5,
    ),
    wire("M672 362H752", accent, 7),
    ...boxes.map((b) => box(b, colour)),
    ...[
      [352, 146],
      [520, 146],
      [992, 146],
      [200, 362],
    ].map(([x, y]) => port(x as number, y as number, grey, ground)),
    port(672, 362, accent, ground),
    port(752, 362, accent, ground),
  ];
  const text = boxes.flatMap(({ x, y, centre, kind, word, label, border }) => {
    const b = border?.width ?? 2;
    return [
      line(
        label.toUpperCase(),
        {
          face: SEMIBOLD,
          size: 20,
          fill: colour(`kind-${kind}-fg`),
          tracking: 0.06,
        },
        x + b + 25,
        y + b + 30,
      ),
      line(
        word,
        { face: SEMIBOLD, size: 92, fill: colour("text"), tracking: -0.03 },
        centre,
        y + b + 134,
        "middle",
      ),
    ];
  });
  return { shapes, text };
}

async function titled(title: string, colour: Colour) {
  const ground = colour("canvas-bg");
  const grey = colour("text-subtle");
  const accent = colour("accent");
  const frame = {
    x: 64,
    y: 40,
    width: 1072,
    height: 408,
    header: 56,
    kind: "process",
  };
  const middle = frame.y + (2 + frame.header + frame.height - 2) / 2;
  const { lines, size } = await layoutTitle(title);
  const first = middle - ((lines.length - 1) * LEADING - CAP) * (size / 2);
  return {
    shapes: [
      wire(`M0 ${middle}H64`, grey, 5),
      wire(`M1136 ${middle}H1200`, accent, 7),
      box(frame, colour),
      port(64, middle, grey, ground),
      port(1136, middle, accent, ground),
    ],
    text: [
      line(
        "DOCS",
        {
          face: SEMIBOLD,
          size: 24,
          fill: colour("kind-process-fg"),
          tracking: 0.06,
        },
        frame.x + 32,
        frame.y + 39,
      ),
      ...lines.map((text, i) =>
        line(
          text,
          { ...TITLE, size, fill: colour("text") },
          TITLE_AREA.x,
          first + i * LEADING * size,
        ),
      ),
    ],
  };
}

export async function ogCard(
  { id, title }: { id: string; title: string },
  tokensCss: string,
): Promise<Buffer> {
  const { dark } = readTokens(tokensCss);
  const colour: Colour = (name) => {
    const value = dark.get(name);
    if (!value) throw new Error(`--${name} is not a dark token`);
    return value;
  };
  const home = id === "index";
  const { shapes, text } = home
    ? pipeline(colour)
    : await titled(title, colour);
  const logo = mark.replace(/^<svg[^>]*>|<\/svg>\s*$/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
<defs>
<pattern id="dots" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="12" cy="12" r="1.8" fill="${colour("canvas-dot")}"/></pattern>
<filter id="blur" x="-20%" y="-30%" width="140%" height="160%"><feGaussianBlur stdDeviation="16"/></filter>
</defs>
<rect width="1200" height="630" fill="${colour("canvas-bg")}"/>
<rect width="1200" height="630" fill="url(#dots)"/>
${shapes.join("\n")}
<svg x="64" y="496" width="82" height="82" viewBox="0 0 251 251" fill="${colour("brand")}">${logo}</svg>
</svg>`;
  const muted: Style = { face: REGULAR, size: 30, fill: colour("text-muted") };
  const aside = home
    ? [
        line("Free, open source,", muted, 1135, 529, "end"),
        line("in your browser", muted, 1135, 569, "end"),
      ]
    : [line("Documentation", muted, 1135, 569, "end")];
  const name: Style = {
    face: BOLD,
    size: 92,
    fill: colour("text"),
    tracking: -0.045,
  };
  return sharp(Buffer.from(svg))
    .composite(
      await Promise.all([
        ...text,
        line("nf-builder", name, 169, 569),
        ...aside,
      ]),
    )
    .png()
    .toBuffer();
}
