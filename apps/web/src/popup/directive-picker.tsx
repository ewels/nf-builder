// The directive picker of the edit popup (F-303, UX-41, UX-70): a compact menu under the Add directive button with a search
// box. The directives people use most come first; each row has the name and a few words on what it does. Typing filters
// by name and summary; the arrow keys move and Enter adds the active one. Escape or a click outside closes it.
import type { DirectiveChoice } from "@nf-builder/engine";
import {
  type JSX,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { Combobox, highlightMatch } from "../ui/combobox";
import type { SelectOption } from "../ui/listbox";
import { useAnchoredPopup } from "../ui/popover";

/** The directives that sit in the process itself, by how many nf-core modules use them (December 2026: container, label
 * and tag in 97 to 100%, conda in 96%, every other directive under 1%). Resources such as cpus, memory and time belong
 * in the config, keyed by label. */
const COMMON = ["container", "label", "tag", "conda"];

/** A few words from the language server's summary: "The cpus directive allows you to define…" gives "Define…". */
export function shortSummary(summary: string): string {
  let s = summary.replace(/[*`]/g, "").trim();
  s = s.replace(
    /^the\s+\S+\s+directive\s+(allows you to|lets you|can be used to|is used to|is used for|specifies|defines|sets|determines|indicates)\s*/i,
    (_m, verb: string) =>
      /^(specifies|defines|sets|determines|indicates)$/i.test(verb)
        ? `${verb[0]?.toUpperCase()}${verb.slice(1).toLowerCase()} `
        : "",
  );
  // "allows for the definition of the dependencies" and "allows the usage of any option" read as Define and Use
  s = s
    .replace(
      /^the\s+\S+\s+directive\s+allows\s+for\s+the\s+definition\s+of\s+/i,
      "Define ",
    )
    .replace(/^the\s+\S+\s+directive\s+allows\s+the\s+usage\s+of\s+/i, "Use ");
  // "e.g." and "i.e." end no sentence; their asides are dropped from the one-line summary
  const sentence = (s.split(/(?<=[.;:])(?<!\b[ei]\.[ge]\.)\s/)[0] ?? s)
    .replace(/\s*\((?:e\.g\.|i\.e\.)[^)]*\)/g, "")
    .replace(/,?\s*\b(?:e\.g\.|i\.e\.).*$/, "");
  const words = sentence.replace(/[.;:]$/, "");
  return words.length > 0
    ? `${words[0]?.toUpperCase()}${words.slice(1)}`
    : words;
}

export function DirectivePicker({
  choices,
  present = [],
  anchor,
  onPick,
  onClose,
}: {
  readonly choices: readonly DirectiveChoice[];
  /** The directives the process already has; they sink to the end. */
  readonly present?: readonly string[];
  /** The Add directive button the menu hangs from. */
  readonly anchor?: RefObject<HTMLElement | null>;
  readonly onPick: (choice: DirectiveChoice) => void;
  /** Escape on an empty search, or a click outside: the picker is not wanted any more. */
  readonly onClose: () => void;
}): JSX.Element {
  const id = useId();
  const [query, setQuery] = useState("");
  const menu = useRef<HTMLDivElement>(null);
  const noAnchor = useRef<HTMLElement>(null);
  const close = useCallback(() => onClose(), [onClose]);
  const placed = useAnchoredPopup(anchor ?? noAnchor, menu, true, close, {
    matchWidth: false,
    align: "end",
    maxHeight: 360,
  });
  // the search box takes the focus once the menu is shown (autoFocus can run while the popover is still hidden)
  useEffect(() => {
    menu.current?.querySelector<HTMLInputElement>("input")?.focus();
  }, []);
  const ordered = useMemo(() => {
    const rank = (c: DirectiveChoice) => {
      const i = COMMON.indexOf(c.name);
      return i === -1 ? COMMON.length : i;
    };
    return [...choices].sort(
      (a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name),
    );
  }, [choices]);
  const matches = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return ordered.filter((c) =>
      words.every(
        (w) =>
          c.name.toLowerCase().includes(w) ||
          c.summary.toLowerCase().includes(w),
      ),
    );
  }, [ordered, query]);
  const grouped = query.trim() === "";
  const options: SelectOption[] = matches.map((c) => ({
    value: c.name,
    label: c.name,
    group: grouped
      ? COMMON.includes(c.name)
        ? "Common"
        : "All directives"
      : undefined,
  }));
  const summaryOf = (name: string) =>
    shortSummary(choices.find((c) => c.name === name)?.summary ?? "");
  return (
    // the keys are the Combobox's inside; this only sees an Escape the Combobox left alone
    // biome-ignore lint/a11y/noStaticElementInteractions: see above
    <div
      ref={menu}
      className="directive-picker"
      // where the Popover API is missing the menu is fixed in place (and stays focusable)
      popover={
        typeof HTMLElement !== "undefined" &&
        "showPopover" in HTMLElement.prototype
          ? "manual"
          : undefined
      }
      style={placed.style}
      onKeyDown={(event) => {
        // the Combobox keeps Escape while there is text to clear; an empty search reaches here
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
    >
      <Combobox
        id={`${id}-search`}
        aria-label="Add a directive"
        autoFocus
        listLabel="Directives"
        alwaysOpen
        placeholder="Search directives"
        inputValue={query}
        onInputChange={setQuery}
        options={options}
        onPick={(o) => {
          const choice = matches.find((c) => c.name === o.value);
          if (choice !== undefined) onPick(choice);
        }}
        renderOption={(o, q) => (
          <>
            <span className="directive-name">
              {highlightMatch(o.label, q)}
              {present.includes(o.value) ? (
                <span className="directive-present">added</span>
              ) : null}
            </span>
            <span className="directive-summary">
              {highlightMatch(summaryOf(o.value), q)}
            </span>
          </>
        )}
        emptyText={<p className="directive-none">No directives match.</p>}
        countText={(n) => (n === 1 ? "1 directive" : `${n} directives`)}
      />
    </div>
  );
}
