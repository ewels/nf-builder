import {
  type Diagnostic,
  type DocumentationTarget,
  filterProblemGroups,
  type ProblemFilter,
  type ProblemSections,
  type ProblemsView,
  problemKey,
} from "@nf-builder/engine";
import {
  type JSX,
  type KeyboardEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { plural } from "../import/import-summary";
import { focusTarget } from "../project/focus-target";
import { useProjects } from "../project/project-store";
import { useReadOnly } from "../read-only/read-only-store";
import { ChevronIcon, GlyphIcon } from "../shell/icons";
import { PROBLEMS_PANEL_ID, statusLinkId } from "../shell/status-bar";
import { ActionIcon } from "../ui/action-icons";
import { IconButton } from "../ui/icon-button";
import { Segmented } from "../ui/segmented";
import { EmptyState } from "../ui/state";
import { focusAfterFix, nextRowFocus, type RowFocus } from "./problem-keys";
import { ProblemRow } from "./problem-row";
import { groupKey, useProblems } from "./problems-store";
import { QuotedText } from "./quoted-text";
import "./problems.css";

const VIEWS: readonly {
  readonly view: ProblemsView;
  readonly label: string;
}[] = [
  { view: "problems", label: "Problems" },
  { view: "suggestions", label: "Suggestions" },
];
const SEVERITIES: readonly {
  readonly value: ProblemFilter["severity"];
  readonly label: string;
}[] = [
  { value: "all", label: "All" },
  { value: "error", label: "Errors" },
  { value: "warning", label: "Warnings" },
];
const EMPTY: Record<ProblemsView, string> = {
  problems: "No problems",
  suggestions: "No suggestions",
};

/** What an active filter leaves nothing of, in words. */
function emptyFiltered(filter: ProblemFilter): string {
  const text = filter.text.trim();
  if (text !== "") return `No problems match "${text}"`;
  return filter.severity === "error" ? "No errors" : "No warnings";
}

export const problemsTabId = (view: ProblemsView): string =>
  `problems-tab-${view}`;
const TABPANEL_ID = "problems-tabpanel";

interface PanelProps {
  readonly sections: ProblemSections;
  readonly view: ProblemsView;
  /** The key of the problem whose fix is being applied. */
  readonly applying: string | null;
  readonly notice: string | null;
  /** The header's severity and text filter (F-717, UX-03); the severity applies to the Problems tab only. */
  readonly filter: ProblemFilter;
  /** The collapsed file groups, by the store's `groupKey` (F-717, UX-03). */
  readonly collapsed: ReadonlySet<string>;
  /** The key of a problem to focus when the panel shows (the details pane's link, F-309). */
  readonly focus?: string | null;
  /** Called once `focus` has been acted on, so the same request can come again. */
  onFocused?(): void;
  onFilter(filter: ProblemFilter): void;
  /** Collapses or expands a file's group on the current tab. */
  onToggleGroup(path: string): void;
  onView(view: ProblemsView): void;
  onClose(): void;
  onGo(d: Diagnostic): void;
  onFix(d: Diagnostic): void;
  /** Opens the place to describe a documentation suggestion (F-312). */
  onDescribe(d: Diagnostic): void;
  /** Runs a row's own action: Regenerate… for an out-of-date metro map (F-607, FI-52). */
  onAction?(d: Diagnostic): void;
  /** Where each action goes, by problem key; it words the action's button. */
  readonly documentation?: Readonly<Record<string, DocumentationTarget>>;
  /** Below 1024 px (F-703, UX-04): rows have no quick-fix button. */
  readonly readOnly?: boolean;
}

/** The problems panel's layout (F-309, UX-03): two tabs, rows grouped by file, a quick-fix button on fixable rows. */
export function ProblemsPanelView({
  sections,
  view,
  applying,
  notice,
  filter,
  onFilter,
  collapsed,
  onToggleGroup,
  focus = null,
  onFocused,
  onView,
  onClose,
  onGo,
  onFix,
  onDescribe,
  onAction,
  documentation = {},
  readOnly = false,
}: PanelProps): JSX.Element {
  const effective: ProblemFilter =
    view === "problems" ? filter : { severity: "all", text: filter.text };
  const groups = filterProblemGroups(sections[view], effective);
  const isCollapsed = (path: string) => collapsed.has(groupKey(view, path));
  const headKey = (path: string) => `head\0${path}`;
  // what the list shows: the rows of the groups that are open
  const rows = groups
    .filter((g) => !isCollapsed(g.path))
    .flatMap((g) => g.diagnostics);
  const keys = rows.map(problemKey);
  const [active, setActive] = useState<RowFocus | null>(null);
  const root = useRef<HTMLElement>(null);
  const list = useRef<HTMLDivElement>(null);
  // a fix that was applied, and the rows before it: focus follows when its row has gone
  const fixed = useRef<{ key: string; before: readonly string[] } | null>(null);
  const previous = useRef<readonly string[]>(keys);

  const firstHead = groups[0];
  // the roving stop: the active row or head if it is still listed, else the first row (the first head when all are collapsed)
  const stop: RowFocus | null =
    active !== null &&
    (active.part === "head"
      ? groups.some((g) => headKey(g.path) === active.key)
      : keys.includes(active.key))
      ? active
      : keys[0] !== undefined
        ? { key: keys[0], part: "go" }
        : firstHead === undefined
          ? null
          : { key: headKey(firstHead.path), part: "head" };

  const focusPart = (at: RowFocus) => {
    if (at.part === "head") {
      for (const el of list.current?.querySelectorAll<HTMLElement>(
        '[data-part="head"]',
      ) ?? [])
        if (el.dataset.focusKey === at.key) el.focus();
      return;
    }
    const index = keys.indexOf(at.key);
    list.current
      ?.querySelector<HTMLElement>(
        `[data-problem-index="${index}"][data-part="${at.part}"]`,
      )
      ?.focus();
  };

  useEffect(() => {
    const before = previous.current;
    previous.current = keys;
    const pending = fixed.current;
    if (pending === null || before.join("\0") === keys.join("\0")) return;
    fixed.current = null;
    const inside = root.current?.contains(document.activeElement) ?? false;
    if (!inside && document.activeElement !== document.body) return;
    const next = focusAfterFix(pending.before, keys, pending.key);
    if (next === null) document.getElementById(TABPANEL_ID)?.focus();
    else {
      setActive(next);
      focusPart(next);
    }
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: acts once per focus request, on the rows then listed
  useEffect(() => {
    if (focus === null) return;
    if (keys.includes(focus)) {
      setActive({ key: focus, part: "go" });
      focusPart({ key: focus, part: "go" });
    }
    onFocused?.();
  }, [focus]);

  const onListKey = (event: KeyboardEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    const part =
      target.dataset.part === "fix"
        ? "fix"
        : target.dataset.part === "head"
          ? "head"
          : "go";
    const key =
      part === "head"
        ? target.dataset.focusKey
        : keys[Number(target.dataset.problemIndex)];
    let at = 0;
    const entries = groups.flatMap((g) => [
      { key: headKey(g.path), fixable: false, head: true },
      ...(isCollapsed(g.path)
        ? []
        : g.diagnostics.map((d) => {
            const i = at++;
            return {
              key: keys[i] ?? "",
              fixable:
                (d.fix !== undefined ||
                  d.open !== undefined ||
                  (d.action !== undefined && onAction !== undefined)) &&
                !readOnly,
            };
          })),
    ]);
    const next = nextRowFocus(
      entries,
      key === undefined ? null : { key, part },
      event.key,
    );
    if (next === null) return;
    event.preventDefault();
    setActive(next);
    focusPart(next);
  };

  const onTabKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = VIEWS.findIndex((v) => v.view === view);
    const last = VIEWS.length - 1;
    const targets: Record<string, number> = {
      ArrowRight: index === last ? 0 : index + 1,
      ArrowLeft: index === 0 ? last : index - 1,
      Home: 0,
      End: last,
    };
    const target = VIEWS[targets[event.key] ?? -1];
    if (!target) return;
    event.preventDefault();
    onView(target.view);
    document.getElementById(problemsTabId(target.view))?.focus();
  };

  const firstRegistry = groups.findIndex((g) => g.module !== null);
  const registryRows = groups
    .filter((g) => g.module !== null)
    .reduce((n, g) => n + g.diagnostics.length, 0);
  const noun = view === "problems" ? "problem" : "suggestion";
  let index = -1;
  return (
    <section
      ref={root}
      id={PROBLEMS_PANEL_ID}
      className="problems-panel"
      aria-label="Problems and suggestions"
      // in the capture phase, so a row's open tooltip (which takes its own Escape) doesn't keep the panel open
      onKeyDownCapture={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        onClose();
      }}
    >
      <div className="problems-header">
        <div
          role="tablist"
          aria-label="Problem kinds"
          className="problems-tabs"
          onKeyDown={onTabKey}
        >
          {VIEWS.map((v) => (
            <button
              key={v.view}
              type="button"
              role="tab"
              id={problemsTabId(v.view)}
              className="problems-tab"
              aria-selected={view === v.view}
              aria-controls={TABPANEL_ID}
              tabIndex={view === v.view ? 0 : -1}
              onClick={() => onView(v.view)}
            >
              {`${v.label} `}
              <span
                className={`badge ${v.view === "problems" ? "badge-danger" : "badge-info"} problems-tab-count`}
              >
                {v.view === "problems"
                  ? sections.counts.problems
                  : sections.counts.suggestions}
              </span>
            </button>
          ))}
        </div>
        <p className="problems-notice" role="status">
          {notice === null ? null : <QuotedText text={notice} />}
        </p>
        {view === "problems" ? (
          <Segmented
            aria-label="Severity"
            options={SEVERITIES}
            value={filter.severity}
            onChange={(severity) => onFilter({ ...filter, severity })}
          />
        ) : null}
        <search className="problems-filter">
          <span className="problems-filter-icon">
            <ActionIcon name="search" />
          </span>
          <input
            type="search"
            aria-label="Filter problems"
            placeholder="Filter"
            value={filter.text}
            onChange={(e) => onFilter({ ...filter, text: e.target.value })}
          />
        </search>
        <IconButton
          label="Close problems panel"
          icon={<GlyphIcon name="close" />}
          className="problems-close"
          onClick={onClose}
        />
      </div>
      <div
        ref={list}
        role="tabpanel"
        id={TABPANEL_ID}
        className="problems-list"
        aria-labelledby={problemsTabId(view)}
        // an empty list has no focusable content, so the panel itself is the stop
        tabIndex={stop === null ? 0 : undefined}
        onKeyDown={onListKey}
      >
        {groups.length === 0 ? (
          <EmptyState
            title={
              sections[view].length === 0
                ? EMPTY[view]
                : emptyFiltered(effective)
            }
          />
        ) : (
          groups.map((group, position) => (
            <section key={group.path} className="problems-group">
              {position === firstRegistry ? (
                <h3 className="problems-subheading">
                  {`Registry modules (${plural(registryRows, noun, `${noun}s`)})`}
                </h3>
              ) : null}
              <h3 className="problems-file">
                <button
                  type="button"
                  className="problems-group-toggle"
                  aria-expanded={!isCollapsed(group.path)}
                  aria-controls={`problems-rows-${position}`}
                  tabIndex={
                    stop?.part === "head" && stop.key === headKey(group.path)
                      ? 0
                      : -1
                  }
                  data-part="head"
                  data-focus-key={headKey(group.path)}
                  onClick={() => onToggleGroup(group.path)}
                  onFocus={() =>
                    setActive({ key: headKey(group.path), part: "head" })
                  }
                >
                  <span className="problems-chevron">
                    <ChevronIcon direction="right" />
                  </span>
                  <span className="problems-file-path">{group.path}</span>
                  <span className="problems-file-count">
                    {group.diagnostics.length}
                  </span>
                </button>
                {group.module === null ? null : (
                  <>
                    {" "}
                    <span
                      className="problems-tag"
                      title={`Registry module ${group.module}`}
                    >
                      registry
                    </span>
                  </>
                )}
              </h3>
              <ul
                className="problems-rows"
                id={`problems-rows-${position}`}
                hidden={isCollapsed(group.path)}
              >
                {(isCollapsed(group.path) ? [] : group.diagnostics).map((d) => {
                  index++;
                  const key = problemKey(d);
                  const here = stop?.key === key;
                  return (
                    <ProblemRow
                      key={key}
                      diagnostic={d}
                      index={index}
                      tabIndexGo={here && stop?.part === "go" ? 0 : -1}
                      tabIndexFix={here && stop?.part === "fix" ? 0 : -1}
                      applying={applying === key}
                      readOnly={readOnly}
                      onGo={() => {
                        fixed.current = null;
                        onGo(d);
                      }}
                      onFix={() => {
                        fixed.current = { key, before: keys };
                        onFix(d);
                      }}
                      target={documentation[key]}
                      onDescribe={() => {
                        fixed.current = null;
                        onDescribe(d);
                      }}
                      onAction={
                        onAction === undefined
                          ? undefined
                          : () => {
                              fixed.current = null;
                              onAction(d);
                            }
                      }
                      onFocusPart={(part) => setActive({ key, part })}
                    />
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </div>
    </section>
  );
}

/** The panel at the bottom of the centre column: nothing while closed (session state of the problems store). */
export function ProblemsPanel(): JSX.Element | null {
  const open = useProblems((s) => s.open);
  const sections = useProblems((s) => s.sections);
  const view = useProblems((s) => s.view);
  const applying = useProblems((s) => s.applying);
  const notice = useProblems((s) => s.notice);
  const filter = useProblems((s) => s.filter);
  const collapsed = useProblems((s) => s.collapsed);
  const toggleGroup = useProblems((s) => s.toggleGroup);
  const setFilter = useProblems((s) => s.setFilter);
  const focus = useProblems((s) => s.focus);
  const show = useProblems((s) => s.show);
  const close = useProblems((s) => s.close);
  // the control that opened the panel (the status-bar button or the details link), recorded before focus moves into it
  const opener = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (open) opener.current = document.activeElement as HTMLElement | null;
  }, [open]);
  const goTo = useProblems((s) => s.goTo);
  const applyFix = useProblems((s) => s.applyFix);
  const describe = useProblems((s) => s.describe);
  const documentation = useProblems((s) => s.documentation);
  const readOnly = useReadOnly();
  const showDialog = useProjects((s) => s.showDialog);
  if (!open) return null;
  return (
    <ProblemsPanelView
      sections={sections}
      view={view}
      applying={applying}
      notice={notice}
      filter={filter}
      onFilter={setFilter}
      collapsed={collapsed}
      onToggleGroup={(path) => toggleGroup(view, path)}
      focus={focus}
      onFocused={() => show(view, null)}
      onView={(v) => show(v)}
      onClose={() => {
        close();
        // back to the control that opened the panel, else the status-bar button of this tab
        focusTarget(
          opener.current,
          document.getElementById(statusLinkId(view)),
        )?.focus();
      }}
      onGo={(d) => void goTo(d)}
      onFix={(d) => void applyFix(d)}
      onDescribe={(d) => void describe(d)}
      onAction={(d) => {
        if (d.action?.kind === "regenerateMetroMap")
          showDialog({ kind: "regenerate-metro" });
      }}
      documentation={documentation}
      readOnly={readOnly}
    />
  );
}
