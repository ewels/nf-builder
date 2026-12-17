// The header's project switcher (F-202, UX-01): a disclosure button and its panel.
import {
  type JSX,
  type KeyboardEvent,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { ChevronIcon } from "../shell/icons";
import type { ProjectMeta } from "../workspace/types";

interface ProjectSwitcherProps {
  readonly projects: readonly ProjectMeta[];
  readonly current: ProjectMeta | null;
  readonly onOpen: (id: string) => void;
  readonly onNew: () => void;
  /** Closes the open project, which shows the welcome page (F-714, UX-01, UX-60). */
  readonly onClose: () => void;
  readonly onRename: () => void;
  readonly onDelete: () => void;
  /** Opens the Export dialog, the one the header's Export .zip opens (F-404, UX-62, ADR 0123). */
  readonly onExport: () => void;
  /** An export is possible: a project is open and not still opening (F-404). */
  readonly canExport: boolean;
  readonly onExportAll: () => void;
  /** Opens the Add docs publishing dialog for the open project (F-606, FI-43). */
  readonly onAddDocs: () => void;
  /** Opens the Add metro map dialog (F-607, FI-50). */
  readonly onAddMetro?: () => void;
  /** The open project already has assets/metro_map.mmd: Add metro map… is left out. */
  readonly hasMetroMap?: boolean;
  readonly disabled?: boolean;
  /** Lets the owner of a dialog put focus back on the switcher button. */
  readonly buttonRef?: RefObject<HTMLButtonElement | null>;
  readonly initiallyOpen?: boolean;
  /** Below 1024 px (F-703, UX-04): the panel only switches between stored projects. */
  readonly readOnly?: boolean;
}

/** The enabled buttons of the top level of the panel, or of the Open project submenu when `sub` is set. */
function panelItems(
  panel: HTMLElement | null,
  sub: HTMLElement | null,
  inSub: boolean,
): HTMLButtonElement[] {
  const all = [
    ...(panel?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ??
      []),
  ];
  return all.filter((b) => (sub?.contains(b) ?? false) === inSub);
}

function Separator(): JSX.Element {
  // a div: the app shell's own `<hr>` handles are counted by its tests
  // biome-ignore lint/a11y/useSemanticElements: see above
  return <div className="project-separator" role="separator" />;
}

export function ProjectSwitcher(p: ProjectSwitcherProps): JSX.Element {
  const [open, setOpen] = useState(p.initiallyOpen ?? false);
  const panelId = useId();
  const submenuId = useId();
  const root = useRef<HTMLDivElement>(null);
  const ownButton = useRef<HTMLButtonElement>(null);
  const button = p.buttonRef ?? ownButton;
  const panel = useRef<HTMLDivElement>(null);
  const openButton = useRef<HTMLButtonElement>(null);
  const submenu = useRef<HTMLDivElement>(null);
  // the Open project fly-out (UX-01, ADR 0126): shown on hover, click or ArrowRight; focus moves in when asked by key or click
  const [sub, setSub] = useState(false);
  const [focusSub, setFocusSub] = useState(false);

  useEffect(() => {
    if (!open) return;
    const outside = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", outside);
    panelItems(panel.current, null, false)[0]?.focus();
    return () => {
      document.removeEventListener("mousedown", outside);
      setSub(false);
      setFocusSub(false);
    };
  }, [open]);
  useEffect(() => {
    if (!sub || !focusSub) return;
    const list = panelItems(panel.current, submenu.current, true);
    (
      list.find((b) => b.getAttribute("aria-current") === "true") ?? list[0]
    )?.focus();
  }, [sub, focusSub]);

  const closeSub = (focusButton: boolean) => {
    setSub(false);
    setFocusSub(false);
    if (focusButton) openButton.current?.focus();
  };

  /** Closes the panel with focus back on the button first: a dialog records the focused element to return to. */
  const act = (fn: () => void) => () => {
    setOpen(false);
    button.current?.focus();
    fn();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (!open) return;
    const inSub = submenu.current?.contains(event.target as Node) ?? false;
    if (event.key === "Escape" || (event.key === "ArrowLeft" && inSub)) {
      event.stopPropagation();
      if (sub && (inSub || event.key === "ArrowLeft")) {
        closeSub(true);
        return;
      }
      if (event.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
      return;
    }
    if (
      event.key === "ArrowRight" &&
      event.target === openButton.current &&
      !openButton.current?.disabled
    ) {
      event.preventDefault();
      setSub(true);
      setFocusSub(true);
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const list = panelItems(panel.current, submenu.current, inSub);
    if (list.length === 0) return;
    event.preventDefault();
    const at = list.indexOf(document.activeElement as HTMLButtonElement);
    const step = event.key === "ArrowDown" ? 1 : -1;
    list[(at + step + list.length) % list.length]?.focus();
  };

  const hasProject = p.current !== null;
  const projectButtons = p.projects.map((project) => (
    <button
      type="button"
      key={project.id}
      className="project-item"
      aria-current={project.id === p.current?.id ? "true" : undefined}
      onClick={act(() => p.onOpen(project.id))}
    >
      {project.name}
    </button>
  ));
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: forwards keys from the buttons inside
    <div className="project-switcher" ref={root} onKeyDown={onKeyDown}>
      <button
        type="button"
        ref={button}
        className="btn btn-ghost project-switcher-button"
        aria-expanded={open}
        aria-controls={panelId}
        disabled={p.disabled}
        onClick={() => setOpen(!open)}
      >
        <span className="project-switcher-name">
          {p.current?.name ?? "No project"}
        </span>
        <ChevronIcon direction="down" />
      </button>
      <div className="project-panel" id={panelId} ref={panel} hidden={!open}>
        {p.readOnly ? (
          p.projects.length > 0 ? (
            <div className="project-list">{projectButtons}</div>
          ) : (
            <p className="project-empty">No projects in this browser.</p>
          )
        ) : (
          <div className="project-actions">
            <button
              type="button"
              className="project-item"
              onClick={act(p.onNew)}
            >
              New project…
            </button>
            {/* biome-ignore lint/a11y/noStaticElementInteractions: the hover area of the item and its fly-out */}
            <div
              className="project-open"
              onMouseEnter={() => setSub(true)}
              onBlur={(event) => {
                // Tab (or a click) to an element outside the item and its fly-out closes the fly-out
                const to = event.relatedTarget as Node | null;
                if (to !== null && !event.currentTarget.contains(to))
                  closeSub(false);
              }}
              onMouseLeave={() => {
                if (submenu.current?.contains(document.activeElement))
                  openButton.current?.focus();
                closeSub(false);
              }}
            >
              <button
                type="button"
                ref={openButton}
                className="project-item project-open-button"
                aria-controls={submenuId}
                aria-expanded={sub}
                disabled={p.projects.length === 0}
                onClick={() => {
                  setSub(true);
                  setFocusSub(true);
                }}
              >
                <span>Open project</span>
                <ChevronIcon direction="right" />
              </button>
              {sub ? (
                // biome-ignore lint/a11y/useSemanticElements: a fieldset would add a border and a legend to the fly-out
                <div
                  className="project-submenu"
                  id={submenuId}
                  role="group"
                  aria-label="Projects in this browser"
                  ref={submenu}
                >
                  {projectButtons}
                </div>
              ) : null}
            </div>
            <Separator />
            <button
              type="button"
              className="project-item"
              disabled={!hasProject}
              onClick={act(p.onClose)}
            >
              Close project
            </button>
            <button
              type="button"
              className="project-item"
              disabled={!hasProject}
              onClick={act(p.onRename)}
            >
              Rename project…
            </button>
            <button
              type="button"
              className="project-item"
              disabled={!hasProject}
              onClick={act(p.onDelete)}
            >
              Delete project…
            </button>
            <button
              type="button"
              className="project-item"
              disabled={!hasProject}
              onClick={act(p.onAddDocs)}
            >
              Add docs publishing…
            </button>
            {p.hasMetroMap === true || p.onAddMetro === undefined ? null : (
              <button
                type="button"
                className="project-item"
                disabled={!hasProject}
                onClick={act(p.onAddMetro)}
              >
                Add metro map…
              </button>
            )}
            <button
              type="button"
              className="project-item"
              disabled={!p.canExport}
              onClick={act(p.onExport)}
            >
              Export project…
            </button>
            <Separator />
            <button
              type="button"
              className="project-item"
              disabled={p.projects.length === 0}
              onClick={act(p.onExportAll)}
            >
              Export all projects…
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
