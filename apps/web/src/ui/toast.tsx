// The toast region (F-319, UX-05, QA-10): one polite live region, an assertive one for errors, mounted once in AppShell.
// A modal <dialog> makes the rest of the page inert, so while one is open the region is rendered inside it.
import { type JSX, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useStore } from "zustand";
import {
  dismissToast,
  pauseToast,
  resumeToast,
  type Toast,
  toastStore,
} from "./toast-store";
import "./ui.css";

function openDialog(): HTMLDialogElement | null {
  const open = document.querySelectorAll<HTMLDialogElement>("dialog[open]");
  return open.length === 0 ? null : (open[open.length - 1] ?? null);
}

/** The open modal dialog, or null; follows dialogs opening and closing. */
function useOpenDialog(): HTMLDialogElement | null {
  const [dialog, setDialog] = useState<HTMLDialogElement | null>(null);
  useEffect(() => {
    const sync = () => setDialog(openDialog());
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["open"],
    });
    return () => observer.disconnect();
  }, []);
  return dialog;
}

function ToastItem({ toast: t }: { toast: Toast }): JSX.Element {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset draws a border and legend box; this group only carries handlers for focus within
    <div
      className="toast"
      data-toast
      data-tone={t.tone}
      role="group"
      onMouseEnter={() => pauseToast(t.id)}
      onMouseLeave={() => resumeToast(t.id)}
      onFocus={() => pauseToast(t.id)}
      onBlur={() => resumeToast(t.id)}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          dismissToast(t.id);
        }
      }}
    >
      <span className="toast-text">{t.text}</span>
      {t.action ? (
        <button
          type="button"
          className="toast-action"
          onClick={() => {
            t.action?.run();
            dismissToast(t.id);
          }}
        >
          {t.action.label}
        </button>
      ) : null}
      <button
        type="button"
        className="toast-dismiss"
        aria-label="Dismiss"
        onClick={() => dismissToast(t.id)}
      >
        <span aria-hidden="true">×</span>
      </button>
    </div>
  );
}

export function ToastRegion(): JSX.Element {
  const toasts = useStore(toastStore, (s) => s.toasts);
  const dialog = useOpenDialog();
  const body = (
    <div className="toast-region">
      <div role="status" aria-live="polite">
        {toasts
          .filter((t) => t.tone !== "error")
          .map((t) => (
            <ToastItem key={t.id} toast={t} />
          ))}
      </div>
      <div aria-live="assertive">
        {toasts
          .filter((t) => t.tone === "error")
          .map((t) => (
            <ToastItem key={t.id} toast={t} />
          ))}
      </div>
    </div>
  );
  return dialog === null ? body : createPortal(body, dialog);
}
