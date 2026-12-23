// What each metro line colour is called (F-723): a colour is never shown without its name. The colours themselves are the
// engine's, which writes them into the map.
import { LINE_COLOURS } from "@nf-builder/engine";

const NAMES = [
  "Blue",
  "Orange",
  "Green",
  "Pink",
  "Purple",
  "Brown",
  "Teal",
  "Red",
];

export const LINE_COLOUR_NAMES: Readonly<Record<string, string>> =
  Object.fromEntries(LINE_COLOURS.map((colour, i) => [colour, NAMES[i] ?? ""]));
