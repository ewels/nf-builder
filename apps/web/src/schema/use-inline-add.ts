// The state of an inline add form (F-715): a button that opens a name field, focused; closing it puts the focus back on
// the button. Shared by Add group and Add parameter.
import { type RefObject, useEffect, useRef, useState } from "react";

export interface InlineAdd {
  readonly open: boolean;
  readonly start: () => void;
  readonly text: string;
  readonly setText: (text: string) => void;
  readonly button: RefObject<HTMLButtonElement | null>;
  readonly input: RefObject<HTMLInputElement | null>;
  /** Closes the form, clears the text and returns the focus to the button. */
  readonly close: () => void;
}

export function useInlineAdd(onClose?: () => void): InlineAdd {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const button = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const closed = useRef(false);
  useEffect(() => {
    if (open) input.current?.focus();
    else if (closed.current) {
      closed.current = false;
      button.current?.focus();
    }
  }, [open]);
  const close = (): void => {
    closed.current = true;
    setOpen(false);
    setText("");
    onClose?.();
  };
  return {
    open,
    start: () => setOpen(true),
    text,
    setText,
    button,
    input,
    close,
  };
}
