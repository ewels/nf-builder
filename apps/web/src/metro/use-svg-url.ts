// A `blob:` URL for the SVG text, revoked when the text changes and when the view goes (ADR 0059). Shared by the
// details pane's map and the metro map tab (F-607, F-716).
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
