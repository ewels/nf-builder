// The samplesheet listing the Samplesheets page's tests build (F-721): each test gives what it is about.
import type { SamplesheetRow, SamplesheetsView } from "@nf-builder/engine";

export const viewOf = (
  over: Partial<SamplesheetsView> = {},
): SamplesheetsView => ({
  script: "main.nf",
  schema: "ok",
  linked: [],
  unlinked: [],
  params: [],
  files: [],
  ...over,
});

export const rowOf = (
  param: string,
  path: string | null,
  over: Partial<SamplesheetRow> = {},
): SamplesheetRow => ({
  param,
  value: path ?? "https://example.org/s.json",
  path,
  status: "ok",
  columns: 4,
  record: null,
  warnings: 0,
  suggestions: 0,
  ...over,
});
