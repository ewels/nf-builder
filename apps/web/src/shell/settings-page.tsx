// Project settings (F-719, UX-01, UX-63, ADR 0123, ADR 0131): the name, the Nextflow version, the linked repository and
// account, and Delete project….
import { type JSX, type ReactNode, useId, useState } from "react";
import { useGithubAccount } from "../github/account-store";
import { repoPageUrl } from "../github/repo-page-url";
import { useProjects } from "../project/project-store";
import { CommitField } from "../schema/commit-field";
import { FormRow } from "../ui/form-row";
import { Select } from "../ui/select";
import { toast } from "../ui/toast-store";
import {
  normaliseProjectName,
  PROJECT_NAME_MAX,
} from "../workspace/project-name";
import type { ProjectMeta } from "../workspace/types";
import { GlyphIcon } from "./icons";

function Card({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}): JSX.Element {
  const id = useId();
  return (
    <section className="card settings-card" aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      {children}
    </section>
  );
}

/** A row that only shows a value, laid out as a form row. */
function ValueRow({
  label,
  children,
  action,
}: {
  readonly label: string;
  readonly children: ReactNode;
  readonly action?: ReactNode;
}): JSX.Element {
  return (
    <dl className="form-row">
      <dt className="label">{label}</dt>
      <dd className="settings-value">{children}</dd>
      {action === undefined || action === null ? null : (
        <dd className="settings-action">{action}</dd>
      )}
    </dl>
  );
}

function General({
  current,
  languageVersions,
}: {
  readonly current: ProjectMeta | null;
  readonly languageVersions: readonly string[];
}): JSX.Element {
  const rename = useProjects((s) => s.rename);
  // not stored with the project: the choice lasts as long as this page (F-719 ruling 4)
  const [version, setVersion] = useState(languageVersions[0] ?? "");
  return (
    <Card title="General">
      {current === null ? null : (
        <CommitField
          key={current.id}
          label="Name"
          value={current.name}
          hint="Used for the folder and the exported zip."
          normalise={(draft) => normaliseProjectName(draft) ?? draft.trim()}
          check={(name) =>
            normaliseProjectName(name) === null
              ? `Enter a name of 1 to ${PROJECT_NAME_MAX} characters.`
              : null
          }
          onCommit={(name) =>
            void rename(current.id, name).catch((error: unknown) =>
              toast({
                text: error instanceof Error ? error.message : String(error),
                tone: "error",
                key: "rename",
              }),
            )
          }
        />
      )}
      <FormRow
        label="Nextflow version"
        help="Sets the syntax, components and checks for this project."
      >
        {(control) => (
          <Select
            id={control.id}
            aria-labelledby={control.labelId}
            aria-describedby={control.describedBy}
            value={version}
            options={languageVersions.map((v) => ({ value: v, label: v }))}
            onChange={setVersion}
          />
        )}
      </FormRow>
    </Card>
  );
}

function Github({
  current,
}: {
  readonly current: ProjectMeta | null;
}): JSX.Element {
  const mode = useGithubAccount((s) => s.mode);
  const login = useGithubAccount((s) => s.login);
  const openDialog = useGithubAccount((s) => s.openDialog);
  const source = current?.source?.kind === "github" ? current.source : null;
  const url = source === null ? null : repoPageUrl(source.repo, source.ref);
  return (
    <Card title="GitHub">
      {source === null ? (
        <p className="settings-text">
          This project isn't linked to a GitHub repository.
        </p>
      ) : (
        <>
          <ValueRow
            label="Repository"
            action={
              url === null ? null : (
                <a
                  className="btn btn-secondary"
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <GlyphIcon name="external" size={16} />
                  View on GitHub
                  <span className="visually-hidden"> (opens in a new tab)</span>
                </a>
              )
            }
          >
            <span className="mono">{source.repo}</span>
          </ValueRow>
          <ValueRow label="Branch">
            {source.ref === null ? (
              "Default branch"
            ) : (
              <span className="mono">{source.ref}</span>
            )}
          </ValueRow>
        </>
      )}
      <ValueRow
        label="Account"
        action={
          <button
            type="button"
            className="btn btn-secondary"
            onClick={(event) => openDialog(event.currentTarget)}
          >
            GitHub account…
          </button>
        }
      >
        {login !== null ? (
          <span>
            Signed in as <span className="mono">{login}</span>
          </span>
        ) : mode === "studio" ? (
          "Connected via Studio"
        ) : (
          "Not signed in"
        )}
      </ValueRow>
    </Card>
  );
}

export default function SettingsPage({
  languageVersions,
}: {
  readonly languageVersions: readonly string[];
}): JSX.Element {
  const current = useProjects((s) => s.status.current);
  const showDialog = useProjects((s) => s.showDialog);
  return (
    <div className="page-column">
      <General current={current} languageVersions={languageVersions} />
      <Github current={current} />
      {current === null ? (
        <p className="settings-text">
          This project isn't stored in this browser, so it can't be renamed or
          deleted.
        </p>
      ) : (
        <Card title="Delete project">
          <div className="settings-delete-row">
            <p className="settings-text">
              Removes the project from this browser.
              {current.source?.kind === "github"
                ? " The GitHub repository stays as it is."
                : null}
            </p>
            <button
              type="button"
              className="btn btn-danger-outline"
              onClick={() => showDialog({ kind: "delete" })}
            >
              Delete project…
            </button>
          </div>
        </Card>
      )}
    </div>
  );
}
