// The renderer's errors are whole Python tracebacks; the page says the reason alone (F-724, FI-55).
// `ValueError: `, `nf_metro.errors.EmptyGraphError: `: anchored, and each dotted part ends at its own dot.
const EXCEPTION_CLASS = /^(?:[A-Za-z_]\w*\.)*\w*(?:Error|Exception): /;

export function metroErrorText(message: string): string {
  const lines = message.split("\n");
  let frame = -1;
  for (let i = 0; i < lines.length; i++)
    if (lines[i]?.startsWith('  File "')) frame = i;
  let text = message;
  if (frame >= 0) {
    // the frame's own source and caret lines are indented further
    let from = frame + 1;
    while (lines[from]?.startsWith("    ")) from++;
    text = lines.slice(from).join("\n").trim();
  }
  const reason = text.replace(EXCEPTION_CLASS, "");
  return reason === "" ? message : reason;
}
