// AddDocsPublishing (F-606, FI-43, ADR 0095): writes the docs files a project is missing and appends the Settings →
// Pages section to README.md. It never overwrites an existing file; the pack's data comes with the state.
import {
  type AddDocsPublishing,
  type DocsPublishing,
  type DocsPublishingPlan,
  planDocsPublishing,
  type TextPatch,
} from "@nf-builder/lang-core";
import type { EditState } from "../apply";
import { EditRefusal } from "../refusal";

const NOTHING = "Docs publishing is already set up. Nothing was changed.";

/** What adding docs publishing would do to the project as it is now. */
export function docsPublishingPlan(
  state: EditState,
  docs: DocsPublishing,
): DocsPublishingPlan {
  return planDocsPublishing((p) => state.model.file(p)?.source.text, docs);
}

export function addDocsPublishing(
  state: EditState,
  _command: AddDocsPublishing,
): TextPatch[] {
  const docs = state.docsPublishing;
  if (docs === undefined)
    throw new Error("the pack's docs-publishing files are not loaded");
  const plan = docsPublishingPlan(state, docs);
  if (plan.creates.length === 0 && plan.readme === null)
    throw new EditRefusal("invalid", NOTHING);
  const patches: TextPatch[] = plan.creates.map((f) => ({
    kind: "create",
    path: f.path,
    text: f.text,
  }));
  if (plan.readme !== null) {
    const before = state.model.file(plan.readme.path)?.source.text ?? "";
    // the new text keeps everything up to the trailing newlines, which the appended section replaces
    const keep = before.replace(/\n*$/, "").length;
    patches.push({
      kind: "edit",
      path: plan.readme.path,
      edits: [
        {
          start: keep,
          end: before.length,
          text: plan.readme.text.slice(keep),
        },
      ],
    });
  }
  return patches;
}
