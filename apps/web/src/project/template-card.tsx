// One template of the New project dialog as a card (F-712, UX-60): a radio named by the title and described by the
// description and the counts. Presentational (AR-31).
import type { TemplateCard as Template } from "@nf-builder/engine";
import { type JSX, useId } from "react";
import { plural } from "../import/import-summary";

export function TemplateCard({
  template,
  checked,
  name,
  onChoose,
}: {
  readonly template: Template;
  readonly checked: boolean;
  /** The radio group's name. */
  readonly name: string;
  onChoose(id: string): void;
}): JSX.Element {
  const ids = useId();
  return (
    <label className="card card-pick">
      <input
        type="radio"
        className="choice-input"
        name={name}
        checked={checked}
        onChange={() => onChoose(template.id)}
        aria-labelledby={`${ids}-title`}
        aria-describedby={`${ids}-description ${ids}-meta`}
      />
      <span className="card-pick-title" id={`${ids}-title`}>
        {template.name}
      </span>
      <span className="card-pick-description" id={`${ids}-description`}>
        {template.description}
      </span>
      <span className="card-pick-meta" id={`${ids}-meta`}>
        {`${plural(template.processes, "process", "processes")} · ${plural(template.files, "file", "files")}`}
      </span>
    </label>
  );
}
