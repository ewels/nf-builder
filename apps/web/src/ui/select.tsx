// A custom select (F-707, QA-10, ADR 0098): a combobox button that opens a listbox of options with descriptions, groups
// and disabled entries, following the WAI-ARIA select-only combobox pattern. Focus stays on the trigger; the list is
// named only while open so a label lookup finds one control. The list renders in place, in the top layer where the
// browser can (see popover.ts), so it works inside a modal dialog.
//
// Never put a Select inside a <label>: a click on the label would reach the trigger twice. Name it with `aria-label`,
// or `aria-labelledby` (a FormRow gives its label an id).
import {
  type JSX,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
  useCallback,
  useId,
  useRef,
  useState,
} from "react";
import { ChevronIcon } from "../shell/icons";
import "./controls.css";
import {
  OptionRows,
  optionId,
  type SelectName,
  type SelectOption,
  useScrollActive,
} from "./listbox";
import {
  createTypeahead,
  moveActive,
  selectKeyAction,
  typeaheadMatch,
} from "./listbox-keys";
import { useAnchoredPopup } from "./popover";

export type { SelectOption } from "./listbox";

export type SelectProps<V extends string = string> = SelectName & {
  readonly value: V;
  readonly options: readonly SelectOption<V>[];
  readonly onChange: (value: V) => void;
  readonly id?: string;
  readonly "aria-describedby"?: string;
  readonly "aria-invalid"?: boolean;
  readonly "aria-required"?: boolean;
  readonly "data-field"?: string;
  readonly disabled?: boolean;
  readonly readOnly?: boolean;
  readonly placeholder?: string;
  readonly mono?: boolean;
  readonly className?: string;
  readonly ref?: Ref<HTMLButtonElement>;
  /** How an option reads, in the trigger and in the list; its `label` stays what typing matches. */
  readonly renderLabel?: (option: SelectOption<V>) => ReactNode;
};

const TYPING_MS = 500;

export function Select<V extends string>(props: SelectProps<V>): JSX.Element {
  const {
    value,
    options,
    onChange,
    disabled,
    readOnly,
    placeholder,
    mono,
    className,
    ref,
    renderLabel,
  } = props;
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const typeahead = useRef(createTypeahead(TYPING_MS));
  const lastTyped = useRef(Number.NEGATIVE_INFINITY);
  const setTrigger = useCallback(
    (el: HTMLButtonElement | null) => {
      triggerRef.current = el;
      if (typeof ref === "function") ref(el);
      else if (ref) ref.current = el;
    },
    [ref],
  );
  const close = useCallback(() => {
    setOpen(false);
    typeahead.current.reset();
  }, []);
  const placed = useAnchoredPopup(triggerRef, listRef, open, close);
  useScrollActive(listRef, listId, active, open);

  const selectedIndex = options.findIndex((o) => o.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined;
  const openAt = (index: number) => {
    setActive(index);
    setOpen(true);
  };
  const choose = (index: number) => {
    const o = options[index];
    if (o?.disabled) return;
    close();
    if (o && o.value !== value) onChange(o.value);
  };
  const onSelectedIndex = () =>
    selectedIndex >= 0 && !options[selectedIndex]?.disabled
      ? selectedIndex
      : moveActive(options, -1, "first");

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled || readOnly) return;
    const typing = Date.now() - lastTyped.current < TYPING_MS;
    const action = selectKeyAction(event, open, typing);
    if (action === null) return;
    const swallow = () => {
      event.preventDefault();
      event.stopPropagation();
    };
    switch (action.kind) {
      case "open":
        swallow();
        openAt(
          action.active === "selected"
            ? onSelectedIndex()
            : moveActive(
                options,
                -1,
                action.active === "first" ? "first" : "last",
              ),
        );
        break;
      case "move":
        swallow();
        setActive(moveActive(options, active, action.move));
        break;
      case "choose":
        // Tab keeps its default, so focus moves on after the choice
        if (!action.thenTab) swallow();
        if (active >= 0) choose(active);
        else close();
        break;
      case "close":
        swallow();
        close();
        break;
      case "type": {
        swallow();
        const now = Date.now();
        lastTyped.current = now;
        const buffer = typeahead.current.push(action.char, now);
        const hit = typeaheadMatch(
          options,
          open ? active : selectedIndex,
          buffer,
        );
        if (hit >= 0) openAt(hit);
        break;
      }
    }
  };

  return (
    <>
      <button
        ref={setTrigger}
        type="button"
        role="combobox"
        id={props.id}
        className={["select-trigger", mono ? "is-mono" : "", className ?? ""]
          .filter(Boolean)
          .join(" ")}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={
          open && active >= 0 ? optionId(listId, active) : undefined
        }
        aria-label={props["aria-label"]}
        aria-labelledby={props["aria-labelledby"]}
        aria-describedby={props["aria-describedby"]}
        aria-invalid={props["aria-invalid"] ? true : undefined}
        aria-required={props["aria-required"] ? true : undefined}
        aria-readonly={readOnly ? true : undefined}
        data-field={props["data-field"]}
        data-value={value}
        disabled={disabled}
        onClick={() => {
          if (readOnly) return;
          if (open) close();
          else openAt(onSelectedIndex());
        }}
        onKeyDown={onKeyDown}
        onKeyUp={(event) => {
          // Space activates a button on key up; the key down already acted
          if (event.key === " ") event.preventDefault();
        }}
        onBlur={(event) => {
          if (open && !listRef.current?.contains(event.relatedTarget as Node))
            close();
        }}
      >
        <span
          className={
            selected === undefined && value === ""
              ? "select-label is-placeholder"
              : "select-label"
          }
        >
          {selected !== undefined
            ? (renderLabel?.(selected) ?? selected.label)
            : (placeholder ?? "")}
        </span>
        <span className="select-chevron">
          <ChevronIcon direction="down" />
        </span>
      </button>
      <div
        ref={listRef}
        role="listbox"
        id={listId}
        popover="manual"
        hidden={!open}
        className="listbox"
        data-placement={placed.placement}
        style={placed.style}
        aria-label={open ? props["aria-label"] : undefined}
        aria-labelledby={open ? props["aria-labelledby"] : undefined}
        onMouseDown={(event) => event.preventDefault()}
      >
        <OptionRows
          options={options}
          listId={listId}
          renderLabel={renderLabel}
          activeIndex={open ? active : -1}
          isSelected={(_, i) => i === selectedIndex}
          onChoose={(i) => {
            choose(i);
            triggerRef.current?.focus();
          }}
          onHover={setActive}
        />
      </div>
    </>
  );
}
