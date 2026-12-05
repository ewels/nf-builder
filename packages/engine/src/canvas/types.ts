// The canvas view (F-205, AR-31): what the UI draws for a projection, as plain data. Every field is readonly.

import type { Dataflow, GraphNodeKind } from "@nf-builder/lang-core";

export type CanvasAppearance =
  | "process"
  | "agent"
  | "module"
  | "workflow"
  | "chain"
  | "factory"
  | "params"
  | "output"
  | "take"
  | "emit"
  | "code"
  | "unparsed";

export type EdgeDataflow = Dataflow | "unknown";

export interface CanvasPortView {
  readonly id: string;
  readonly label: string;
  /** The formatted type; null when nothing is known. */
  readonly type: string | null;
  /** The dataflow of the port's type, which gives its handle its shape; "unknown" when nothing is known (QA-12). */
  readonly dataflow: EdgeDataflow;
  /** On an expanded chain: the row (the step) the port sits on, counted from the first (F-308). */
  readonly row?: number;
}

/** One step of a chain: its operator and the ids of the ports on its row (F-308, UX-28). */
export interface CanvasStepView {
  readonly operator: string;
  readonly ports: readonly string[];
}

export interface CanvasNodeView {
  /** The projection's node id (the layout key, AR-11). */
  readonly id: string;
  readonly kind: GraphNodeKind;
  readonly appearance: CanvasAppearance;
  readonly shape: "card" | "pill";
  readonly title: string;
  readonly subtitle: string | null;
  /** The word the header strip shows beside the kind icon: process, module, operator, call, take ... (UX-21). */
  readonly kindWord: string;
  /** What follows the kind word in the strip: the registry name or the reason a call is not drawn as modelled. */
  readonly note: string | null;
  readonly badge: "typed" | null;
  /** A call of a resolved workflow or pipeline: double-click opens its canvas tab (F-307, UX-50). */
  readonly opens: boolean;
  readonly inputs: readonly CanvasPortView[];
  readonly outputs: readonly CanvasPortView[];
  readonly ariaLabel: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** The height of one port row, with or without labels. */
  readonly rowHeight: number;
  /** A chain's steps, whether it is drawn expanded or not; absent on every other node (F-308). */
  readonly steps?: readonly CanvasStepView[];
  /** Whether a chain is drawn as a card with a row per step (F-308, UX-28). */
  readonly expanded?: boolean;
}

export interface CanvasEdgeView {
  readonly id: string;
  readonly source: string;
  readonly sourcePort: string;
  readonly target: string;
  readonly targetPort: string;
  readonly dataflow: EdgeDataflow;
  readonly tooltip: string;
}

export interface CanvasView {
  readonly nodes: readonly CanvasNodeView[];
  readonly edges: readonly CanvasEdgeView[];
}

export interface CanvasViewOptions {
  readonly portLabels: boolean;
  /** Ids of the chains to draw expanded (F-308); ids that aren't chains are ignored. */
  readonly expanded?: ReadonlySet<string>;
}
