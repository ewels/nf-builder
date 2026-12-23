// The project's rail (F-719, UX-01, UX-63, ADR 0131): the nine places of a project, always all of them. Export opens the
// Export dialog and GitHub the account dialog or Commit and push; the rest are pages.
import type { JSX, ReactNode, Ref } from "react";
import { useWorkspace } from "../canvas/canvas-store";
import { useGithubAccount } from "../github/account-store";
import { type RailGithubView, railGithubView } from "../github/control-view";
import { githubControlButton } from "../github/github-control";
import { useGithubSync } from "../github/sync-store";
import { useMetro } from "../metro/metro-store";
import { useProjects } from "../project/project-store";
import { ActionIcon } from "../ui/action-icons";
import { Tooltip } from "../ui/tooltip";
import { GlyphIcon, type GlyphName } from "./icons";
import { missingPages } from "./page-files";
import { type Page, pageStore, usePage } from "./page-store";
import "./rail.css";

export interface RailProps {
  readonly page: Page;
  readonly missing: ReadonlySet<Page>;
  readonly github: RailGithubView;
  readonly canExport: boolean;
  onOpen(page: Page): void;
  onGithub(opener: HTMLElement): void;
  onExport(): void;
}

const EDITORS: readonly {
  readonly page: Page;
  readonly label: string;
  readonly glyph: GlyphName;
}[] = [
  { page: "workflow", label: "Workflow", glyph: "workflow" },
  { page: "params", label: "Params", glyph: "params" },
  { page: "samplesheets", label: "Samplesheet", glyph: "samplesheet" },
  { page: "config", label: "Config", glyph: "config" },
  { page: "metro", label: "Metro map", glyph: "metro-map" },
  { page: "docs", label: "Docs site", glyph: "docs-site" },
];

function Item({
  label,
  name = label,
  icon,
  marker,
  current = false,
  ref,
  onClick,
  ...rest
}: {
  readonly label: string;
  /** The accessible name and tooltip: the label, plus the state. */
  readonly name?: string;
  readonly icon: ReactNode;
  readonly marker?: ReactNode;
  readonly current?: boolean;
  readonly ref?: Ref<HTMLButtonElement>;
  readonly disabled?: boolean;
  readonly "aria-haspopup"?: "dialog";
  readonly "data-state"?: string;
  readonly "data-action"?: string;
  onClick(button: HTMLElement): void;
}): JSX.Element {
  return (
    <Tooltip text={name} side="right" describe={false}>
      <button
        {...rest}
        ref={ref}
        type="button"
        className="rail-item"
        aria-label={name}
        aria-current={current ? "page" : undefined}
        onClick={(event) => onClick(event.currentTarget)}
      >
        {icon}
        <span className="rail-label">{label}</span>
        {marker}
      </button>
    </Tooltip>
  );
}

export function Rail({
  page,
  missing,
  github,
  canExport,
  onOpen,
  onGithub,
  onExport,
}: RailProps): JSX.Element {
  const badge =
    github.state === "moved" ? (
      <span className="rail-count is-attention" aria-hidden="true">
        !
      </span>
    ) : github.count === null ? null : (
      <span className="rail-count" aria-hidden="true">
        {github.count}
      </span>
    );
  return (
    <nav className="rail" aria-label="Project">
      <ul>
        {EDITORS.map((e) => {
          const marked = missing.has(e.page);
          return (
            <li key={e.page}>
              <Item
                label={e.label}
                name={marked ? `${e.label}, not created yet` : e.label}
                icon={<GlyphIcon name={e.glyph} size={20} />}
                current={page === e.page}
                onClick={() => onOpen(e.page)}
                marker={
                  marked ? (
                    <span className="rail-missing" aria-hidden="true">
                      <GlyphIcon name="plus" />
                    </span>
                  ) : null
                }
              />
            </li>
          );
        })}
      </ul>
      <ul className="rail-foot">
        <li className="rail-github">
          <Item
            ref={githubControlButton}
            label="GitHub"
            name={github.ariaLabel}
            icon={<ActionIcon name="github" />}
            aria-haspopup="dialog"
            data-state={github.state}
            data-action={github.action}
            onClick={onGithub}
            marker={badge}
          />
        </li>
        <li>
          <Item
            label="Export"
            icon={<ActionIcon name="download" />}
            disabled={!canExport}
            onClick={onExport}
          />
        </li>
        <li>
          <Item
            label="Settings"
            icon={<GlyphIcon name="settings" size={20} />}
            current={page === "settings"}
            onClick={() => onOpen("settings")}
          />
        </li>
      </ul>
    </nav>
  );
}

export function RailHost(): JSX.Element {
  const page = usePage();
  const files = useWorkspace((s) => s.summary?.files);
  const maps = useMetro((s) => s.maps);
  const status = useProjects((s) => s.status);
  const showDialog = useProjects((s) => s.showDialog);
  const mode = useGithubAccount((s) => s.mode);
  const login = useGithubAccount((s) => s.login);
  const openDialog = useGithubAccount((s) => s.openDialog);
  const openPush = useGithubSync((s) => s.openPush);
  const changes = useGithubSync((s) => s.current);
  const currentId = useGithubSync((s) => s.currentId);
  const remote = useGithubSync((s) => s.remote);
  const projectId = status.current?.id ?? null;
  const source =
    status.current?.source?.kind === "github" ? status.current.source : null;
  const github = railGithubView({
    projectId,
    source,
    mode,
    login,
    changes: currentId === projectId ? changes : null,
    remote,
  });
  return (
    <Rail
      page={page}
      missing={missingPages(files ?? [], maps)}
      github={github}
      canExport={status.current !== null && status.opening === null}
      onOpen={(next) => pageStore.getState().open(next)}
      onGithub={(opener) =>
        github.action === "account" ? openDialog(opener) : openPush(opener)
      }
      onExport={() => showDialog({ kind: "export" })}
    />
  );
}
