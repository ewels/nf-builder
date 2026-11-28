// The Nextflow hover provider (F-317, UX-43, ADR 0073): one for every editor, the popup's declaration and whole-file models
// and the Code view's file models. The catalogue lives in the worker (ADR 0043), so the provider sends the model's text
// and offset and turns the plain answer into Markdown. Hover widgets stay in the editor's own DOM, so they work inside
// the modal dialog.
import type { EngineApi, HoverResult } from "@nf-builder/engine";
import { monaco } from "./monaco";

type Scope = "declaration" | "file";

/** Which project file a model shows and how much of it: the popup's declaration, or a whole file. Null for any other model. */
export function hoverTarget(uri: {
  readonly scheme: string;
  readonly path: string;
}): { path: string; scope: Scope } | null {
  const path = uri.path.replace(/^\//, "");
  switch (uri.scheme) {
    case "nf-builder-popup":
      return { path, scope: "declaration" };
    case "nf-builder-popup-file":
    case "nf-builder":
      return { path, scope: "file" };
    default:
      return null;
  }
}

const fence = (code: string) => `\`\`\`nextflow\n${code}\n\`\`\``;

/** One Markdown block per entry: a fenced block per signature (or the title when there is none), then the description. Never trusted: no command links. */
export function hoverMarkdown(result: HoverResult): monaco.IMarkdownString[] {
  return result.entries.map((entry) => {
    const head = (
      entry.signatures.length > 0 ? entry.signatures : [entry.title]
    )
      .map(fence)
      .join("\n");
    const notes = entry.deprecated ? "Deprecated.\n\n" : "";
    return {
      value: `${head}\n\n${notes}${entry.description}`.trimEnd(),
      isTrusted: false,
    };
  });
}

/** Registers the provider for Nextflow models; the engine is looked up per request, so the worker starts on the first hover. */
export function registerNextflowHover(
  engine: () => Pick<EngineApi, "hover">,
): monaco.IDisposable {
  return monaco.languages.registerHoverProvider("nextflow", {
    async provideHover(model, position, token) {
      const target = hoverTarget(model.uri);
      if (target === null) return null;
      const version = model.getVersionId();
      const text = model.getValue();
      let result: HoverResult | null;
      try {
        result = await engine().hover({
          ...target,
          text,
          offset: model.getOffsetAt(position),
        });
      } catch {
        return null;
      }
      if (
        result === null ||
        token.isCancellationRequested ||
        model.isDisposed() ||
        model.getVersionId() !== version
      )
        return null;
      const start = model.getPositionAt(result.start);
      const end = model.getPositionAt(result.end);
      return {
        range: {
          startLineNumber: start.lineNumber,
          startColumn: start.column,
          endLineNumber: end.lineNumber,
          endColumn: end.column,
        },
        contents: hoverMarkdown(result),
      };
    },
  });
}
