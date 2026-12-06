// AddMetroMap and RegenerateMetroMap (F-607, FI-50 to FI-53, ADR 0097). The map text comes from the entry workflow's
// projection; `addMetroMap` also points `manifest.diagram` at the rendered SVG and embeds it in README.md.
import {
  type AddMetroMap,
  README_PATH,
  type RegenerateMetroMap,
  type TextPatch,
} from "@nf-builder/lang-core";
import { metroMapText } from "../../metro/generate";
import { METRO_MMD_PATH, METRO_SVG_PATH } from "../../metro/paths";
import { manifestName } from "../../metro/title";
import type { EditState } from "../apply";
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

/** `manifest.diagram` set to the SVG; a project with no nextflow.config gets one holding just that. */
function diagramPatch(state: EditState): TextPatch[] {
  if (state.model.file(CONFIG_PATH) === undefined)
    return [
      {
        kind: "create",
        path: CONFIG_PATH,
        text: `manifest {\n    diagram = '${METRO_SVG_PATH}'\n}\n`,
      },
    ];
  return setConfigOption(state, {
    kind: "setConfigOption",
    path: CONFIG_PATH,
    context: { profile: null, selector: null },
    option: ["manifest", "diagram"],
    value: { kind: "string", value: METRO_SVG_PATH },
  });
}

/** `manifest.name` and `manifest.diagram` in one patch for nextflow.config: the name is set first and the diagram on the text that results, then the file is replaced whole. */
function namePatch(state: EditState, name: string): TextPatch[] {
  const before = state.model.file(CONFIG_PATH)?.source.text;
  if (before === undefined)
    return [
      {
        kind: "create",
        path: CONFIG_PATH,
        text: `manifest {\n    name = '${name.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'\n    diagram = '${METRO_SVG_PATH}'\n}\n`,
      },
    ];
  const named = setConfigOption(state, {
    kind: "setConfigOption",
    path: CONFIG_PATH,
    context: { profile: null, selector: null },
    option: ["manifest", "name"],
    value: { kind: "string", value: name },
  });
  const withName = applyPatches(new Map([[CONFIG_PATH, before]]), named).files;
  const fork = state.model.fork();
  fork.setFile(CONFIG_PATH, withName.get(CONFIG_PATH) as string);
  const diagram = diagramPatch({ ...state, model: fork });
  const after = applyPatches(
    new Map([[CONFIG_PATH, withName.get(CONFIG_PATH) as string]]),
    diagram,
  ).files.get(CONFIG_PATH) as string;
  return [
    {
      kind: "edit",
      path: CONFIG_PATH,
      edits: [{ start: 0, end: before.length, text: after }],
    },
  ];
}

export function addMetroMap(state: EditState, c: AddMetroMap): TextPatch[] {
  if (state.model.file(METRO_MMD_PATH) !== undefined)
    throw new EditRefusal(
      "invalid",
      `${METRO_MMD_PATH} already exists. Nothing was changed.`,
      METRO_MMD_PATH,
    );
  // a title that isn't `manifest.name` yet is written there, so a regenerated map keeps it (F-712, FI-50)
  const typed = c.title?.replace(/[\r\n]+/g, " ").trim();
  const title =
    typed !== undefined && typed !== "" && typed !== manifestName(state)
      ? typed
      : undefined;
  const text = metroMapText(state, undefined, title);
  if (text === null) throw noEntry();
  return [
    { kind: "create", path: METRO_MMD_PATH, text },
    ...(title === undefined ? diagramPatch(state) : namePatch(state, title)),
    ...(c.readme === false ? [] : readmePatch(state)),
  ];
}

export function regenerateMetroMap(
  state: EditState,
  _c: RegenerateMetroMap,
): TextPatch[] {
  const current = state.model.file(METRO_MMD_PATH)?.source.text;
  if (current === undefined)
    throw new EditRefusal(
      "not-found",
      `There is no ${METRO_MMD_PATH} to regenerate.`,
      METRO_MMD_PATH,
    );
  const text = metroMapText(state);
  if (text === null) throw noEntry();
  if (text === current)
    throw new EditRefusal(
      "invalid",
      "The metro map is already up to date. Nothing was changed.",
      METRO_MMD_PATH,
    );
  return [
    {
      kind: "edit",
      path: METRO_MMD_PATH,
      edits: [{ start: 0, end: current.length, text }],
    },
  ];
}
