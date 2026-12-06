// A type-ahead (F-707, QA-10, ADR 0098): a text input with a listbox of matches below it, following the WAI-ARIA 1.2
// editable combobox with list autocomplete. Focus stays in the input and the active option is named by
// `aria-activedescendant`. The caller owns the text and the matches; the Combobox owns the open state and the keys.
// Its only user in F-707 is the directive picker (`alwaysOpen`, the list sits under the input); an anchored popup
// list is there for the palette search, registry and Add scope users of F-709.
import {
  Fragment,
  type JSX,
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useId,
  useRef,
  useState,
} from "react";
import "./controls.css";
import {
  OptionRows,
  optionId,
  type SelectName,
  type SelectOption,
  useScrollActive,
} from "./listbox";
import { moveActive } from "./listbox-keys";
import { useAnchoredPopup } from "./popover";

export type ComboboxProps<V extends string = string> = SelectName & {
  readonly inputValue: string;
  readonly onInputChange: (text: string) => void;
  readonly options: readonly SelectOption<V>[];
  readonly onPick: (option: SelectOption<V>) => void;
  /** The name of the list of matches. */
  readonly listLabel: string;
  /** The list is always shown under the input (no popup). */
  readonly alwaysOpen?: boolean;
  readonly id?: string;
  readonly placeholder?: string;
  readonly status?: "idle" | "loading" | "error";
  readonly errorText?: string;
  readonly onRetry?: () => void;
  readonly emptyText?: ReactNode;
  readonly countText?: (n: number) => string;
  readonly renderOption?: (option: SelectOption<V>, query: string) => ReactNode;
  readonly className?: string;
  readonly disabled?: boolean;
  /** Focus the input when it mounts (a picker opened by a button). */
  readonly autoFocus?: boolean;
  /** The `data-field` of the input, for a form that marks and focuses fields by name. */
  readonly field?: string;
  /** Open the list when the input is clicked (a field with suggestions); typing and Alt+Down open it too. */
  readonly openOnFocus?: boolean;
  readonly describedBy?: string;
  readonly invalid?: boolean;
  /** Escape clears the text (a search box); a value field leaves it and lets Escape close the dialog. Default true. */
  readonly clearOnEscape?: boolean;
};

const defaultCount = (n: number): string =>
  n === 1 ? "1 result" : `${n} results`;

/** `text` with each word of `query` that occurs in it wrapped in <mark>, case-insensitively. */
export function highlightMatch(text: string, query: string): ReactNode {
  const words = [...new Set(query.toLowerCase().split(/\s+/).filter(Boolean))]
    .sort((a, b) => b.length - a.length)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (words.length === 0) return text;
  const parts = text.split(new RegExp(`(${words.join("|")})`, "i"));
  return (
    <Fragment>
      {parts.map((part, i) =>
        // the odd parts are the captured matches
        i % 2 === 1 ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: the parts are positional and never reordered
          <mark key={i}>{part}</mark>
        ) : (
          part
        ),
      )}
    </Fragment>
  );
}

export function Combobox<V extends string>(
  props: ComboboxProps<V>,
): JSX.Element {
  const {
    inputValue,
    onInputChange,
    options,
    onPick,
    listLabel,
    alwaysOpen = false,
    placeholder,
    status = "idle",
    errorText,
    onRetry,
    emptyText = "No results.",
    countText = defaultCount,
    renderOption,
    className,
    disabled,
    autoFocus,
    field,
    openOnFocus = false,
    describedBy,
    invalid,
    clearOnEscape = true,
  } = props;
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const isOpen = alwaysOpen || open;
  const dismiss = useCallback(() => setOpen(false), []);
  const placed = useAnchoredPopup(
    inputRef,
    listRef,
    open && !alwaysOpen,
    dismiss,
  );
  const current = Math.min(active, Math.max(options.length - 1, 0));
  useScrollActive(listRef, listId, current, isOpen);
  const pick = (index: number) => {
    const o = options[index];
    if (o && !o.disabled) onPick(o);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.ctrlKey || event.metaKey) return;
    const take = () => {
      event.preventDefault();
      event.stopPropagation();
    };
    switch (event.key) {
      case "ArrowDown":
        take();
        if (event.altKey || !isOpen) {
          setOpen(true);
          if (!isOpen) setActive(moveActive(options, -1, "next"));
        } else setActive(moveActive(options, current, "next"));
        break;
      case "ArrowUp":
        take();
        if (event.altKey) setOpen(false);
        else if (!isOpen) {
          setOpen(true);
          setActive(moveActive(options, -1, "previous"));
        } else setActive(moveActive(options, current, "previous"));
        break;
      case "Enter":
        // Enter here picks; it never submits the form or popup around it
        event.preventDefault();
        if (isOpen) pick(current);
        break;
      case "Escape":
        if (open && !alwaysOpen) {
          take();
          setOpen(false);
        } else if (clearOnEscape && inputValue !== "") {
          take();
          onInputChange("");
        }
        // otherwise it propagates, so a dialog around it still closes
        break;
    }
  };

  const showRows = options.length > 0;
  return (
    <div className={`combobox${className ? ` ${className}` : ""}`}>
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        id={props.id}
        data-field={field}
        autoComplete="off"
        spellCheck={false}
        aria-expanded={isOpen}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={
          isOpen && showRows ? optionId(listId, current) : undefined
        }
        aria-label={props["aria-label"]}
        aria-labelledby={props["aria-labelledby"]}
        aria-describedby={describedBy}
        aria-invalid={invalid ? true : undefined}
        placeholder={placeholder}
        disabled={disabled}
        // biome-ignore lint/a11y/noAutofocus: the caller asks for it when a button has just opened the list
        autoFocus={autoFocus}
        value={inputValue}
        onChange={(event) => {
          setOpen(true);
          setActive(moveActive(options, -1, "next"));
          onInputChange(event.target.value);
        }}
        onKeyDown={onKeyDown}
        onClick={
          openOnFocus
            ? () => {
                if (!open) {
                  const at = options.findIndex((o) => o.value === inputValue);
                  setActive(at < 0 ? 0 : at);
                }
                setOpen(true);
              }
            : undefined
        }
        onBlur={(event) => {
          if (!listRef.current?.contains(event.relatedTarget as Node))
            setOpen(false);
        }}
      />
      <div
        ref={listRef}
        role="listbox"
        id={listId}
        popover={alwaysOpen ? undefined : "manual"}
        hidden={!isOpen}
        aria-label={listLabel}
        className={alwaysOpen ? "listbox is-inline" : "listbox"}
        data-placement={alwaysOpen ? undefined : placed.placement}
        style={alwaysOpen ? undefined : placed.style}
        onMouseDown={(event) => event.preventDefault()}
      >
        <OptionRows
          options={options}
          listId={listId}
          activeIndex={current}
          showCheck={false}
          // the active option is the one Enter picks, as the ARIA 1.2 pattern marks it
          isSelected={(_, i) => i === current}
          onChoose={(i) => {
            pick(i);
            inputRef.current?.focus();
          }}
          onHover={setActive}
          renderLabel={
            renderOption
              ? (o) => renderOption(o, inputValue)
              : (o) => highlightMatch(o.label, inputValue)
          }
        />
      </div>
      {isOpen && status === "loading" ? (
        <div className="listbox-status" role="status">
          Loading…
        </div>
      ) : null}
      {isOpen && status === "error" ? (
        <div className="listbox-status" role="alert">
          {errorText ?? "Couldn't load the results."}{" "}
          {onRetry ? (
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              onClick={onRetry}
            >
              Retry
            </button>
          ) : null}
        </div>
      ) : null}
      {isOpen && status === "idle" && !showRows ? emptyText : null}
      <span className="visually-hidden" role="status" aria-live="polite">
        {isOpen && status === "idle" ? countText(options.length) : ""}
      </span>
    </div>
  );
}
