import type { JSX } from "react";
import { type ThemeChoice, themeStore, useTheme } from "../theme/theme-store";

const OPTIONS: readonly { value: ThemeChoice; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
];

/** Light, Dark or System (F-706, ADR 0098). Native radios; F-707's Segmented replaces them. */
export function ThemeControl(): JSX.Element {
  const choice = useTheme((s) => s.choice);
  return (
    <div role="radiogroup" aria-label="Theme" className="theme-control">
      {OPTIONS.map((option) => (
        <label key={option.value} className="theme-option">
          <input
            type="radio"
            name="theme"
            value={option.value}
            checked={choice === option.value}
            onChange={() => themeStore.getState().setChoice(option.value)}
          />
          {option.label}
        </label>
      ))}
    </div>
  );
}
