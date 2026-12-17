// The shared head and footer of every dialog (F-712, ADR 0103), and the rule for where focus starts. The head is the
// title and a × that does what Escape does; the footer is an optional hint at the left and the actions at the right.
import { type JSX, type ReactNode, useRef } from "react";
import { DialogClose } from "./dialog-close";

export function DialogHead({
  titleId,
  title,
  onClose,
  closeDisabled,
}: {
  readonly titleId: string;
  readonly title: ReactNode;
  /** The same path as Escape (the dialog's cancel); closes the enclosing dialog when not given. */
  readonly onClose?: () => void;
  readonly closeDisabled?: boolean;
}): JSX.Element {
  const head = useRef<HTMLDivElement>(null);
  return (
    <div className="dialog-head" ref={head}>
      <h2 id={titleId}>{title}</h2>
      <DialogClose
        onClick={onClose ?? (() => head.current?.closest("dialog")?.close())}
        disabled={closeDisabled}
      />
    </div>
  );
}

export function DialogFooter({
  hint,
  children,
  className,
}: {
  readonly hint?: ReactNode;
  readonly children: ReactNode;
  readonly className?: string;
}): JSX.Element {
  return (
    <div
      className={className ? `dialog-buttons ${className}` : "dialog-buttons"}
    >
      {hint ? <span className="dialog-hint">{hint}</span> : null}
      {children}
    </div>
  );
}

const FOCUSABLE =
  'input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

/** Focuses `[data-autofocus]`, else the first focusable in `.dialog-body`, else the footer's first button, else the body or the dialog itself; never the head's ×. */
export function focusInitial(dialog: HTMLDialogElement): void {
  const control =
    dialog.querySelector<HTMLElement>("[data-autofocus]") ??
    dialog.querySelector<HTMLElement>(`.dialog-body :is(${FOCUSABLE})`) ??
    dialog.querySelector<HTMLElement>(".dialog-buttons button:not([disabled])");
  const target =
    control ?? dialog.querySelector<HTMLElement>(".dialog-body") ?? dialog;
  // only a container needs the tabindex; a control keeps its place in the tab order (Cancel in Delete project)
  if (control === null && !target.hasAttribute("tabindex"))
    target.tabIndex = -1;
  target.focus();
}
