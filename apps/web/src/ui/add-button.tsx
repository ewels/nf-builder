// An "Add …" button (F-715): a small ghost button in the accent colour with a plus.
import type { JSX, Ref } from "react";
import { GlyphIcon } from "../shell/icons";
import "./button.css";

export interface AddButtonProps {
  readonly label: string;
  readonly onClick: () => void;
  readonly disabled?: boolean;
  readonly className?: string;
  readonly ref?: Ref<HTMLButtonElement>;
}

export function AddButton({
  label,
  onClick,
  disabled,
  className,
  ref,
}: AddButtonProps): JSX.Element {
  return (
    <button
      ref={ref}
      type="button"
      className={["btn btn-ghost btn-sm btn-add", className ?? ""]
        .filter(Boolean)
        .join(" ")}
      disabled={disabled}
      onClick={onClick}
    >
      <GlyphIcon name="plus" />
      {label}
    </button>
  );
}
