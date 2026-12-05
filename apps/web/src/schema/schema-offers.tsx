// Params of the params block that the schema lacks (F-602, FI-11): each with a group to put it in and Add.
import type { SchemaForm, SchemaOffer } from "@nf-builder/engine";
import { type JSX, useState } from "react";
import { Select } from "../ui/select";
import { UNGROUPED_TITLE } from "./schema-ctx";
import type { RowHome } from "./schema-ops";

function Offer({
  offer,
  form,
  disabled,
  rows,
  onAdd,
}: {
  readonly rows: boolean;
  readonly offer: SchemaOffer;
  readonly form: SchemaForm;
  readonly disabled: boolean;
  readonly onAdd: (home: RowHome) => void;
}): JSX.Element {
  const [home, setHome] = useState<RowHome>(form.groups[0]?.key ?? null);
  return (
    <li className="schema-offer" data-offer={offer.name}>
      <span className="schema-offer-name">{offer.name}</span>
      <span className="schema-row-type">{offer.entry.type}</span>
      {rows ? null : (
        <Select
          aria-label={`Group for ${offer.name}`}
          value={home ?? ""}
          disabled={disabled}
          options={[
            ...form.groups.map((g) => ({
              value: g.key,
              label: g.title || g.key,
            })),
            { value: "", label: UNGROUPED_TITLE },
          ]}
          onChange={(next) => setHome(next === "" ? null : next)}
        />
      )}
      <button
        className="btn btn-secondary btn-sm"
        type="button"
        aria-label={
          rows
            ? `Add column ${offer.name} to the samplesheet schema`
            : `Add ${offer.name} to the schema`
        }
        disabled={disabled}
        onClick={() => onAdd(home)}
      >
        Add
      </button>
    </li>
  );
}

export function SchemaOffers({
  offers,
  form,
  disabled,
  rows = false,
  onAdd,
}: {
  readonly rows?: boolean;
  readonly offers: readonly SchemaOffer[];
  readonly form: SchemaForm;
  readonly disabled: boolean;
  readonly onAdd: (name: string, home: RowHome) => void;
}): JSX.Element | null {
  if (offers.length === 0) return null;
  return (
    <section
      className="schema-offers"
      aria-label={rows ? "Not in the samplesheet schema" : "Not in the schema"}
    >
      <h3>{rows ? "Not in the samplesheet schema" : "Not in the schema"}</h3>
      <ul>
        {offers.map((o) => (
          <Offer
            key={o.name}
            offer={o}
            form={form}
            disabled={disabled}
            rows={rows}
            onAdd={(home) => onAdd(o.name, home)}
          />
        ))}
      </ul>
    </section>
  );
}
