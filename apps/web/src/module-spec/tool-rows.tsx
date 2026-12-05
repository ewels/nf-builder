// The tools of the meta.yml form (F-604, FI-20): add, remove and edit the description, links, identifier and licences of
// each tool. Other fields of a tool are kept when it is edited, and dropped only if the tool is removed or added.
import type { SpecJson, SpecToolRow } from "@nf-builder/engine";
import { type JSX, useState } from "react";
import { CommitInput, type SetField } from "./param-rows";

const TOOL_FIELDS: readonly [string, string][] = [
  ["description", "Description"],
  ["homepage", "Homepage"],
  ["documentation", "Documentation"],
  ["tool_dev_url", "Development URL"],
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
  const [name, setName] = useState("");
  return (
    <section
      className="spec-section"
      aria-label="Tools"
      data-spec-section="tools"
    >
      <h3>Tools</h3>
      {tools.length === 0 ? <p className="muted">None.</p> : null}
      <ul>
        {tools.map((tool, i) => (
          <li key={tool.pointer.join(".")} className="spec-tool">
            <strong>{tool.name}</strong>
            {TOOL_FIELDS.map(([field, label]) => {
              const value = tool.fields[field];
              return (
                <div key={field} className="spec-tool-field">
                  <span>{label}</span>
                  <CommitInput
                    label={`${label} of ${tool.name}`}
                    value={typeof value === "string" ? value : ""}
                    disabled={disabled}
                    onCommit={(v) =>
                      onSet(
                        ["tools", i, tool.name, field],
                        v === "" ? undefined : v,
                      )
                    }
                  />
                </div>
              );
            })}
            <div className="spec-tool-field">
              <span>Licences</span>
              <CommitInput
                label={`Licences of ${tool.name}`}
                value={
                  Array.isArray(tool.fields.licence)
                    ? tool.fields.licence.join(", ")
                    : ""
                }
                disabled={disabled}
                onCommit={(v) =>
                  onSet(
                    ["tools", i, tool.name, "licence"],
                    v.trim() === ""
                      ? undefined
                      : v
                          .split(",")
                          .map((s) => s.trim())
                          .filter((s) => s !== ""),
                  )
                }
              />
            </div>
            <button
              className="btn btn-ghost btn-sm"
              type="button"
              disabled={disabled}
              aria-label={`Remove tool ${tool.name}`}
              onClick={() =>
                onSet(["tools"], tools.filter((_, j) => j !== i).map(toJson))
              }
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
      <form
        className="spec-add"
        onSubmit={(e) => {
          e.preventDefault();
          const clean = name.trim();
          if (clean === "") return;
          onSet(
            ["tools"],
            [...tools.map(toJson), { [clean]: { description: "" } }],
          );
          setName("");
        }}
      >
        <input
          type="text"
          aria-label="New tool name"
          value={name}
          disabled={disabled}
          onChange={(e) => setName(e.target.value)}
        />
        <button
          className="btn btn-secondary"
          type="submit"
          disabled={disabled || name.trim() === ""}
        >
          Add tool
        </button>
      </form>
    </section>
  );
}
