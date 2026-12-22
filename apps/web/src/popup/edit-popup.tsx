// The edit popup (F-303, F-304, UX-40, UX-41, UX-43, UX-44): a modal with a Configure tab and a Code tab. A lazily loaded
// chunk. Apply applies the draft as one undo step; Cancel discards it, and so does Esc, which asks first when the code
// draft was edited (amends ADR 0066).
import {
  type DeclarationForm,
  type FormAddress,
  formChanged,
  formHeading,
  formTitle,
} from "@nf-builder/engine";
import type { JSX } from "react";
import { useEffect, useId, useRef, useState } from "react";
import { showModalOnce } from "../project/project-dialogs";
import { useReadOnly } from "../read-only/read-only-store";
import { DialogClose } from "../ui/dialog-close";
import { DialogFooter } from "../ui/dialog-frame";
import { CodeTab } from "./code-tab";
import { ConfigureForm } from "./configure-form";
import { DocsForm } from "./docs-form";
import { fieldName, focusField } from "./form-fields";
import { MigrateDialog } from "./migrate-dialog";
import "./popup.css";
import {
  canApply,
  isCodeBlocked,
  popupStore,
  type Section,
  usePopup,
} from "./popup-store";

const REGISTRY_NOTE =
  "This is a registry module. Editing it here means an update will overwrite your changes.";

/** A ref that takes the focus when the element mounts (the discard prompt appears on Esc). */
const focusOnMount = (element: HTMLElement | null): void => element?.focus();

export default function EditPopup(): JSX.Element | null {
  const status = usePopup((s) => s.status);
  return status === "editing" || status === "applying" ? <PopupDialog /> : null;
}

function PopupDialog(): JSX.Element | null {
  const state = usePopup((s) => s);
  const readOnly = useReadOnly();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const section =
    state.status === "editing" || state.status === "applying"
      ? state.section
      : null;
  const [showWhole, setShowWhole] = useState(false);
  // the Code tab mounts when first shown and then stays, so its model and undo stack live as long as the popup
  const [codeSeen, setCodeSeen] = useState(section === "code");
  useEffect(() => {
    if (section === "code") setCodeSeen(true);
  }, [section]);
  const opener = state.status === "closed" ? null : state.opener;
  const node = state.status === "closed" ? null : state.node;
  useEffect(() => showModalOnce(dialog.current), []);
  // the field the opener asked for (a documentation suggestion, F-312), else the form's first one, focused once the popup shows
  const focus =
    state.status === "editing" || state.status === "applying"
      ? state.focus
      : null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: acts once, when the popup opens
  useEffect(() => {
    const body = dialog.current?.querySelector<HTMLElement>(".dialog-body");
    if (focus === null) {
      // no field was asked for: the first control of the form, never the head's × (ADR 0103)
      body?.querySelector<HTMLElement>("[data-field]:not(:disabled)")?.focus();
      return;
    }
    focusField(dialog.current, fieldName(focus.section, focus.row, focus.part));
  }, []);
  // the focus goes back to what opened the popup, or to its node if that was replaced; with neither, to the centre
  useEffect(
    () => () => {
      const back =
        opener?.isConnected === true
          ? opener
          : document.querySelector<HTMLElement>(
              `.react-flow__node[data-id="${CSS.escape(node ?? "")}"]`,
            );
      (back ?? document.querySelector<HTMLElement>("main"))?.focus();
    },
    [opener, node],
  );
  if (state.status !== "editing" && state.status !== "applying") return null;
  const applying = state.status === "applying";
  const actions = popupStore.getState();
  const codeBlocked = isCodeBlocked(state);
  const edited = state.code.touched || formChanged(state.original, state.draft);
  const heading = formHeading(state.at, state.original.kind);
  const title = formTitle(state.at, state.original.kind);
  // a statement has no name of its own: the chain's operators or the factory read better than its kind
  const o = state.original;
  const shownName =
    o.kind === "chain"
      ? o.steps
          .flatMap((s) => (s.kind === "step" && s.operator ? [s.operator] : []))
          .join(" → ") || heading.name
      : o.kind === "factory"
        ? `${o.namespace}.${o.factory}`
        : heading.name;
  const isProcess =
    state.original.kind === "typedProcess" ||
    state.original.kind === "legacyProcess";
  const tabs: readonly { section: Section; label: string }[] = [
    { section: "configure", label: "Configure" },
    { section: "code", label: "Code" },
    ...(isProcess ? [{ section: "docs" as const, label: "Docs" }] : []),
  ];
  const tabBlocked = (section: Section) => codeBlocked && section !== "code";
  /** Esc and the × share this: close, or ask first when the code was edited. */
  const requestCancel = () => {
    if (applying) return;
    if (state.discarding) actions.keepEditing();
    else actions.requestClose();
  };
  return (
    <dialog
      ref={dialog}
      className="dialog edit-popup"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        requestCancel();
      }}
      onClose={() => actions.closePopup()}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void actions.applyPopup();
        }}
      >
        <div className="dialog-head">
          <span
            className={`popup-kind kind-${heading.tone}`}
            aria-hidden="true"
          >
            {heading.letter}
          </span>
          <div className="dialog-head-text">
            <h2 id={titleId} className="mono">
              <span className="visually-hidden">
                {title.slice(0, title.length - heading.name.length)}
              </span>
              {shownName}
            </h2>
            <div className="hint">
              {heading.path} · {heading.kindWord}
            </div>
          </div>
          <DialogClose onClick={requestCancel} disabled={applying} />
        </div>
        <div
          role="tablist"
          aria-label="Edit sections"
          className="popup-tabs"
          onKeyDown={(event) => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            // the tabs that can be shown: with code that doesn't parse, only Code
            const shown = tabs.filter((t) => !tabBlocked(t.section));
            const at = shown.findIndex((t) => t.section === state.section);
            const by = event.key === "ArrowRight" ? 1 : -1;
            const next = shown[(at + by + shown.length) % shown.length];
            if (next === undefined) return;
            void actions.showSection(next.section);
            document.getElementById(`${titleId}-${next.section}`)?.focus();
          }}
        >
          {tabs.map((t) => {
            // the code on show doesn't parse: only Code can be shown until it does
            const blocked = tabBlocked(t.section);
            return (
              <button
                key={t.section}
                className="subtab"
                type="button"
                role="tab"
                id={`${titleId}-${t.section}`}
                aria-selected={state.section === t.section}
                aria-controls={`${titleId}-${t.section}-panel`}
                aria-disabled={blocked || undefined}
                title={
                  blocked
                    ? `Fix the code first: ${state.code.message ?? ""}`
                    : undefined
                }
                tabIndex={state.section === t.section ? 0 : -1}
                onClick={() => void actions.showSection(t.section)}
              >
                {t.label}
              </button>
            );
          })}
        </div>
        <div className="dialog-body">
          {state.at.kind === "declaration" &&
          state.at.path.startsWith("modules/nf-core/") ? (
            <p className="popup-note">{REGISTRY_NOTE}</p>
          ) : null}
          <div
            role="tabpanel"
            id={`${titleId}-configure-panel`}
            aria-labelledby={`${titleId}-configure`}
            className="popup-panel"
            hidden={state.section !== "configure"}
          >
            {/* Configure and Docs edit the same fields: one of them is mounted at a time */}
            {state.section === "docs" ? null : (
              <ConfigureForm
                draft={state.draft}
                choices={state.choices}
                fields={state.fields}
                disabled={applying}
                onChange={(change) => actions.updateDraft(change)}
              />
            )}
          </div>
          {isProcess ? (
            <div
              role="tabpanel"
              id={`${titleId}-docs-panel`}
              aria-labelledby={`${titleId}-docs`}
              className="popup-panel"
              hidden={state.section !== "docs"}
            >
              {state.section === "docs" &&
              (state.draft.kind === "typedProcess" ||
                state.draft.kind === "legacyProcess") ? (
                <DocsForm
                  draft={state.draft}
                  fields={state.fields}
                  disabled={applying}
                  onChange={(change) =>
                    actions.updateDraft((d) =>
                      d.kind === "typedProcess" || d.kind === "legacyProcess"
                        ? change(d)
                        : d,
                    )
                  }
                />
              ) : null}
            </div>
          ) : null}
          <div
            role="tabpanel"
            id={`${titleId}-code-panel`}
            aria-labelledby={`${titleId}-code`}
            className="popup-panel"
            hidden={state.section !== "code"}
          >
            {codeSeen ? (
              <CodeTab
                path={heading.path}
                name={heading.name}
                text={state.code.text}
                span={state.span}
                check={state.code.check}
                problems={state.code.problems}
                message={state.code.message}
                lints={state.code.lints}
                showWhole={showWhole}
                onToggleWhole={() => setShowWhole((on) => !on)}
                onChange={(text) => actions.editCode(text)}
                onFormat={() => void actions.formatCode()}
              />
            ) : null}
          </div>
        </div>
        <p role="status" className="popup-message">
          {state.message}
        </p>
        {state.discarding ? (
          <div role="alert" className="popup-discard">
            <p>Discard your changes to the code?</p>
            <button
              type="button"
              className="btn btn-secondary"
              // the safe choice has the focus, so Enter doesn't discard
              // the prompt appears on Esc and takes the focus from the editor
              ref={focusOnMount}
              onClick={() => actions.keepEditing()}
            >
              Keep editing
            </button>
            <button
              className="btn btn-danger"
              type="button"
              onClick={() => actions.closePopup()}
            >
              Discard
            </button>
          </div>
        ) : null}
        <DialogFooter
          className="popup-actions"
          hint="Changes apply as one undo step"
        >
          {/* offered from the process as the project has it: with edits pending the draft would be left behind */}
          {state.migration !== null && !readOnly && !edited ? (
            <button
              type="button"
              className="btn btn-secondary popup-migrate"
              onClick={() => actions.openMigrate()}
              disabled={applying}
            >
              Migrate to typed
            </button>
          ) : null}
          <button
            className="btn btn-secondary"
            type="button"
            onClick={() => actions.closePopup()}
            disabled={applying}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={applying || !canApply(state)}
          >
            {applying ? "Applying…" : "Apply"}
          </button>
        </DialogFooter>
      </form>
      {state.migrating && state.migration !== null ? (
        <MigrateDialog at={state.at} onClose={() => actions.cancelMigrate()} />
      ) : null}
    </dialog>
  );
}
