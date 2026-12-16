// What the Commit and push dialog shows (F-409): shared by the lazy dialog and its host, so the host needn't import the dialog chunk.
import type { PushResult, PushStep } from "@nf-builder/sources/github";
import type { PushPreparation } from "./push-flow";
import type { PushProblem } from "./push-messages";

export type PushPhase =
  | { readonly kind: "loading" }
  | {
      readonly kind: "ready";
      readonly prep: PushPreparation;
      /** Why the last push didn't happen, when the user is choosing another branch (F-409). */
      readonly problem?: PushProblem;
    }
  | {
      readonly kind: "pushing";
      readonly step: PushStep;
      readonly done: number;
      readonly total: number;
    }
  | {
      readonly kind: "done";
      readonly result: PushResult;
      /** Why the push couldn't be recorded locally, when it couldn't. */
      readonly unrecorded: string | null;
    }
  | {
      readonly kind: "failed";
      readonly problem: PushProblem;
      readonly prep: PushPreparation | null;
    };

/** The preparation a phase carries (ready, or failed after one), else null. */
export const prepOf = (p: PushPhase): PushPreparation | null =>
  p.kind === "ready" || p.kind === "failed" ? p.prep : null;
