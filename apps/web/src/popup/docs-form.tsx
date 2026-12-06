// The Docs tab of the edit popup for a process (F-711, UX-46, LA-50 to LA-52): the process's description and one line of
// description for each input and output. It edits the same draft fields as Configure, which the engine writes as the doc
// comment (`@param`, `@return`). Presentational: it edits the draft through `onChange` (AR-31).
import {
  type FieldProblem,
  keptOutput,
  type LegacyProcessForm,
  legacyInputName,
  type TypedProcessForm,
} from "@nf-builder/engine";
import { type JSX, useId } from "react";
import { FormRow } from "../ui/form-row";
import { replaceAt, useFormFields } from "./form-fields";
import { SectionHead } from "./section-head";

type Draft = TypedProcessForm | LegacyProcessForm;

export function DocsForm({
  draft,
  fields,
  onChange,
  disabled = false,
}: {
  readonly draft: Draft;
  /** The fields a refusal is about; each is marked and the first focused. */
  readonly fields: readonly FieldProblem[];
  readonly onChange: (change: (draft: Draft) => Draft) => void;
  readonly disabled?: boolean;
}): JSX.Element {
  const { root, text, area } = useFormFields(fields);
  const inputsId = useId();
  const outputsId = useId();
  const set = <K extends "inputs" | "outputs">(
    key: K,
    i: number,
    description: string,
  ) =>
    onChange((d) => {
      const rows = d[key] as readonly { description: string }[];
      const row = rows[i];
      return row === undefined
        ? d
        : ({
            ...d,
            [key]: replaceAt(rows, i, { ...row, description }),
          } as Draft);
    });
  const inputs = draft.inputs.flatMap((row, i) => {
    if (draft.kind === "typedProcess") {
      const r = row as TypedProcessForm["inputs"][number];
      return r.kind === "named"
        ? [{ i, name: r.name, value: r.description }]
        : [];
    }
    const r = row as LegacyProcessForm["inputs"][number];
    const name = r.kind === "qualified" ? legacyInputName(r) : "";
    return r.kind === "qualified" && name !== ""
      ? [{ i, name, value: r.description }]
      : [];
  });
  const outputs = draft.outputs.flatMap((row, i) => {
    if (draft.kind === "typedProcess") {
      const r = row as TypedProcessForm["outputs"][number];
      return keptOutput(r) === null
        ? [{ i, name: r.name || `output ${i + 1}`, value: r.description }]
        : [];
    }
    const r = row as LegacyProcessForm["outputs"][number];
    return r.kind === "qualified"
      ? [{ i, name: r.emit || `output ${i + 1}`, value: r.description }]
      : [];
  });
  const rows = (
    section: "inputs" | "outputs",
    items: readonly { i: number; name: string; value: string }[],
    noun: string,
  ) =>
    items.map(({ i, name, value }) => (
      <FormRow key={i} label={<code>{name}</code>}>
        {(c) =>
          text(
            section,
            i,
            "description",
            `${noun} description`,
            value,
            (v) => set(section, i, v),
            { inline: true, id: c.id },
          )
        }
      </FormRow>
    ));
  return (
    <div ref={root} className="configure-form">
      <fieldset className="popup-form" disabled={disabled}>
        <section className="popup-section">
          <FormRow label="Description">
            {(c) =>
              area(
                "description",
                "Description",
                draft.description,
                (v) => onChange((d) => ({ ...d, description: v })),
                false,
                3,
                c.id,
              )
            }
          </FormRow>
        </section>
        <section className="popup-section" aria-labelledby={inputsId}>
          <SectionHead id={inputsId} title="Inputs" />
          {rows("inputs", inputs, "Input")}
        </section>
        <section className="popup-section" aria-labelledby={outputsId}>
          <SectionHead id={outputsId} title="Outputs" />
          {rows("outputs", outputs, "Output")}
        </section>
      </fieldset>
    </div>
  );
}
