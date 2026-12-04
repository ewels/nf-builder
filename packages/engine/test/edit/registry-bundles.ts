import { readFileSync } from "node:fs";
import type { BundleFiles, SnapshotModuleBundle } from "@nf-builder/lang-core";

const root = new URL(
  "../../../../tools/registry-snapshot/test/fixtures/expected/registry/modules/",
  import.meta.url,
);

export const FIXTURE_VERSIONS: Record<string, string> = {
  "nf-core/fastqc": "0.0.0-6d1763b",
  "nf-core/bam_applybqsr": "0.0.0-df69bf6",
  "nf-core/gatk4/applybqsr": "0.0.0-6d1763b",
  "nf-core/samtools/merge": "0.0.0-df69bf6",
};

const rawOf = (name: string): SnapshotModuleBundle =>
  JSON.parse(
    readFileSync(
      new URL(`${name}/${FIXTURE_VERSIONS[name]}.json`, root),
      "utf8",
    ),
  ) as SnapshotModuleBundle;

/** The name the fixture bundle's main.nf defines, as the index gives it. */
export const componentOf = (name: string): string =>
  rawOf(name).component as string;

/** The fixture snapshot's bundle for `name`, as the page would pass it with the pinned requires resolved. */
export function bundleOf(name: string): BundleFiles {
  const version = FIXTURE_VERSIONS[name] as string;
  const raw = JSON.parse(
    readFileSync(new URL(`${name}/${version}.json`, root), "utf8"),
  ) as SnapshotModuleBundle;
  return {
    name,
    version,
    files: raw.files,
    requires: raw.requires.map((r) => bundleOf(r.name)),
  };
}

/** The text of one file of a fixture bundle. */
export const fixtureText = (name: string, path: string): string =>
  (bundleOf(name).files.find((f) => f.path === path) as { text: string }).text;
