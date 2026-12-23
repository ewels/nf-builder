// A `blob:` URL for the SVG text, revoked when the text changes and when the view goes (ADR 0059). Used by the
// Metro map page (F-607, F-716, F-720).
import { useEffect, useState } from "react";

export function useSvgUrl(svg: string | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (svg === null) {
      setUrl(null);
      return;
    }
    const made = URL.createObjectURL(
      new Blob([svg], { type: "image/svg+xml" }),
    );
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [svg]);
  return url;
}
