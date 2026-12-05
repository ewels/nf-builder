import type {
  Diagnostic,
  RegistryStatus,
  SummaryCoverage,
  SummaryPort,
  WorkflowSummary,
} from "@nf-builder/engine";
import type { JSX } from "react";
import { useState } from "react";
import { plural } from "../import/import-summary";
import { PortForm } from "./port-form";
import { versionText } from "./registry-details";

function Ports({
  title,
  ports,
  showNone = false,
  add,
}: {
  readonly title: string;
  readonly ports: readonly SummaryPort[];
  /** Say "None" when there are no ports, rather than leave the section out. */
  readonly showNone?: boolean;
  /** Adds a port of this section; left out when the workflow can't take one (F-307, UX-51). */
  readonly add?: {
    readonly role: "take" | "emit";
    readonly typed: boolean;
    readonly workflow: string;
    readonly onAdd: (
      name: string,
      type: string | null,
    ) => Promise<string | null>;
  };
}): JSX.Element | null {
  const [open, setOpen] = useState(false);
  const [announced, setAnnounced] = useState("");
  if (ports.length === 0 && !showNone) return null;
  return (
    <section className="details-section">
      <h4>{title}</h4>
      {ports.length === 0 ? (
        <p className="details-none">None</p>
      ) : (
        <ul className="details-list">
          {ports.map((p) => (
            <li key={p.node + p.name}>
              <span className="details-port-name">{p.name}</span>{" "}
              <span className="details-type">{p.type ?? "Unknown type"}</span>
            </li>
          ))}
        </ul>
      )}
      {add === undefined ? null : (
        <>
          <button
            type="button"
            className="btn btn-ghost btn-sm details-add-port"
            aria-expanded={open}
            onClick={() => setOpen(true)}
          >
            {`Add ${add.role}`}
          </button>
          {open ? (
            <PortForm
              role={add.role}
              typed={add.typed}
              onCancel={() => setOpen(false)}
              onSubmit={async (name, type) => {
                const problem = await add.onAdd(name, type);
                if (problem === null) {
                  setOpen(false);
                  setAnnounced(`Added ${add.role} ${name} to ${add.workflow}.`);
                }
                return problem;
              }}
            />
          ) : null}
          <p className="visually-hidden" role="status" aria-live="polite">
            {announced}
          </p>
        </>
      )}
    </section>
  );
}

/** "165 of 184 statements (89%)", "All 3 statements (100%)" or "No statements" (F-405, ADR 0004). */
function coverageText(c: SummaryCoverage): string {
  if (c.percent === null) return "No statements";
  if (c.modelled === c.statements)
    return `All ${c.statements} statements (${c.percent}%)`;
  return `${c.modelled} of ${c.statements} statements (${c.percent}%)`;
}

const statusOf = (
  all: ReadonlyMap<string, RegistryStatus> | "loading" | undefined,
  path: string,
): RegistryStatus | "loading" | null =>
  all === undefined
    ? null
    : all === "loading"
      ? "loading"
      : (all.get(path) ?? null);

/** A registry row's release, with the local edits and the newer release when there are any (F-506, UX-32). */
function ModuleStatus({
  status,
}: {
  readonly status: RegistryStatus | "loading" | null;
}): JSX.Element | null {
  if (status === null || status === "loading") return null;
  return (
    <>
      {" "}
      <span className="details-note" data-registry-status={status.module}>
        {[
          versionText(status),
          status.modified ? "Modified locally" : null,
          status.update ? `Update available: ${status.update}` : null,
        ]
          .filter((part) => part !== null)
          .join(" · ")}
      </span>
    </>
  );
}

/** The open workflow when nothing is selected (UX-31): take, emit, calls and registry modules. */
export function WorkflowSummaryView({
  summary,
  suggestions,
  onShowSuggestions,
  configPath,
  onOpenConfig,
  onAddPort,
  pasteNodes = null,
  onPaste,
  onEditWorkflow,
  moduleStatus,
  mapSlot = null,
}: {
  /** The metro map of the entry workflow (F-607, FI-55); the pane passes it for the entry workflow only. */
  readonly mapSlot?: JSX.Element | null;
  readonly summary: WorkflowSummary;
  /** The registry rows' status by folder: "loading" while it is worked out, left out when there is none (F-506, UX-31). */
  readonly moduleStatus?: ReadonlyMap<string, RegistryStatus> | "loading";
  /** Opens the workflow's Configure popup; left out read-only and for the entry workflow, which has its own forms (F-316, UX-51). */
  readonly onEditWorkflow?: () => void;
  /** The nodes on the clipboard, or null when it is empty: the summary then offers to paste them (F-310). */
  readonly pasteNodes?: number | null;
  readonly onPaste?: () => void;
  /** The workflow's own suggestions (F-405); null while they are being found, left out when not known. */
  readonly suggestions?: readonly Diagnostic[] | null;
  readonly onShowSuggestions?: (first: Diagnostic) => void;
  /** The project's root `nextflow.config`, when it has one: the entry workflow's summary links it (F-601). */
  readonly configPath?: string;
  readonly onOpenConfig?: (path: string) => void;
  /**
   * Adds a take or an emit to this workflow and resolves to the refusal's message, or null (F-307, UX-51). Left out
   * read-only (F-703); the forms also stay away from the entry workflow and from a file that didn't parse.
   */
  readonly onAddPort?: (
    role: "take" | "emit",
    name: string,
    type: string | null,
  ) => Promise<string | null>;
}): JSX.Element {
  const first = suggestions?.[0];
  const addTo = (role: "take" | "emit") =>
    onAddPort === undefined || summary.typed === null
      ? undefined
      : {
          role,
          typed: summary.typed,
          workflow: summary.name,
          onAdd: (name: string, type: string | null) =>
            onAddPort(role, name, type),
        };
  return (
    <div className="details-summary">
      <h3 className="details-name">{summary.name}</h3>
      <p className="details-kind">
        {summary.path}
        {summary.typed === null ? "" : summary.typed ? " · Typed" : " · Legacy"}
      </p>
      {onEditWorkflow === undefined ||
      summary.entry ||
      summary.typed === null ? null : (
        <section className="details-section">
          <button
            type="button"
            className="btn btn-secondary btn-sm details-action"
            data-action="edit-workflow"
            onClick={onEditWorkflow}
          >
            Edit workflow…
          </button>
        </section>
      )}
      {pasteNodes === null || onPaste === undefined ? null : (
        <section className="details-section">
          <button
            type="button"
            className="btn btn-secondary btn-sm details-action"
            onClick={onPaste}
          >
            {`Paste ${pasteNodes} node${pasteNodes === 1 ? "" : "s"}`}
          </button>
        </section>
      )}
      <section
        className="details-section"
        data-coverage={`${summary.coverage.modelled}/${summary.coverage.statements}`}
      >
        <h4>Modelled</h4>
        <p className="details-note">{coverageText(summary.coverage)}</p>
      </section>
      {suggestions === undefined ? null : (
        <section className="details-section">
          <h4>Suggestions</h4>
          {suggestions === null ? (
            <p className="details-note">Checking for suggestions…</p>
          ) : first === undefined ? (
            <p className="details-note">No suggestions in this workflow</p>
          ) : (
            <p className="details-note">
              {`${plural(suggestions.length, "suggestion", "suggestions")} in this workflow `}
              <button
                type="button"
                className="details-show-problems"
                onClick={() => onShowSuggestions?.(first)}
              >
                Show suggestions
              </button>
            </p>
          )}
        </section>
      )}
      {summary.entry ? (
        <>
          <Ports title="Parameters" ports={summary.params} />
          <Ports title="Outputs" ports={summary.outputs} />
        </>
      ) : (
        <>
          <Ports
            title="Take"
            ports={summary.takes}
            showNone
            add={addTo("take")}
          />
          <Ports
            title="Emit"
            ports={summary.emits}
            showNone
            add={addTo("emit")}
          />
        </>
      )}
      <section className="details-section">
        <h4>Calls</h4>
        {summary.calls.length === 0 ? (
          <p className="details-none">None</p>
        ) : (
          <ul className="details-list">
            {summary.calls.map((c) => (
              <li key={c.node}>
                <span className="details-port-name">{c.name}</span>{" "}
                <span className="details-type">{c.kindLabel}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {summary.entry && configPath !== undefined ? (
        <section className="details-section">
          <h4>Configuration</h4>
          <button
            type="button"
            className="btn btn-link"
            onClick={() => onOpenConfig?.(configPath)}
          >
            Open {configPath}
          </button>
        </section>
      ) : null}
      {summary.entry ? mapSlot : null}
      {summary.modules.length === 0 ? null : (
        <section className="details-section">
          <h4>Registry modules</h4>
          <ul className="details-list">
            {summary.modules.map((m) => (
              <li key={m.module}>
                <span className="details-port-name">{m.module}</span>{" "}
                <span className="details-type">{m.calls.join(", ")}</span>
                <ModuleStatus status={statusOf(moduleStatus, m.path)} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
