// The tools of the meta.yml form (F-604, FI-20, F-716): add, remove and edit the description, links, identifier and licences of
// each tool. Other fields of a tool are kept when it is edited, and dropped only if the tool is removed or added.
import type { SpecJson, SpecToolRow } from "@nf-builder/engine";
import { type JSX, useState } from "react";
import { ActionIcon } from "../ui/action-icons";
import { FormRow } from "../ui/form-row";
import { CommitInput, type SetField } from "./param-rows";

// The artboard's order, with the Development URL kept after Documentation (the schema allows it); Licences is a
// comma-separated list and sits in fourth place.
const TOOL_FIELDS: readonly [string, string][] = [
  ["description", "Description"],
  ["homepage", "Homepage"],
  ["documentation", "Documentation"],
  ["tool_dev_url", "Development URL"],
  ["licence", "Licences"],
  ["doi", "DOI"],
  ["identifier", "Identifier"],
];

const toJson = (tool: SpecToolRow): SpecJson => ({
  [tool.name]: { ...tool.fields } as { [key: string]: SpecJson },
});

export function ToolRows({
  tools,
  disabled,
  onSet,
}: {
  readonly tools: readonly SpecToolRow[];
  readonly disabled: boolean;
  readonly onSet: SetField;
}): JSX.Element {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const close = (): void => {
    setAdding(false);
    setName("");
  };
  const add = (): void => {
    const clean = name.trim();
    if (clean === "") return;
    onSet(["tools"], [...tools.map(toJson), { [clean]: { description: "" } }]);
    close();
  };
  return (
    <section
      className="card spec-section"
      aria-label="Tools"
      data-spec-section="tools"
    >
      <div className="spec-card-head">
        <span className="caps">Tools</span>
        <button
          className="btn btn-ghost btn-sm spec-add-tool"
          type="button"
          disabled={disabled}
          onClick={() => setAdding(true)}
        >
          <ActionIcon name="plus" />
          Add tool
        </button>
      </div>
      {tools.length === 0 && !adding ? (
        <p className="muted spec-none">None.</p>
      ) : null}
      <ul className="spec-tools">
        {tools.map((tool, i) => (
          <li key={tool.pointer.join(".")} className="spec-tool">
            <div className="spec-tool-head">
              <span className="mono spec-tool-name">{tool.name}</span>
              <button
                className="btn btn-ghost btn-sm spec-remove-tool"
                type="button"
                disabled={disabled}
                aria-label={`Remove tool ${tool.name}`}
                onClick={() =>
                  onSet(["tools"], tools.filter((_, j) => j !== i).map(toJson))
                }
              >
                <ActionIcon name="trash" />
                Remove tool
              </button>
            </div>
            {TOOL_FIELDS.map(([field, label]) => {
              const value = tool.fields[field];
              const text =
                field === "licence"
                  ? Array.isArray(value)
                    ? value.join(", ")
                    : ""
                  : typeof value === "string"
                    ? value
                    : "";
              return (
                <FormRow key={field} label={label}>
                  {(c) => (
                    <CommitInput
                      id={c.id}
                      label={`${label} of ${tool.name}`}
                      placeholder="Not set"
                      value={text}
                      disabled={disabled}
                      onCommit={(v) =>
                        onSet(
                          ["tools", i, tool.name, field],
                          v.trim() === ""
                            ? undefined
                            : field === "licence"
                              ? v
                                  .split(",")
                                  .map((x) => x.trim())
                                  .filter((x) => x !== "")
                              : v,
                        )
                      }
                    />
                  )}
                </FormRow>
              );
            })}
          </li>
        ))}
      </ul>
      {adding ? (
        <div className="spec-add-row">
          <FormRow label="Name">
            {(c) => (
              <input
                id={c.id}
                type="text"
                aria-label="New tool name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    add();
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    e.stopPropagation();
                    close();
                  }
                }}
                // biome-ignore lint/a11y/noAutofocus: the field opens on the button's request, so focus goes to it
                autoFocus
              />
            )}
          </FormRow>
        </div>
      ) : null}
    </section>
  );
}
