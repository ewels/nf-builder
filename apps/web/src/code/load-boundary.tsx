import type { JSX } from "react";
import { Component } from "react";

/**
 * A lazy chunk that fails to load (the Monaco editor or diff) leaves the rest of the view usable: `message` is shown in
 * its place, or nothing when it is null; `onFail` is called once the chunk has failed.
 */
export class LoadBoundary extends Component<
  {
    readonly message: string | null;
    readonly onFail?: () => void;
    readonly children: JSX.Element;
  },
  { readonly failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFail?.();
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return this.props.message === null ? null : (
      <p className="muted">{this.props.message}</p>
    );
  }
}
