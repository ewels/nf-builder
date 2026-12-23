// AddMetroMap, RegenerateMetroMap (F-607, FI-50 to FI-53, ADR 0097) and UpdateMetroMap (F-723). The map text comes from the entry workflow's
// projection; `addMetroMap` also points `manifest.diagram` at the rendered SVG and embeds it in README.md.
import {
  type AddMetroMap,
  README_PATH,
  type RegenerateMetroMap,
  type TextPatch,
  type UpdateMetroMap,
} from "@nf-builder/lang-core";
import { cleanLineName } from "../../metro/carry";
import { isHandEdited } from "../../metro/format";
import { metroMapText } from "../../metro/generate";
import { automaticName, LINE_COLOURS } from "../../metro/lines";
import { METRO_MMD_PATH, METRO_SVG_PATH } from "../../metro/paths";
import {
  METRO_LEGENDS,
  type MetroFile,
  type MetroFileLine,
  readMetroFile,
} from "../../metro/read";
import { svgSourceHash } from "../../metro/svg";
import { manifestName } from "../../metro/title";
import type { EditState } from "../apply";
import { stringLiteral } from "../nodes";
import { applyPatches } from "../patches";
import { EditRefusal } from "../refusal";
import { setConfigOption } from "./config";

const CONFIG_PATH = "nextflow.config";
const SECTION = `## Metro map\n\n![Metro map of the pipeline](${METRO_SVG_PATH})\n`;

const noEntry = (): EditRefusal =>
  new EditRefusal(
    "invalid",
    "The project has no entry workflow to draw. Nothing was changed.",
  );

const invalid = (message: string): EditRefusal =>
  new EditRefusal("invalid", `${message} Nothing was changed.`, METRO_MMD_PATH);

/** The map's text, refused when there is none. */
function currentMap(state: EditState, to: "regenerate" | "change"): string {
  const text = state.model.file(METRO_MMD_PATH)?.source.text;
  if (text === undefined)
    throw new EditRefusal(
      "not-found",
      `There is no ${METRO_MMD_PATH} to ${to}.`,
      METRO_MMD_PATH,
    );
  return text;
}

/** The README.md patch: the section appended (or the file created), none when the README already names the SVG. */
function readmePatch(state: EditState): TextPatch[] {
  const before = state.model.file(README_PATH)?.source.text;
  if (before === undefined)
    return [{ kind: "create", path: README_PATH, text: SECTION }];
  if (before.includes(METRO_SVG_PATH)) return [];
  // the appended section replaces the trailing newlines, as docs publishing does
  const keep = before.replace(/\n*$/, "").length;
  const text = keep === 0 ? SECTION : `\n\n${SECTION}`;
  return [
    {
      kind: "edit",
      path: README_PATH,
      edits: [{ start: keep, end: before.length, text }],
    },
  ];
}

/** One `manifest` option set to a string; a project with no nextflow.config gets one holding just that. */
function manifestPatch(
  state: EditState,
  option: "name" | "diagram",
  value: string,
): TextPatch[] {
  if (state.model.file(CONFIG_PATH) === undefined)
    return [
      {
        kind: "create",
        path: CONFIG_PATH,
        text: `manifest {\n    ${option} = ${stringLiteral(value).text}\n}\n`,
      },
    ];
  return setConfigOption(state, {
    kind: "setConfigOption",
    path: CONFIG_PATH,
    context: { profile: null, selector: null },
    option: ["manifest", option],
    value: { kind: "string", value },
  });
}

/** The whole file replaced. */
const replaceAll = (path: string, before: string, text: string): TextPatch => ({
  kind: "edit",
  path,
  edits: [{ start: 0, end: before.length, text }],
});

/** `manifest.name` and `manifest.diagram` in one patch for nextflow.config: the name is set first and the diagram on the text that results, then the file is replaced whole. */
function namePatch(state: EditState, name: string): TextPatch[] {
  const before = state.model.file(CONFIG_PATH)?.source.text;
  if (before === undefined)
    return [
      {
        kind: "create",
        path: CONFIG_PATH,
        text: `manifest {\n    name = ${stringLiteral(name).text}\n    diagram = '${METRO_SVG_PATH}'\n}\n`,
      },
    ];
  const named = manifestPatch(state, "name", name);
  const withName = applyPatches(
    new Map([[CONFIG_PATH, before]]),
    named,
  ).files.get(CONFIG_PATH) as string;
  const fork = state.model.fork();
  fork.setFile(CONFIG_PATH, withName);
  const after = applyPatches(
    new Map([[CONFIG_PATH, withName]]),
    manifestPatch({ ...state, model: fork }, "diagram", METRO_SVG_PATH),
  ).files.get(CONFIG_PATH) as string;
  return [replaceAll(CONFIG_PATH, before, after)];
}

export function addMetroMap(state: EditState, c: AddMetroMap): TextPatch[] {
  if (state.model.file(METRO_MMD_PATH) !== undefined)
    throw invalid(`${METRO_MMD_PATH} already exists.`);
  // a title that isn't `manifest.name` yet is written there, so a regenerated map keeps it (F-712, FI-50)
  const typed = c.title === undefined ? undefined : cleanLineName(c.title);
  // the dialog sends the name it started from, which cleaning alone mustn't rewrite
  const title =
    typed !== undefined &&
    typed !== "" &&
    typed !== cleanLineName(manifestName(state) ?? "")
      ? typed
      : undefined;
  const text = metroMapText(state, undefined, { title });
  if (text === null) throw noEntry();
  return [
    { kind: "create", path: METRO_MMD_PATH, text },
    ...(title === undefined
      ? manifestPatch(state, "diagram", METRO_SVG_PATH)
      : namePatch(state, title)),
    ...(c.readme === false ? [] : readmePatch(state)),
  ];
}

export function regenerateMetroMap(
  state: EditState,
  c: RegenerateMetroMap,
): TextPatch[] {
  const current = currentMap(state, "regenerate");
  const text = metroMapText(state);
  if (text === null) throw noEntry();
  if (text === current) throw invalid("The metro map is already up to date.");
  const svg = state.model.file(METRO_SVG_PATH)?.source.text;
  const theirs =
    svg === undefined
      ? state.model.isBinary(METRO_SVG_PATH)
      : svgSourceHash(svg) === null;
  return [
    replaceAll(METRO_MMD_PATH, current, text),
    ...(c.replaceSvg && theirs
      ? [{ kind: "delete" as const, path: METRO_SVG_PATH }]
      : []),
  ];
}

/** The map's lines with one of them renamed or recoloured. */
function changeLine(
  file: MetroFile,
  change: NonNullable<UpdateMetroMap["line"]>,
): readonly MetroFileLine[] {
  const line = file.lines.find((l) => l.id === change.id);
  if (line === undefined)
    throw new EditRefusal(
      "not-found",
      `The metro map has no line "${change.id}". Nothing was changed.`,
      METRO_MMD_PATH,
    );
  const { colour } = change;
  if (colour !== undefined && !LINE_COLOURS.includes(colour))
    throw invalid(`${colour} isn't one of the metro map's eight line colours.`);
  if (change.name?.includes("|"))
    throw invalid(`A line name can't contain "|".`);
  let { name, automatic } = line;
  if (change.name !== undefined) {
    const typed = cleanLineName(change.name ?? "");
    const own = automaticName(
      line.id,
      file.stations[line.path[0] ?? -1]?.label ?? "",
    );
    name = typed || own;
    automatic = name === own;
  }
  const next = { ...line, name, automatic, colour: colour ?? line.colour };
  return file.lines.map((l) => (l === line ? next : l));
}

export function updateMetroMap(
  state: EditState,
  c: UpdateMetroMap,
): TextPatch[] {
  const current = currentMap(state, "change");
  const file = readMetroFile(current);
  if (file === null)
    throw invalid(
      `${METRO_MMD_PATH} wasn't made by nf-builder, so its settings can't be changed.`,
    );
  if (isHandEdited(current))
    throw invalid(
      `${METRO_MMD_PATH} was edited by hand. Regenerate it before changing its settings.`,
    );
  const title = c.title === undefined ? undefined : cleanLineName(c.title);
  if (title === "") throw invalid("Enter a title.");
  if (c.style !== undefined && c.style !== "nfcore" && c.style !== "seqera")
    throw invalid(`Unknown metro map style "${c.style}".`);
  if (c.legend !== undefined && !METRO_LEGENDS.includes(c.legend))
    throw invalid(`Unknown metro map legend "${c.legend}".`);
  const settings: MetroFile = {
    ...file,
    style: c.style ?? file.style,
    legend: c.legend ?? file.legend,
    lines: c.line ? changeLine(file, c.line) : file.lines,
  };
  const named =
    title !== undefined && title !== manifestName(state) ? title : undefined;
  const text = metroMapText(state, undefined, { title: named, settings });
  if (text === null) throw noEntry();
  if (text === current && named === undefined)
    throw invalid("The metro map already has these settings.");
  return [
    ...(text === current ? [] : [replaceAll(METRO_MMD_PATH, current, text)]),
    ...(named === undefined ? [] : manifestPatch(state, "name", named)),
  ];
}
