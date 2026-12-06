// A small modal asking for a few values (F-601): the pattern of a selector, a profile's name, a plugin, a parameter.
// A refusal shows inline and the dialog stays open (QA-10, QA-11).
import {
  type FormEvent,
  type JSX,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { useModal } from "../project/project-dialogs";
import { DialogFooter, DialogHead } from "../ui/dialog-frame";
import { Select } from "../ui/select";

export interface PromptField {
  readonly name: string;
  readonly label: string;
  readonly options?: readonly {
    readonly value: string;
    readonly label: string;
  }[];
  readonly help?: string;
}

function FieldInput({
  field,
  first,
  value,
  invalid,
  onChange,
}: {
  readonly field: PromptField;
  readonly first: boolean;
  readonly value: string;
  readonly invalid: boolean;
  readonly onChange: (value: string) => void;
}): JSX.Element {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  // the dialog opens to type its first value
  useEffect(() => {
    if (first) input.current?.focus();
  }, [first]);
  return (
    <div className="dialog-field">
      <label id={`${id}-label`} htmlFor={id}>
        {field.label}
      </label>
      {field.options === undefined ? (
        <input
          ref={input}
          id={id}
          type="text"
          value={value}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={invalid}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <Select
          id={id}
          aria-labelledby={`${id}-label`}
          value={value}
          options={field.options}
          onChange={onChange}
        />
      )}
      {field.help === undefined ? null : (
        <span className="muted">{field.help}</span>
      )}
    </div>
  );
}

export function PromptDialog({
  title,
  fields,
  check,
  onSubmit,
  onClose,
}: {
  readonly title: string;
  readonly fields: readonly PromptField[];
  /** The problem with these values, or null. */
  readonly check?: (values: Readonly<Record<string, string>>) => string | null;
  /** Applies them; the refusal's message, or null when applied. */
  readonly onSubmit: (
    values: Readonly<Record<string, string>>,
  ) => Promise<string | null>;
  readonly onClose: () => void;
}): JSX.Element {
  const modal = useModal(onClose);
  const titleId = useId();
  const [values, setValues] = useState<Record<string, string>>(
    Object.fromEntries(
      fields.map((f) => [f.name, f.options?.[0]?.value ?? ""]),
    ),
  );
  const problem = modal.error;
  const send = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    const found = check?.(values) ?? null;
    if (found !== null) {
      modal.setError(found);
      return;
    }
    await modal.run(async () => {
      const refused = await onSubmit(values);
      if (refused !== null) throw new Error(refused);
    });
  };
  return (
    <dialog
      ref={modal.ref}
      className="dialog dialog-sm"
      aria-labelledby={titleId}
      onClose={onClose}
    >
      <form onSubmit={send}>
        <DialogHead
          titleId={titleId}
          title={title}
          onClose={() => modal.ref.current?.close()}
        />
        <div className="dialog-body">
          {fields.map((f, i) => (
            <FieldInput
              key={f.name}
              field={f}
              first={i === 0}
              value={values[f.name] ?? ""}
              invalid={problem !== null}
              onChange={(value) => {
                setValues({ ...values, [f.name]: value });
                modal.setError(null);
              }}
            />
          ))}
          {problem === null ? null : (
            <p className="dialog-error" role="alert">
              {problem}
            </p>
          )}
        </div>
        <DialogFooter>
          <button
            className="btn btn-secondary"
            type="button"
            onClick={() => modal.ref.current?.close()}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={modal.busy}
          >
            Add
          </button>
        </DialogFooter>
      </form>
    </dialog>
  );
}
