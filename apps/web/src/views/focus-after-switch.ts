// Where the focus goes when a mode switch removes the element that had it (F-701, QA-11): the code editor, or the tab
// panel, never the body.
const EDITOR =
  ".code-editor-host .native-edit-context, .code-editor-host textarea";
const PATIENCE_MS = 3000;

/** Whether the focus is on something inside `panel` (a node, a form field) rather than on a control outside it. */
export function focusInside(panel: Element | null): boolean {
  const active = document.activeElement;
  return (
    panel !== null &&
    active !== null &&
    active !== document.body &&
    panel.contains(active)
  );
}

/**
 * After a switch made with the focus inside `panel`: once the old element is gone, focus the code editor when it has
 * mounted (it loads lazily), or the panel itself when it doesn't within a few seconds.
 */
export function refocusAfterSwitch(panelId: string): void {
  const started = performance.now();
  const step = () => {
    const panel = document.getElementById(panelId);
    const active = document.activeElement;
    if (active !== null && active !== document.body && active.isConnected)
      return;
    const editor = panel?.querySelector<HTMLElement>(EDITOR) ?? null;
    if (editor !== null) {
      editor.focus();
      return;
    }
    if (performance.now() - started > PATIENCE_MS) {
      panel?.focus();
      return;
    }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
