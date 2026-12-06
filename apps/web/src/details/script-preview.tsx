import type { JSX } from "react";

/** Splits a script at its `${...}` interpolations: the text between them, and each interpolation, in order. */
export function scriptParts(
  text: string,
): readonly { readonly text: string; readonly interpolation: boolean }[] {
  return text
    .split(/(\$\{[^}]*\})/)
    .map((part, i) => ({ text: part, interpolation: i % 2 === 1 }))
    .filter((p) => p.text !== "");
}

/** A script's first lines as plain text, with each `${...}` interpolation in the type colour (UX-30, ADR 0106). */
export function ScriptPreview({
  text,
}: {
  readonly text: string;
}): JSX.Element {
  return (
    <pre className="details-preview">
      {scriptParts(text).map((p, i) =>
        p.interpolation ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: static parts of one string
          <span key={i} className="tk-t">
            {p.text}
          </span>
        ) : (
          p.text
        ),
      )}
    </pre>
  );
}
