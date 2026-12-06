import type { PortDetail } from "@nf-builder/engine";
import type { JSX } from "react";
import { QuotedText } from "../problems/quoted-text";

const NOTHING = {
  "not-connected": "Not connected",
  unused: "Not used",
} as const;

function Note({ port }: { readonly port: PortDetail }): JSX.Element | null {
  if (port.unconnected === null) return null;
  if (port.unconnected === "inline")
    return (
      <p className="details-note">
        Inline argument
        {port.argumentType === null ? "" : ` (${port.argumentType})`}
      </p>
    );
  return <p className="details-note">{NOTHING[port.unconnected]}</p>;
}

/**
 * nf-docs joins a tuple's component descriptions as "`a`: x; `b`: y" (the oracle compares that text, ADR 0072), so
 * "The sample name.; `b`: y" has a stray semicolon after a sentence's full stop: the pane shows a space there.
 */
export function readable(text: string): string {
  return text.replace(/([.!?]); (?=`)/g, "$1 ");
}

/** The inputs or outputs of a node: each port's name, type and connections (UX-30). */
export function PortList({
  title,
  ports,
  descriptions = {},
}: {
  readonly title: string;
  readonly ports: readonly PortDetail[];
  /** Each port's doc-comment description by port id (UX-46). */
  readonly descriptions?: Readonly<Record<string, string>>;
}): JSX.Element {
  return (
    <section className="details-section">
      <h4>{title}</h4>
      {ports.length === 0 ? (
        <p className="details-none">None</p>
      ) : (
        <ul className="details-list details-ports">
          {ports.map((p) => (
            <li key={p.id} className="details-port">
              <div className="details-port-line">
                <span className="details-port-head">
                  <span className="details-port-name">{p.label}</span>{" "}
                  <span className="details-type">
                    {p.type ?? "Unknown type"}
                  </span>
                </span>
                {p.connections.length === 0 ? null : (
                  <ul className="details-connections">
                    {p.connections.map((c) => (
                      <li key={`${c.node}:${c.text}`}>{c.text}</li>
                    ))}
                  </ul>
                )}
              </div>
              <Note port={p} />
              {descriptions[p.id] === undefined ? null : (
                <p className="details-port-description">
                  <QuotedText text={readable(descriptions[p.id] ?? "")} />
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
