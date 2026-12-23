// F-726, UX-82: where the README starts on the site, line by line as nf-docs 0.4.0 reads it, code fences and all.

// Python's `strip`, which keeps a byte order mark
const strip = (line: string): string =>
  line.replace(/^[^\S\uFEFF]+|[^\S\uFEFF]+$/g, "");

/** Characters before the first line the site shows; the text's length when it shows none. */
export function readmeStart(text: string): number {
  let titled = false;
  let inHtmlTitle = false;
  let at = 0;
  for (const line of text.split("\n")) {
    const start = at;
    at += line.length + 1;
    const stripped = strip(line);
    const lower = stripped.toLowerCase();
    if (!titled) {
      if (stripped.startsWith("# ")) titled = true;
      else if (lower.includes("<h1")) {
        titled = lower.includes("</h1>");
        inHtmlTitle = !titled;
      } else if (inHtmlTitle && lower.includes("</h1>")) titled = true;
      continue;
    }
    const badge =
      stripped === "" ||
      stripped.startsWith("[![") ||
      stripped.startsWith("![") ||
      stripped.startsWith("[!") ||
      lower.includes("badge");
    if (!badge) return start;
  }
  return text.length;
}
