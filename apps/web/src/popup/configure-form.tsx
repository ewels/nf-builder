// The Configure tab of the edit popup (F-303, F-316, F-306, F-323, UX-41): one form per kind of declaration, chosen by the form's kind.
// Presentational: it edits the draft through `onChange` and knows nothing of the engine (AR-31).
import type {
  DeclarationForm,
  FieldProblem,
  FormChoices,
  LegacyProcessForm,
  TypedProcessForm,
  WorkflowForm,
} from "@nf-builder/engine";
import type { JSX } from "react";
import { ChainFormView } from "./chain-form";
import { FactoryFormView } from "./factory-form";
import { FunctionFormView } from "./function-form";
import { IncludeFormView } from "./include-form";
import { LegacyProcessFormView } from "./legacy-process-form";
import { OutputsFormView } from "./outputs-form";
import { ParamsFormView } from "./params-form";
import { ProcessForm } from "./process-form";
import { RecordFormView } from "./record-form";
import { WorkflowFormView } from "./workflow-form";

export type DraftChange = (draft: DeclarationForm) => DeclarationForm;

export function ConfigureForm({
  draft,
  choices,
  fields,
  onChange,
  disabled = false,
}: {
  readonly draft: DeclarationForm;
  readonly choices: FormChoices;
  /** The fields a refusal is about; each is marked and the first focused. */
  readonly fields: readonly FieldProblem[];
  readonly onChange: (change: DraftChange) => void;
  readonly disabled?: boolean;
}): JSX.Element {
  switch (draft.kind) {
    case "typedProcess":
      return (
        <ProcessForm
          draft={draft}
          choices={choices}
          fields={fields}
          disabled={disabled}
          onChange={(change) =>
            onChange((d) =>
              d.kind === "typedProcess" ? change(d as TypedProcessForm) : d,
            )
          }
        />
      );
    case "legacyProcess":
      return (
        <LegacyProcessFormView
          draft={draft}
          choices={choices}
          fields={fields}
          disabled={disabled}
          onChange={(change) =>
            onChange((d) =>
              d.kind === "legacyProcess" ? change(d as LegacyProcessForm) : d,
            )
          }
        />
      );
    case "workflow":
      return (
        <WorkflowFormView
          draft={draft}
          choices={choices}
          fields={fields}
          disabled={disabled}
          onChange={(change) =>
            onChange((d) =>
              d.kind === "workflow" ? change(d as WorkflowForm) : d,
            )
          }
        />
      );
    case "params":
      return (
        <ParamsFormView
          draft={draft}
          choices={choices}
          fields={fields}
          disabled={disabled}
          onChange={(change) =>
            onChange((d) => (d.kind === "params" ? change(d) : d))
          }
        />
      );
    case "outputs":
      return (
        <OutputsFormView
          draft={draft}
          choices={choices}
          fields={fields}
          disabled={disabled}
          onChange={(change) =>
            onChange((d) => (d.kind === "outputs" ? change(d) : d))
          }
        />
      );
    case "chain":
      return (
        <ChainFormView
          draft={draft}
          choices={choices}
          fields={fields}
          disabled={disabled}
          onChange={(change) =>
            onChange((d) => (d.kind === "chain" ? change(d) : d))
          }
        />
      );
    case "factory":
      return (
        <FactoryFormView
          draft={draft}
          choices={choices}
          fields={fields}
          disabled={disabled}
          onChange={(change) =>
            onChange((d) => (d.kind === "factory" ? change(d) : d))
          }
        />
      );
    case "record":
      return (
        <RecordFormView
          draft={draft}
          choices={choices}
          fields={fields}
          disabled={disabled}
          onChange={(change) =>
            onChange((d) => (d.kind === "record" ? change(d) : d))
          }
        />
      );
    case "function":
      return (
        <FunctionFormView
          draft={draft}
          choices={choices}
          fields={fields}
          disabled={disabled}
          onChange={(change) =>
            onChange((d) => (d.kind === "function" ? change(d) : d))
          }
        />
      );
    case "include":
      return (
        <IncludeFormView
          draft={draft}
          choices={choices}
          fields={fields}
          disabled={disabled}
          onChange={(change) =>
            onChange((d) => (d.kind === "include" ? change(d) : d))
          }
        />
      );
  }
}
