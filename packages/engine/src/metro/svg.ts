// The source marker in the rendered SVG (F-607, FI-54): a comment after the XML declaration naming the hash of the
// `.mmd` it was rendered from, so a stale SVG can be told from a current one after a reload.
import { hashText } from "./format";
import { METRO_MMD_PATH } from "./paths";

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
