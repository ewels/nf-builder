// The one-line hint for the keyboard way to the editor's hover help (F-317, QA-11, UX-43).
import { isApplePlatform } from "../history/history-keys";

/** Monaco's Show Hover chord, written for the platform: "Ctrl+K then Ctrl+I shows help for the code at the cursor." */
export function hoverHint(platform: string): string {
  const [k, i] = isApplePlatform(platform)
    ? ["⌘K", "⌘I"]
    : ["Ctrl+K", "Ctrl+I"];
  return `${k} then ${i} shows help for the code at the cursor.`;
}

export const currentHoverHint = (): string =>
  hoverHint(typeof navigator === "undefined" ? "" : navigator.platform);
