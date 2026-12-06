import { type JSX, useRef, useState } from "react";
import { type ThemeChoice, themeStore, useTheme } from "../theme/theme-store";
import { ActionIcon } from "../ui/action-icons";
import { ContextMenu, type MenuAction } from "../ui/context-menu";
import { IconButton } from "../ui/icon-button";

const OPTIONS: readonly { value: ThemeChoice; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
];

/** Light, Dark or System (F-706, ADR 0098, ADR 0103): a moon button that opens a menu of three checked choices. */
export function ThemeControl(): JSX.Element {
  const choice = useTheme((s) => s.choice);
  const button = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const items: MenuAction[] = OPTIONS.map((o) => ({
    id: o.value,
    label: o.label,
    checked: choice === o.value,
    run: () => themeStore.getState().setChoice(o.value),
  }));
  return (
    <>
      <IconButton
        ref={button}
        className="theme-control"
        label="Theme"
        icon={<ActionIcon name="moon" />}
        aria-haspopup="menu"
        aria-expanded={at !== null}
        tooltipSide="bottom"
        onClick={() => {
          const box = button.current?.getBoundingClientRect();
          setAt(
            at !== null || box === undefined
              ? null
              : { x: box.right - 160, y: box.bottom + 4 },
          );
        }}
      />
      {at === null ? null : (
        <ContextMenu
          items={items}
          at={at}
          label="Theme"
          onClose={() => setAt(null)}
        />
      )}
    </>
  );
}
