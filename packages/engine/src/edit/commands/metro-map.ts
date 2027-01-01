// AddMetroMap and RegenerateMetroMap (F-607, FI-50 to FI-53, ADRs 0097 and 0142). The map text comes from the entry
// workflow's projection; `addMetroMap` also points `manifest.diagram` at the rendered SVG and embeds it in README.md.
import {
  type AddMetroMap,
  README_PATH,
  type RegenerateMetroMap,
  type TextPatch,
} from "@nf-builder/lang-core";
import { cleanLineName } from "../../metro/carry";
import { metroMapText } from "../../metro/generate";
import { METRO_MMD_PATH, METRO_SVG_PATH } from "../../metro/paths";
import { svgKind } from "../../metro/svg";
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
function currentMap(state: EditState): string {
  const text = state.model.file(METRO_MMD_PATH)?.source.text;
  if (text === undefined)
    throw new EditRefusal(
      "not-found",
      `There is no ${METRO_MMD_PATH} to regenerate.`,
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
  const current = currentMap(state);
  const text = metroMapText(state);
  if (text === null) throw noEntry();
  if (text === current) throw invalid("The metro map is already up to date.");
  return [
    replaceAll(METRO_MMD_PATH, current, text),
    ...(c.replaceSvg && svgKind(state.model) === "foreign"
      ? [{ kind: "delete" as const, path: METRO_SVG_PATH }]
      : []),
  ];
}
