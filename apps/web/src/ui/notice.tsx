// A full-width tinted note for a persistent state (F-716, design README "Banner and inline note"): icon, sentence and
// an optional action on the right. It is not a live region: the state is shown, not announced.
import type { JSX, ReactNode } from "react";
import { GlyphIcon } from "../shell/icons";
import "./controls.css";

export interface NoticeProps {
  readonly tone: "info" | "warning" | "danger";
  readonly icon?: boolean;
  readonly children: ReactNode;
  readonly action?: ReactNode;
}

export function Notice({
  tone,
  icon = true,
  children,
  action,
}: NoticeProps): JSX.Element {
  return (
    <div className={`notice notice-${tone}`}>
      {icon ? <GlyphIcon name={tone === "info" ? "info" : "error"} /> : null}
      <div className="notice-body">{children}</div>
      {action}
    </div>
  );
}
