import type { JSX } from "react";
import { type ThemeChoice, themeStore, useTheme } from "../theme/theme-store";
import { Segmented } from "../ui/segmented";

const OPTIONS: readonly { value: ThemeChoice; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
];

/** Light, Dark or System (F-706, ADR 0098), as a segmented control (F-707). */
export function ThemeControl(): JSX.Element {
  const choice = useTheme((s) => s.choice);
  return (
    <Segmented
      aria-label="Theme"
      className="theme-control"
      options={OPTIONS}
      value={choice}
      onChange={(value) => themeStore.getState().setChoice(value)}
    />
  );
}
