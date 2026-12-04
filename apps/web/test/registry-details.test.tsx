import type { RegistryStatus } from "@nf-builder/engine";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RegistryDetailsView } from "../src/details/registry-details";

const status = (over: Partial<RegistryStatus> = {}): RegistryStatus => ({
  module: "nf-core/fastqc",
  path: "modules/nf-core/fastqc",
  version: "0.0.0-6d1763b",
  latest: "0.0.0-6d1763b",
  modified: false,
  update: null,
  updateBlock: null,
  tracked: true,
  nestedIn: null,
  copyBlock: null,
  upstream: "https://registry.nextflow.io/modules/nf-core/fastqc@0.0.0-6d1763b",
  snapshot: "ok",
  ...over,
});
const view = (
  s: RegistryStatus | "loading" | null,
  over: {
    readOnly?: boolean;
    onLocalCopy?: () => void;
    onUpdate?: (() => void) | null;
    copyBlock?: string | null;
  } = {},
) =>
  renderToStaticMarkup(
    <RegistryDetailsView
      module="nf-core/fastqc"
      status={s}
      readOnly={over.readOnly ?? false}
      onLocalCopy={"onLocalCopy" in over ? over.onLocalCopy : () => undefined}
      onUpdate={
        over.onUpdate === null
          ? undefined
          : (over.onUpdate ?? (() => undefined))
      }
      copyBlock={over.copyBlock ?? null}
    />,
  );

describe("F-506 registry details", () => {
  it("F-506 step 1 UX-32: version, upstream link (new tab, noopener), Modified locally, Update available", () => {
    const ok = view(status());
    expect(ok).toContain("Version 0.0.0-6d1763b");
    expect(ok).toContain(
      'href="https://registry.nextflow.io/modules/nf-core/fastqc@0.0.0-6d1763b"',
    );
    expect(ok).toContain('target="_blank"');
    expect(ok).toContain('rel="noopener noreferrer"');
    expect(ok).not.toContain("Modified locally");
    expect(ok).not.toContain("Update available");
    expect(ok).toContain("Make local copy");
    const edited = view(status({ modified: true }));
    expect(edited).toContain("Modified locally");
    const old = view(
      status({
        version: null,
        update: "0.0.0-new",
        upstream: "https://registry.nextflow.io/modules/nf-core/fastqc",
      }),
    );
    expect(old).toContain("Unknown version");
    expect(old).toContain("Update available: 0.0.0-new");
    expect(old).toContain(
      'href="https://registry.nextflow.io/modules/nf-core/fastqc"',
    );
  });

  it("F-506 UX-32: untracked, missing, live-only and unavailable snapshot states each say so; loading shows the link without a version", () => {
    expect(view(status({ version: null, tracked: false }))).toContain(
      "Unknown version (no .module-info)",
    );
    expect(view(status({ version: null, snapshot: "missing" }))).toContain(
      "Not in the registry snapshot",
    );
    expect(view(status({ version: null, snapshot: "live-only" }))).toContain(
      "Only in the live registry",
    );
    expect(view(status({ version: null, snapshot: "unavailable" }))).toContain(
      "Registry snapshot unavailable",
    );
    const loading = view("loading");
    expect(loading).toContain("Checking version");
    expect(loading).toContain(
      'href="https://registry.nextflow.io/modules/nf-core/fastqc"',
    );
    expect(view(null)).toContain(
      'href="https://registry.nextflow.io/modules/nf-core/fastqc"',
    );
  });

  it("F-506 F-703: no Make local copy button in read-only, and none without an action (a nested module)", () => {
    expect(view(status(), { readOnly: true })).not.toContain("Make local copy");
    expect(view(status(), { readOnly: true })).toContain(
      "registry.nextflow.io",
    );
    expect(view(status(), { onLocalCopy: undefined })).not.toContain(
      "Make local copy",
    );
  });

  it("F-506 FI-22: a copy block disables Make local copy and says why", () => {
    const why =
      "nf-core/fastqc is used by registry module nf-core/wrap; make a local copy of nf-core/wrap first.";
    const out = view(status(), { copyBlock: why });
    expect(out).toContain("Make local copy");
    expect(out).toMatch(
      /<button[^>]*disabled=""[^>]*data-action="make-local-copy"|<button[^>]*data-action="make-local-copy"[^>]*disabled=""/,
    );
    expect(out).toContain(why);
  });

  const older = {
    version: null,
    update: "0.0.0-new",
    upstream: "https://registry.nextflow.io/modules/nf-core/fastqc",
  };

  it("F-507 step 1 UX-32: Update to <latest> is rendered when canUpdate, and is absent in read-only and without an action", () => {
    const out = view(status(older));
    expect(out).toContain('data-action="update-registry-module"');
    expect(out).toContain("Update to 0.0.0-new");
    expect(view(status(older), { readOnly: true })).not.toContain(
      "update-registry-module",
    );
    expect(view(status(older), { onUpdate: null })).not.toContain(
      "update-registry-module",
    );
    expect(view(status())).not.toContain("update-registry-module");
  });

  it("F-507 step 2 UX-32: modified gives no Update button and the updateBlock note, in read-only too", () => {
    const why =
      "Modified locally: Update would discard the changes. Make a local copy to keep them.";
    for (const readOnly of [false, true]) {
      const out = view(status({ ...older, modified: true, updateBlock: why }), {
        readOnly,
      });
      expect(out).not.toContain("update-registry-module");
      expect(out).toContain(why);
    }
  });
});
