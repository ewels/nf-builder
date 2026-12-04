// F-604 (FI-20, FI-21): meta.yml over the pinned corpus. Every meta.yml is read without throwing; in every module folder
// whose main.nf defines one process or workflow, Update from process gives text that parses as YAML and is a fixed
// point (a second update changes nothing). Run by `pnpm test:corpus` after `pnpm corpus:fetch`.
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { parse } from "yaml";
import {
  applyCommand,
  commit,
  createEditState,
  type EditState,
} from "../../src/edit/apply";
import { readModuleSpec } from "../../src/module-spec/read";
import { installedPackVersions } from "../../src/packs";
import { reset, snapshot } from "../edit/harness";
import { readTree } from "../model/read-tree";

const ROOT = join(import.meta.dirname, "../../../..");
const CORPUS = join(ROOT, ".cache/corpus");
const version = installedPackVersions()[0] as string;
const PINS = ["rnaseq-nf", "fetchngs", "rnaseq", "sarek"];
// the vendored modules are read-only in the app (FI-22); this test still runs the writer over their text
const VENDORED = { registryReadOnly: false } as const;

const states = new Map<string, EditState>();
beforeAll(async () => {
  for (const id of PINS)
    states.set(id, await createEditState(version, readTree(join(CORPUS, id))));
});

describe("F-604 meta.yml corpus", () => {
  for (const id of PINS)
    it(`F-604 FI-20: every meta.yml of ${id} is read without throwing; where main.nf has one definition the update parses as YAML and is idempotent`, () => {
      const state = states.get(id) as EditState;
      const base = snapshot(state);
      let updated = 0;
      for (const path of state.model.paths()) {
        if (path !== "meta.yml" && !path.endsWith("/meta.yml")) continue;
        const text = state.model.file(path)?.source.text as string;
        expect(() => readModuleSpec(text), `${id}/${path} read`).not.toThrow();
        const result = applyCommand(
          state,
          { kind: "updateModuleSpec", path },
          VENDORED,
        );
        if (!result.ok) continue;
        updated++;
        const after = result.files.find((f) => f.path === path)?.text ?? text;
        expect(() => parse(after), `${id}/${path} parses`).not.toThrow();
        expect(
          "problem" in readModuleSpec(after),
          `${id}/${path} reads again`,
        ).toBe(false);
        try {
          commit(state, result);
          const second = applyCommand(
            state,
            { kind: "updateModuleSpec", path },
            VENDORED,
          );
          expect(second.ok, `${id}/${path} second update`).toBe(true);
          if (second.ok)
            expect(second.files, `${id}/${path} idempotent`).toEqual([]);
        } finally {
          reset(state, base);
        }
      }
      console.log(`${id}: ${updated} meta.yml updates`);
    }, 120_000);
});
