// The rows of a listbox and a listbox that sits on the page (F-707, QA-10, QA-11). `OptionRows` is presentational and
// shared by the Select, the Combobox and `Listbox`; `Listbox` replaces a native list box: one focusable `role="listbox"`
// whose selection follows the arrow keys and which activates on Enter or double-click.
import {
  type CSSProperties,
  Fragment,
  type JSX,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
} from "react";
import { CheckIcon } from "../shell/icons";
import "./controls.css";
import {
  createTypeahead,
  type ListMove,
  moveActive,
  typeaheadMatch,
} from "./listbox-keys";

export interface SelectOption<V extends string = string> {
  readonly value: V;
  readonly label: string;
  readonly description?: string;
  readonly disabled?: boolean;
  readonly group?: string;
}

export type SelectName =
  | { readonly "aria-label": string; readonly "aria-labelledby"?: never }
  | { readonly "aria-labelledby": string; readonly "aria-label"?: never };

export const optionId = (listId: string, index: number): string =>
  `${listId}-o${index}`;

interface OptionRowsProps<V extends string> {
  readonly options: readonly SelectOption<V>[];
  readonly listId: string;
  readonly activeIndex: number;
  readonly isSelected: (option: SelectOption<V>, index: number) => boolean;
  readonly onChoose: (index: number) => void;
  readonly onActivate?: (index: number) => void;
  readonly onHover?: (index: number) => void;
  readonly renderLabel?: (option: SelectOption<V>) => ReactNode;
  /** A check mark on the selected row; a combobox's active row isn't a chosen one. Default true. */
  readonly showCheck?: boolean;
}

export function OptionRows<V extends string>({
  options,
  listId,
  activeIndex,
  isSelected,
  onChoose,
  onActivate,
  onHover,
  renderLabel,
  showCheck = true,
}: OptionRowsProps<V>): JSX.Element {
  const rows: ReactNode[] = [];
  let lastGroup: string | undefined;
  options.forEach((o, i) => {
    if (o.group !== undefined && o.group !== lastGroup) {
      rows.push(
        <div
          key={`group-${o.group}`}
          role="presentation"
          className="option-group"
        >
          {o.group}
        </div>,
      );
    }
    lastGroup = o.group;
    const selected = isSelected(o, i);
    rows.push(
      // biome-ignore lint/a11y/useKeyWithClickEvents: the listbox owner handles keys through aria-activedescendant
      // biome-ignore lint/a11y/useFocusableInteractive: focus stays on the listbox or trigger
      <div
        key={o.value}
        role="option"
        id={optionId(listId, i)}
        data-value={o.value}
        aria-selected={selected}
        aria-disabled={o.disabled ? true : undefined}
        className={i === activeIndex ? "option is-active" : "option"}
        onClick={() => {
          if (!o.disabled) onChoose(i);
        }}
        onDoubleClick={() => {
          if (!o.disabled) onActivate?.(i);
        }}
        onMouseMove={() => {
          if (!o.disabled && i !== activeIndex) onHover?.(i);
        }}
      >
        {showCheck ? (
          <span className="check">{selected ? <CheckIcon /> : null}</span>
        ) : null}
        <span className="option-label">
          {renderLabel ? renderLabel(o) : o.label}
        </span>
        {o.description === undefined ? null : (
          <span className="option-desc">{o.description}</span>
        )}
      </div>,
    );
  });
  return <Fragment>{rows}</Fragment>;
}

/** Scrolls the active option into view when the active index changes. */
export function useScrollActive(
  listRef: { readonly current: HTMLElement | null },
  listId: string,
  activeIndex: number,
  open = true,
): void {
  useEffect(() => {
    if (!open || activeIndex < 0) return;
    const el = listRef.current?.querySelector(
      `[id="${optionId(listId, activeIndex)}"]`,
    ) as HTMLElement | null;
    el?.scrollIntoView?.({ block: "nearest" });
  }, [listRef, listId, activeIndex, open]);
}

export type ListboxProps<V extends string = string> = SelectName & {
  readonly options: readonly SelectOption<V>[];
  readonly value: V;
  readonly onChange: (value: V) => void;
  /** Enter or a double-click on an option. */
  readonly onActivate?: (value: V) => void;
  /** Rows visible before it scrolls. */
  readonly rows?: number;
  readonly id?: string;
  readonly "aria-describedby"?: string;
  readonly className?: string;
};

export function Listbox<V extends string>(props: ListboxProps<V>): JSX.Element {
  const {
    options,
    value,
    onChange,
    onActivate,
    rows = 6,
    id,
    className,
  } = props;
  const listId = useId();
  const ref = useRef<HTMLDivElement | null>(null);
  const typeahead = useRef(createTypeahead());
  const selected = options.findIndex((o) => o.value === value);
  useScrollActive(ref, id ?? listId, selected);
  const baseId = id ?? listId;
  const set = (i: number) => {
    const o = options[i];
    if (o && !o.disabled && o.value !== value) onChange(o.value);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const moves: Record<string, ListMove> = {
      ArrowDown: "next",
      ArrowUp: "previous",
      Home: "first",
      End: "last",
      PageDown: "pageDown",
      PageUp: "pageUp",
    };
    const move = moves[event.key];
    if (move !== undefined) {
      event.preventDefault();
      set(moveActive(options, selected, move));
    } else if (event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      const o = options[selected];
      if (o && !o.disabled) onActivate?.(o.value);
    } else if (event.key.length === 1) {
      event.preventDefault();
      const buffer = typeahead.current.push(event.key, Date.now());
      const hit = typeaheadMatch(options, selected, buffer);
      if (hit >= 0) set(hit);
    }
  };
  return (
    <div
      ref={ref}
      role="listbox"
      id={baseId}
      tabIndex={0}
      className={`listbox is-inline${className ? ` ${className}` : ""}`}
      style={{ "--rows": rows } as CSSProperties}
      aria-label={props["aria-label"]}
      aria-labelledby={props["aria-labelledby"]}
      aria-describedby={props["aria-describedby"]}
      aria-activedescendant={
        selected >= 0 ? optionId(baseId, selected) : undefined
      }
      onKeyDown={onKeyDown}
    >
      <OptionRows
        options={options}
        listId={baseId}
        activeIndex={selected}
        isSelected={(_, i) => i === selected}
        onChoose={set}
        onActivate={(i) => {
          const o = options[i];
          if (o) onActivate?.(o.value);
        }}
      />
    </div>
  );
}
