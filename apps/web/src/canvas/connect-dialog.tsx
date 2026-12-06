// The keyboard route to Connect (UX-25, UX-51, QA-11, F-701, ADR 0105): a dialog opened from a node's "Connect…" action
// that lists what an output can feed, the add-an-input choices of call nodes among it. Refused choices stay in the list,
// disabled, with their reason as the description. Enter connects; Escape or Cancel closes, and the canvas returns
// focus to the node.
import type { ConnectChoice, PortRef } from "@nf-builder/engine";
import { type JSX, useId, useState } from "react";
import { useModal } from "../project/project-dialogs";
import { DialogFooter, DialogHead } from "../ui/dialog-frame";
import { Listbox, type SelectOption } from "../ui/listbox";
import { Select } from "../ui/select";

export const choiceKey = (c: ConnectChoice): string =>
  c.kind === "port"
    ? `port\u0000${c.node}\u0000${c.port}`
    : `add\u0000${c.node}`;

const describe = (c: ConnectChoice): string | undefined =>
  c.kind === "port" ? (c.reason ?? undefined) : `${c.plan.label}.`;

export function ConnectDialog({
  from,
  outputs,
  choices,
  onFrom,
  onChoose,
  onClose,
}: {
  /** The output being connected. */
  readonly from: PortRef;
  /** The node's outputs; a Select names the one to connect when there are several. */
  readonly outputs: readonly { readonly id: string; readonly label: string }[];
  /** What the engine offers for `from`; null while it is being asked. */
  readonly choices: readonly ConnectChoice[] | null;
  /** Another output was picked. */
  readonly onFrom: (port: string) => void;
  readonly onChoose: (choice: ConnectChoice) => void;
  readonly onClose: () => void;
}): JSX.Element {
  const modal = useModal(onClose);
  const titleId = useId();
  const outputId = useId();
  const noteId = useId();
  const options: readonly SelectOption[] = (choices ?? []).map((c) => ({
    value: choiceKey(c),
    label: c.label,
    description: describe(c),
    disabled: c.kind === "port" && c.status === "refused",
  }));
  const [picked, setPicked] = useState<string | null>(null);
  const firstEnabled = options.find((o) => o.disabled !== true)?.value ?? "";
  const stillThere = options.some((o) => o.value === picked && !o.disabled);
  const value = picked !== null && stillThere ? picked : firstEnabled;
  const choose = (key: string) => {
    const found = (choices ?? []).find((c) => choiceKey(c) === key);
    if (found === undefined) return;
    modal.ref.current?.close();
    onChoose(found);
  };
  const output = outputs.find((o) => o.id === from.port);
  return (
    <dialog
      ref={modal.ref}
      className="dialog dialog-md"
      aria-labelledby={titleId}
      onClose={onClose}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <DialogHead
        titleId={titleId}
        title={<>Connect {output?.label ?? from.port}</>}
        onClose={() => modal.ref.current?.close()}
      />
      <div className="dialog-body">
        {outputs.length > 1 ? (
          <Select
            aria-label="Output"
            value={from.port}
            options={outputs.map((o) => ({ value: o.id, label: o.label }))}
            onChange={onFrom}
          />
        ) : null}
        <p id={noteId}>
          {choices === null
            ? "Looking for inputs…"
            : options.length === 0
              ? "Nothing here can take this output."
              : "Choose where this output goes. Enter connects."}
        </p>
        <Listbox
          aria-labelledby={titleId}
          aria-describedby={noteId}
          rows={Math.min(8, Math.max(3, options.length))}
          value={value}
          options={options}
          onChange={setPicked}
          onActivate={choose}
        />
      </div>
      <DialogFooter>
        <button
          className="btn btn-secondary"
          type="button"
          onClick={() => modal.ref.current?.close()}
        >
          Cancel
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={value === ""}
          onClick={() => choose(value)}
        >
          Connect
        </button>
      </DialogFooter>
    </dialog>
  );
}
