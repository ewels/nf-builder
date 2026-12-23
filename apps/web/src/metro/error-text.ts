// The renderer's errors are whole Python tracebacks; the page says the reason alone (F-724, FI-55).
export function metroErrorText(message: string): string {
  const lines = message.split("\n");
  let frame = -1;
  for (let i = 0; i < lines.length; i++)
    if (lines[i]?.startsWith('  File "')) frame = i;
  if (frame < 0) return message;
  // the frame's own source and caret lines are indented further
  let from = frame + 1;
  while (lines[from]?.startsWith("    ")) from++;
  const reason = lines
    .slice(from)
    .join("\n")
    .trim()
    .replace(/^ValueError: /, "");
  return reason === "" ? message : reason;
}
