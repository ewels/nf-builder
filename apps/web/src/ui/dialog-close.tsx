// The × close of a dialog's head (F-711, ADR 0103): an icon button named "Close" with the Escape shortcut in its tooltip.
// Every dialog's head carries one (F-712 shares it through the dialog head).
import type { JSX } from "react";
import { GlyphIcon } from "../shell/icons";
import { IconButton } from "./icon-button";

export function DialogClose({
  onClick,
  disabled,
}: {
  readonly onClick: () => void;
  readonly disabled?: boolean;
}): JSX.Element {
  return (
    <IconButton
      label="Close"
      shortcut="Escape"
      icon={<GlyphIcon name="close" />}
      disabled={disabled}
      onClick={onClick}
    />
  );
}
