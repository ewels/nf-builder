// The picker of the Include and Include pipeline palette items (F-314, UX-15, QA-11, ADR 0076). A source can't be
// guessed, so this one add asks: a labelled list of what the worker found. Escape or Cancel closes it and the browser
// returns focus to the palette item that opened it.
import type { IncludeCandidate } from "@nf-builder/engine";
import { type JSX, useId, useState } from "react";
import { useStore } from "zustand";
import { useModal } from "../project/project-dialogs";
import { includePickerStore } from "./include-picker-store";
import { paletteAdd } from "./use-palette-add";

const optionText = (c: IncludeCandidate): string =>
  c.kind === "pipeline" ? c.path : `${c.name} (${c.kind}) from ${c.path}`;

const keyOf = (c: IncludeCandidate): string => `${c.path}\u0000${c.name}`;

/** The dialog for the pick in the store, or nothing. */
export function IncludeDialogHost(): JSX.Element | null {
  const current = useStore(includePickerStore, (s) => s.current);
  return current === null ? null : <IncludeDialog pick={current} />;
}

export function IncludeDialog({
  pick,
}: {
  readonly pick: NonNullable<
    ReturnType<typeof includePickerStore.getState>["current"]
  >;
}): JSX.Element {
  const close = () => includePickerStore.getState().close();
  const modal = useModal(close);
  const titleId = useId();
  const listId = useId();
  const [chosen, setChosen] = useState<string>(
    keyOf(pick.candidates[0] as IncludeCandidate),
  );
  const title = pick.kind === "pipeline" ? "Include pipeline" : "Include";
  const add = () => {
    const found = pick.candidates.find((c) => keyOf(c) === chosen);
    if (found === undefined) return;
    // closing the dialog first returns focus to the palette item, as Cancel does (UX-15, QA-11)
    modal.ref.current?.close();
    void paletteAdd(
      pick.item,
      pick.at,
      pick.kind === "pipeline"
        ? { path: found.path }
        : { path: found.path, name: found.name },
    );
  };
  return (
    <dialog
      ref={modal.ref}
      className="project-dialog include-dialog"
      aria-labelledby={titleId}
      onClose={close}
    >
      <h2 id={titleId}>{title}</h2>
      <p id={listId}>
        {pick.kind === "pipeline"
          ? "Choose the pipeline to include. It is called from this workflow."
          : "Choose what to include. A process, workflow or agent is also called from this workflow."}
      </p>
      <select
        className="include-list"
        size={Math.min(8, Math.max(3, pick.candidates.length))}
        aria-labelledby={titleId}
        aria-describedby={listId}
        value={chosen}
        onChange={(event) => setChosen(event.target.value)}
        onDoubleClick={add}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            add();
          }
        }}
      >
        {pick.candidates.map((c) => (
          <option key={keyOf(c)} value={keyOf(c)}>
            {optionText(c)}
          </option>
        ))}
      </select>
      <div className="dialog-buttons">
        <button type="button" onClick={() => modal.ref.current?.close()}>
          Cancel
        </button>
        <button type="button" className="primary" onClick={add}>
          {title}
        </button>
      </div>
    </dialog>
  );
}
