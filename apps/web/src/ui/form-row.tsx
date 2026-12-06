// A labelled form row (F-707, QA-10, ADR 0098): the label, the control, an optional trailing action, then help and
// error text under the control. The row gives the control its id, the label's id (for `aria-labelledby` on a Select),
// and the ids of the help and error text to join in `aria-describedby`.
import { type JSX, type ReactNode, useId } from "react";
import "./controls.css";

export interface FormRowControl {
  readonly id: string;
  readonly labelId: string;
  readonly describedBy?: string;
  readonly invalid?: true;
  readonly required?: true;
}

export interface FormRowProps {
  readonly label: ReactNode;
  readonly id?: string;
  readonly required?: boolean;
  readonly help?: ReactNode;
  readonly error?: string | null;
  /** The error is announced as it appears (`role="alert"`). */
  readonly announce?: boolean;
  /** A trailing control such as a Remove button. */
  readonly action?: ReactNode;
  /** Label above the control instead of beside it (narrow panes). */
  readonly stacked?: boolean;
  readonly children: (control: FormRowControl) => ReactNode;
}

export function FormRow({
  label,
  id,
  required,
  help,
  error,
  announce,
  action,
  stacked,
  children,
}: FormRowProps): JSX.Element {
  const auto = useId();
  const controlId = id ?? auto;
  const labelId = `${controlId}-label`;
  const helpId = `${controlId}-help`;
  const errorId = `${controlId}-error`;
  const hasHelp = help !== undefined && help !== null && help !== false;
  const hasError = error !== undefined && error !== null && error !== "";
  const describedBy = [hasHelp ? helpId : null, hasError ? errorId : null]
    .filter((v) => v !== null)
    .join(" ");
  const control: FormRowControl = {
    id: controlId,
    labelId,
    ...(describedBy === "" ? {} : { describedBy }),
    ...(hasError ? { invalid: true as const } : {}),
    ...(required ? { required: true as const } : {}),
  };
  return (
    <div className={stacked ? "form-row form-row-stack" : "form-row"}>
      <label id={labelId} htmlFor={controlId}>
        {label}
        {required ? (
          <span className="req" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>
      {children(control)}
      {action}
      {hasHelp ? (
        <div id={helpId} className="help">
          {help}
        </div>
      ) : null}
      {hasError ? (
        <div
          id={errorId}
          className="error"
          role={announce ? "alert" : undefined}
        >
          {error}
        </div>
      ) : null}
    </div>
  );
}
