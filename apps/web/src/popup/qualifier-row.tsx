// One qualifier line of a legacy process's Configure form (F-306, UX-41): a qualifier chosen from the catalogue's list, its
// value and named options, or for a `tuple` a list of components, each a qualifier with a value and options. Presentational:
// no engine knowledge (AR-31).
import type { QualifiedItem } from "@nf-builder/engine";
import type { JSX } from "react";
import { GlyphIcon } from "../shell/icons";
import { IconButton } from "../ui/icon-button";
import { Select } from "../ui/select";
import { type FormFields, replaceAt, withoutAt } from "./form-fields";

/** The qualifiers to offer when the pack gave none. */
export const FALLBACK_QUALIFIERS = {
  inputs: ["each", "env", "path", "stdin", "tuple", "val"],
  outputs: ["env", "eval", "path", "stdout", "tuple", "val"],
} as const;

/** The parts of a line the editor changes. */
export interface Line {
  readonly qualifier: string;
  readonly arg: string;
  readonly options: string;
  readonly components: readonly QualifiedItem[];
}

const COMPONENT_NOT = new Set(["tuple", "each"]);

/** A line has no value of its own when the qualifier takes none. */
const bare = (qualifier: string): boolean =>
  qualifier === "stdin" || qualifier === "stdout";

function QualifierSelect({
  fields,
  section,
  row,
  part,
  label,
  value,
  choices,
  onChange,
}: {
  readonly fields: FormFields;
  readonly section: string;
  readonly row: number;
  readonly part: string;
  readonly label: string;
  readonly value: string;
  readonly choices: readonly string[];
  readonly onChange: (qualifier: string) => void;
}): JSX.Element {
  const f = fields.field(section, row, part, label);
  // a qualifier the list doesn't have (a deprecated one) stays selectable as it is, so showing the row changes nothing
  const list = choices.includes(value) ? choices : [value, ...choices];
  return (
    <span className="popup-field">
      <Select
        {...f.props}
        value={value}
        options={list.map((q) => ({ value: q, label: q }))}
        onChange={onChange}
      />
      {f.message}
    </span>
  );
}

export function QualifiedLine({
  fields,
  section,
  noun,
  index,
  name,
  line,
  qualifiers,
  onChange,
}: {
  readonly fields: FormFields;
  readonly section: "inputs" | "outputs";
  /** "input" or "output", for the labels. */
  readonly noun: string;
  readonly index: number;
  /** The row's name for the buttons' labels. */
  readonly name: string;
  readonly line: Line;
  readonly qualifiers: readonly string[];
  readonly onChange: (patch: Partial<Line>) => void;
}): JSX.Element {
  const { text } = fields;
  const ofComponent = qualifiers.filter((q) => !COMPONENT_NOT.has(q));
  const setQualifier = (qualifier: string) => {
    if (qualifier === "tuple" && line.qualifier !== "tuple")
      // the line's value becomes the tuple's first component
      onChange({
        qualifier,
        arg: "",
        options: "",
        components: [
          {
            qualifier: ofComponent.includes(line.qualifier)
              ? line.qualifier
              : "val",
            arg: line.arg,
            options: line.options,
          },
        ],
      });
    else if (qualifier !== "tuple" && line.qualifier === "tuple")
      onChange({
        qualifier,
        arg: line.components[0]?.arg ?? "",
        options: "",
        components: [],
      });
    else onChange({ qualifier });
  };
  return (
    <div className="popup-qualified">
      <QualifierSelect
        fields={fields}
        section={section}
        row={index}
        part="qualifier"
        label={`${noun[0]?.toUpperCase()}${noun.slice(1)} qualifier`}
        value={line.qualifier}
        choices={qualifiers}
        onChange={setQualifier}
      />
      {line.qualifier === "tuple" ? (
        <div className="popup-components">
          {line.components.map((c, j) => {
            const setComponent = (patch: Partial<QualifiedItem>) =>
              onChange({
                components: replaceAt(line.components, j, { ...c, ...patch }),
              });
            return (
              // components have no identity of their own; the draft is replaced as a whole on every change
              // biome-ignore lint/suspicious/noArrayIndexKey: see above
              <div key={j} className="popup-component">
                <QualifierSelect
                  fields={fields}
                  section={section}
                  row={index}
                  part={`components.${j}.qualifier`}
                  label={`Component ${j + 1} qualifier`}
                  value={c.qualifier}
                  choices={ofComponent}
                  onChange={(qualifier) => setComponent({ qualifier })}
                />
                {bare(c.qualifier)
                  ? null
                  : text(
                      section,
                      index,
                      `components.${j}.arg`,
                      `Component ${j + 1} value`,
                      c.arg,
                      (v) => setComponent({ arg: v }),
                      { mono: true, inline: true },
                    )}
                {text(
                  section,
                  index,
                  `components.${j}.options`,
                  `Component ${j + 1} options`,
                  c.options,
                  (v) => setComponent({ options: v }),
                  { mono: true, inline: true },
                )}
                <IconButton
                  label={`Remove component ${j + 1} of ${noun} ${name}`}
                  icon={<GlyphIcon name="close" />}
                  onClick={() =>
                    onChange({ components: withoutAt(line.components, j) })
                  }
                />
              </div>
            );
          })}
          <button
            type="button"
            className="btn btn-ghost btn-sm popup-add"
            onClick={() =>
              onChange({
                components: [
                  ...line.components,
                  { qualifier: "val", arg: "", options: "" },
                ],
              })
            }
          >
            <GlyphIcon name="plus" />
            {`Add component to ${noun} ${name}`}
          </button>
          {fields.field(section, index, "components", "Components").message}
        </div>
      ) : bare(line.qualifier) ? null : (
        text(
          section,
          index,
          "arg",
          `${noun[0]?.toUpperCase()}${noun.slice(1)} value`,
          line.arg,
          (v) => onChange({ arg: v }),
          { mono: true, inline: true },
        )
      )}
      {/* a tuple has no value of its own: its options sit in the third column, its components under the line */}
      {line.qualifier === "tuple" ? <span aria-hidden="true" /> : null}
      {text(
        section,
        index,
        "options",
        `${noun[0]?.toUpperCase()}${noun.slice(1)} options`,
        line.options,
        (v) => onChange({ options: v }),
        { mono: true, inline: true },
      )}
    </div>
  );
}
