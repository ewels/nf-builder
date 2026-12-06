import {
  type DocsPublishing,
  type LanguagePack,
  type TemplateInfo,
  type TemplateSet,
  withDocsPublishing,
} from "@nf-builder/lang-core";
import { applyCommand, commit, createEditState } from "./edit/apply";
import { parseFile } from "./model/file-model";
import type { TextFile } from "./model/project";
import { perPack } from "./packs";

/** A template as its card shows it (F-712, UX-60): its own file count, without the docs or metro options, and the processes its `.nf` files define. */
export interface TemplateCard extends TemplateInfo {
  readonly files: number;
  readonly processes: number;
}

/** What the new-project dialog needs (F-203): the template ids, names and descriptions, with no file text. */
export interface TemplateList {
  readonly version: string;
  readonly blank: TemplateInfo;
  readonly templates: readonly TemplateCard[];
}

/** The installed pack's templates for a version, memoised per pack; a rejected load is retried. */
export const loadTemplateSet = /* @__PURE__ */ perPack(
  (pack): Promise<TemplateSet> => pack.loadTemplates(),
);

const info = ({ id, name, description }: TemplateInfo): TemplateInfo => ({
  id,
  name,
  description,
});

/** The cards of the pack's templates, counted once per pack: the processes are parsed with the pack's parser. */
const templateCards = /* @__PURE__ */ perPack(
  async (pack): Promise<readonly TemplateCard[]> => {
    const [set, parser] = await Promise.all([
      loadTemplateSet(pack.version, [pack]),
      pack.loadParser(),
    ]);
    return set.templates.map((template) => {
      let processes = 0;
      for (const { path, text } of template.files) {
        if (!path.endsWith(".nf")) continue;
        const { declarations } = parseFile(path, text, parser, pack.includes);
        for (const { declaration } of declarations.values())
          if (declaration.kind === "Process") processes++;
      }
      return {
        ...info(template),
        files: template.files.length,
        processes,
      };
    });
  },
);

export async function templateList(
  version: string,
  packs?: readonly LanguagePack[],
): Promise<TemplateList> {
  const set = await loadTemplateSet(version, packs);
  return {
    version,
    blank: info(set.blank),
    templates: await templateCards(version, packs),
  };
}

/** A template id that means "the pack's blank template", so a caller needn't know its id (F-203, ADR 0047). */
export const BLANK_TEMPLATE = "@blank";

/** The pack's docs-publishing files and README section (F-606, ADR 0095). */
export async function docsPublishingFor(
  version: string,
  packs?: readonly LanguagePack[],
): Promise<DocsPublishing> {
  return (await loadTemplateSet(version, packs)).docsPublishing;
}

/** One template's files, sorted by path. `BLANK_TEMPLATE` is the pack's blank template. With `publishDocs` the docs files are added and the README section appended (F-606); with `metroMap` then the map, `manifest.diagram` and the README embed (F-607, FI-50, FI-53). Rejects for an unknown id, naming the id and the version. */
export async function templateFiles(
  version: string,
  id: string,
  packs?: readonly LanguagePack[],
  options: { publishDocs?: boolean; metroMap?: boolean } = {},
): Promise<readonly TextFile[]> {
  const set = await loadTemplateSet(version, packs);
  const found =
    id === BLANK_TEMPLATE
      ? set.blank
      : [set.blank, ...set.templates].find((t) => t.id === id);
  if (!found) {
    throw new Error(`No template "${id}" for Nextflow ${version}`);
  }
  const files = found.files.map(({ path, text }) => ({ path, text }));
  const withDocs =
    options.publishDocs === true
      ? withDocsPublishing(files, set.docsPublishing)
      : files;
  return options.metroMap === true ? withMetroMap(version, withDocs) : withDocs;
}

/** The files with `addMetroMap` applied to them, sorted by path. */
async function withMetroMap(
  version: string,
  files: readonly TextFile[],
): Promise<readonly TextFile[]> {
  const state = await createEditState(version, files);
  const result = applyCommand(state, { kind: "addMetroMap" });
  if (!result.ok)
    throw new Error(`The metro map can't be added: ${result.message}`);
  commit(state, result);
  return state.model
    .paths()
    .flatMap((path) => {
      const text = state.model.file(path)?.source.text;
      return text === undefined ? [] : [{ path, text }];
    })
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}
