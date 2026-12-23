// The source marker in the rendered SVG (F-607, FI-54): a comment after the XML declaration naming the hash of the
// `.mmd` it was rendered from, so a stale SVG can be told from a current one after a reload.
import type { TextPatch } from "@nf-builder/lang-core";
import type { ProjectModel } from "../model/project";
import type { MetroPreview } from "../service/types";
import { hashText } from "./format";
import { METRO_MMD_PATH, METRO_SVG_PATH } from "./paths";

const MARKER = /<!-- nf-builder: rendered from \S+ sha256:([0-9a-f]{64}) -->/;

export function withSourceMarker(svg: string, mmdText: string): string {
  const marker = `<!-- nf-builder: rendered from ${METRO_MMD_PATH} sha256:${hashText(mmdText)} -->`;
  const clean = svg.replace(new RegExp(`${MARKER.source}\\n?`), "");
  const declaration = /^<\?xml[^>]*\?>\s*/.exec(clean);
  if (declaration === null) return `${marker}\n${clean}`;
  return `${declaration[0].replace(/\s*$/, "\n")}${marker}\n${clean.slice(declaration[0].length)}`;
}

export function svgSourceHash(svg: string): string | null {
  return MARKER.exec(svg)?.[1] ?? null;
}

/** Whose the SVG beside the metro map is (F-724). */
export function svgKind(
  model: Pick<ProjectModel, "file" | "isBinary">,
): MetroPreview["svg"] {
  const text = model.file(METRO_SVG_PATH)?.source.text;
  if (text === undefined)
    return model.isBinary(METRO_SVG_PATH) ? "foreign" : "none";
  return svgSourceHash(text) === null ? "foreign" : "own";
}

/**
 * Lets an undo or redo that creates the SVG replace a drawing made outside the history (F-724, ADR 0051): the drawing is
 * written beside the files, so the step that deleted the user's picture doesn't know it is there.
 */
export function overDrawnSvg(
  lists: readonly (readonly TextPatch[])[],
  current: string | undefined,
): readonly (readonly TextPatch[])[] {
  if (current === undefined || svgSourceHash(current) === null) return lists;
  let first = true;
  return lists.map((list) =>
    list.map((patch): TextPatch => {
      if (patch.path !== METRO_SVG_PATH || !first) return patch;
      first = false;
      if (patch.kind !== "create" || patch.bytes !== undefined) return patch;
      return {
        kind: "edit",
        path: patch.path,
        edits: [{ start: 0, end: current.length, text: patch.text }],
      };
    }),
  );
}
