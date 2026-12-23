// An icon-only button (F-707, QA-10, ADR 0098): always named by `aria-label`, with the shared tooltip showing the name
// and its shortcut. The icon is decorative. Where the button is disabled for a reason, `tooltip` carries it and the
// button keeps the native `disabled` (nothing to focus, so the reason shows on hover).
import type { ButtonHTMLAttributes, JSX, ReactNode, Ref } from "react";
import "./controls.css";
import { Tooltip } from "./tooltip";
import type { TooltipSide } from "./tooltip-placement";

export interface IconButtonProps
  extends Omit<
    ButtonHTMLAttributes<HTMLButtonElement>,
    "aria-label" | "children" | "title" | "type"
  > {
  /** The accessible name. */
  readonly label: string;
  readonly icon: ReactNode;
  /** The tooltip text when it should say more than `label`. */
  readonly tooltip?: string;
  readonly shortcut?: string;
  readonly pressed?: boolean;
  readonly size?: "sm" | "md";
  readonly variant?: "ghost" | "outline";
  readonly tooltipSide?: TooltipSide;
  /** Hover delay of the tooltip in ms (default the tooltip's own). */
  readonly tooltipDelay?: number;
  readonly ref?: Ref<HTMLButtonElement>;
}

export function IconButton({
  label,
  icon,
  tooltip,
  shortcut,
  pressed,
  size = "md",
  variant = "ghost",
  tooltipSide = "top",
  tooltipDelay,
  className,
  ref,
  ...rest
}: IconButtonProps): JSX.Element {
  const classes = [
    "icon-btn",
    size === "sm" ? "icon-btn-sm" : "",
    variant === "outline" ? "icon-btn-outline" : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <Tooltip
      text={tooltip ?? label}
      shortcut={shortcut}
      side={tooltipSide}
      delay={tooltipDelay}
    >
      <button
        {...rest}
        ref={ref}
        type="button"
        className={classes}
        aria-label={label}
        aria-pressed={pressed}
        aria-keyshortcuts={rest["aria-keyshortcuts"] ?? shortcut}
      >
        {icon}
      </button>
    </Tooltip>
  );
}
