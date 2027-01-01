// What differs between the metro map and the workflow, beside the editor (F-727, FI-52, ADR 0142). Every action is an
// edit the editor makes, so it is an ordinary change of the map.
import { type MetroDifferences, metroLinkValue } from "@nf-builder/engine";
import { type JSX, useEffect, useId, useRef, useState } from "react";
import { getEngine, onEngineChange } from "../engine/engine-client";
import { ChevronIcon } from "../shell/icons";
import { Select } from "../ui/select";
import type { MetroEdit } from "./editor-controller";
import "./metro.css";

export type Differences = MetroDifferences & { readonly revision: number };

export interface MetroDifferencesViewProps {
  readonly differences: Differences;
  /** No actions at all. */
  readonly readOnly: boolean;
  /** The actions can't be taken just now. */
  readonly busy: boolean;
  readonly onEdit: (edits: readonly MetroEdit[]) => void;
  readonly onSelect: (station: string) => void;
}

const plural = (n: number, word: string, many = `${word}s`): string =>
  `${n} ${n === 1 ? word : many}`;

export function MetroDifferencesView({
  differences,
  readOnly,
  busy,
  onEdit,
  onSelect,
}: MetroDifferencesViewProps): JSX.Element {
  const [open, setOpen] = useState(true);
  const titleId = useId();
  const bodyId = useId();
  const { added, removed, byName, stations, processes, scope, ignored } =
    differences;
  const count = added.length + removed.length;
  const links = processes.flatMap((name) => {
    const value = metroLinkValue(name, scope);
    return value === null ? [] : [{ value, label: name }];
  });
  const button = (label: string, edits: readonly MetroEdit[]): JSX.Element => (
    <button
      type="button"
      className="btn btn-secondary btn-sm"
      disabled={busy}
      onClick={() => onEdit(edits)}
    >
      {label}
    </button>
  );
  return (
    <aside
      className="metro-differences"
      aria-labelledby={titleId}
      data-open={open}
    >
      <h3 id={titleId}>
        <button
          type="button"
          className="metro-differences-toggle"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen(!open)}
        >
          <ChevronIcon direction={open ? "down" : "right"} />
          Differences from the workflow
          {count > 0 ? (
            <span className="badge badge-neutral">{count}</span>
          ) : null}
        </button>
      </h3>
      <div className="metro-differences-body" id={bodyId} hidden={!open}>
        {count === 0 ? (
          <p>
            {ignored === 0
              ? "The map shows every process."
              : `The map shows every process, apart from ${ignored} ignored.`}
          </p>
        ) : null}
        {readOnly || byName.length === 0
          ? null
          : button(
              `Link ${plural(byName.length, "station")} by name`,
              byName.map(({ station, pattern }) => ({
                op: "link",
                station,
                pattern,
              })),
            )}
        {added.length === 0 ? null : (
          <>
            <h4>New processes</h4>
            <ul>
              {added.map((a) => (
                <li key={a.process} aria-label={a.process}>
                  <strong className="mono">{a.name}</strong>
                  <span className="metro-qualified mono">{a.process}</span>
                  {a.pattern.endsWith(":") ? (
                    <span className="hint">
                      {plural(a.processes, "process", "processes")}
                    </span>
                  ) : null}
                  {readOnly ? null : (
                    <div className="metro-difference-actions">
                      <div className="metro-difference-buttons">
                        {a.link === null
                          ? null
                          : button("Add station", [
                              {
                                op: "add-station",
                                label: a.name,
                                ...(a.section === null
                                  ? {}
                                  : { section: a.section }),
                                pattern: a.link,
                                from: a.from,
                                to: a.to,
                              },
                            ])}
                        {button("Ignore", [
                          { op: "ignore", pattern: a.pattern },
                        ])}
                      </div>
                      {a.link === null || stations.length === 0 ? null : (
                        <Select
                          aria-label={`Link ${a.name} to a station`}
                          placeholder="Link to a station…"
                          value=""
                          disabled={busy}
                          options={stations.map((s) => ({
                            value: s.id,
                            label: s.label,
                          }))}
                          onChange={(station) =>
                            onEdit([
                              {
                                op: "link",
                                station,
                                pattern: a.link as string,
                              },
                            ])
                          }
                        />
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
        {removed.length === 0 ? null : (
          <>
            <h4>Stations whose process is gone</h4>
            <ul>
              {removed.map((d) => {
                const unlink: MetroEdit = {
                  op: "unlink",
                  station: d.station,
                  pattern: d.pattern,
                };
                return (
                  <li key={`${d.station} ${d.pattern}`} aria-label={d.label}>
                    <button
                      type="button"
                      className="btn btn-link metro-difference-station"
                      title="Show on the map"
                      onClick={() => onSelect(d.station)}
                    >
                      {d.label}
                    </button>
                    <span className="metro-qualified">
                      No process matches{" "}
                      <span className="mono">{d.pattern}</span>
                    </span>
                    {readOnly ? null : (
                      <div className="metro-difference-actions">
                        <div className="metro-difference-buttons">
                          {d.only
                            ? button("Delete station", [
                                { op: "delete-station", station: d.station },
                              ])
                            : button("Remove link", [unlink])}
                          {d.only && d.written
                            ? button("Keep without a link", [unlink])
                            : null}
                        </div>
                        {links.length === 0 ? null : (
                          <Select
                            aria-label={`Link ${d.label} to a process`}
                            placeholder="Link to a process…"
                            value=""
                            disabled={busy}
                            options={links}
                            onChange={(pattern) =>
                              onEdit([
                                // a link `auto_process` implies has no line to remove
                                ...(d.written ? [unlink] : []),
                                { op: "link", station: d.station, pattern },
                              ])
                            }
                          />
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </aside>
  );
}

/** The differences of the map at `path`, read again after every change of the project; nothing while there is no entry workflow. */
export function MetroDifferencesPanel({
  path,
  readOnly,
  ready,
  refusals,
  onEdit,
  onSelect,
}: {
  readonly path: string;
  readonly readOnly: boolean;
  readonly ready: boolean;
  /** How many writes were refused: after one the map won't change, and the actions come back. */
  readonly refusals: number;
  readonly onEdit: (edits: readonly MetroEdit[]) => void;
  readonly onSelect: (station: string) => void;
}): JSX.Element | null {
  const [differences, setDifferences] = useState<Differences | null>(null);
  /** When an action was taken: no second one until the map has changed, or the change is refused. */
  const [sent, setSent] = useState<{
    readonly revision: number;
    readonly refusals: number;
  } | null>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let reads = 0;
    let live = true;
    const load = (): void => {
      const mine = ++reads;
      getEngine()
        .metroDifferences(path)
        .then((result) => {
          if (live && mine === reads)
            setDifferences(result && !("ok" in result) ? result : null);
        })
        .catch(() => undefined);
    };
    load();
    const off = onEngineChange(load);
    return () => {
      live = false;
      off();
    };
  }, [path]);

  // the row acted on goes: its focus goes to the panel's heading
  useEffect(() => {
    if (
      sent === null ||
      differences === null ||
      differences.revision === sent.revision
    )
      return;
    setSent(null);
    const active = document.activeElement;
    if (
      active === null ||
      active === document.body ||
      active.matches(":disabled")
    )
      panel.current?.querySelector<HTMLElement>("[aria-expanded]")?.focus();
  }, [differences, sent]);

  if (differences === null) return null;
  return (
    <div className="metro-differences-slot" ref={panel}>
      <MetroDifferencesView
        differences={differences}
        readOnly={readOnly}
        busy={
          !ready ||
          (sent?.revision === differences.revision &&
            sent.refusals === refusals)
        }
        onEdit={(edits) => {
          setSent({ revision: differences.revision, refusals });
          onEdit(edits);
        }}
        onSelect={onSelect}
      />
    </div>
  );
}
