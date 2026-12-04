// F-306 (UX-41, LA-10, LA-21): the legacy Configure form over the pinned corpus. Every legacy process of every pin reads
// into a form; an unchanged form applies as no edit; with every input and output line written afresh from its row (the
// rows marked new), the result parses to the same inputs and outputs the process had. Run by `pnpm test:corpus` after
// `pnpm corpus:fetch`.
import { join } from "node:path";
import type {
  LegacyProcess,
  LegacyProcessForm,
  ScriptSourceFile,
} from "@nf-builder/lang-core";
import { beforeAll, describe, expect, it } from "vitest";
import {
  applyCommand,
  commit,
  createEditState,
  type EditState,
} from "../../src/edit/apply";
import { legacyProcessForm } from "../../src/form/read-legacy";
import { installedPackVersions } from "../../src/packs";
import { reset, snapshot } from "../edit/harness";
import { structure } from "../edit/structure";
import { readTree } from "../model/read-tree";

const ROOT = join(import.meta.dirname, "../../../..");
const CORPUS = join(ROOT, ".cache/corpus");
const version = installedPackVersions()[0] as string;
const PINS = ["rnaseq-nf", "fetchngs", "rnaseq", "sarek"];

/** A line's named options are written `options`, then `emit`, `optional` and `topic`: the same arguments in another order. */
function sameOrder(node: unknown): unknown {
  if (Array.isArray(node)) {
    const mapped = node.map(sameOrder);
    const named = (n: unknown): string | null =>
      (n as { kind?: string; name?: { name?: string } })?.kind ===
      "NamedArgument"
        ? ((n as { name: { name: string } }).name.name ?? "")
        : null;
    return mapped.some((n) => named(n) !== null)
      ? [
          ...mapped.filter((n) => named(n) === null),
          ...mapped
            .filter((n) => named(n) !== null)
            .sort((a, b) =>
              (named(a) as string).localeCompare(named(b) as string),
            ),
        ]
      : mapped;
  }
  if (typeof node !== "object" || node === null) return node;
  return Object.fromEntries(
    Object.entries(node).map(([k, v]) => [k, sameOrder(v)]),
  );
}

const states = new Map<string, EditState>();
beforeAll(async () => {
  for (const id of PINS)
    states.set(id, await createEditState(version, readTree(join(CORPUS, id))));
});

/** The pins' vendored modules are read-only in the app (FI-22); this test still runs the form writers over their text. */
const VENDORED = { registryReadOnly: false } as const;

/** Every legacy process of the pin, with its file. */
function legacyProcesses(state: EditState) {
  return state.model.paths().flatMap((path) => {
    const model = state.model.file(path);
    if (model?.source.language !== "nextflow") return [];
    return [...model.declarations.entries()].flatMap(
      ([name, { declaration }]) =>
        declaration.kind === "Process" && !declaration.typed
          ? [{ path, name, declaration: declaration as LegacyProcess }]
          : [],
    );
  });
}

describe("F-306 legacy form corpus", () => {
  for (const id of PINS)
    it(`F-306 UX-41 LA-10: every legacy process of ${id} reads into a form, an unchanged form is no edit, and its lines rewritten from their rows parse to the same lines`, () => {
      const state = states.get(id) as EditState;
      const base = snapshot(state);
      const found = legacyProcesses(state);
      let rewritten = 0;
      for (const { path, name, declaration } of found) {
        const file = state.model.file(path)?.source as ScriptSourceFile;
        const form = legacyProcessForm(file, declaration, state.catalogue);
        const same = applyCommand(
          state,
          { kind: "updateDeclaration", path, name, form },
          VENDORED,
        );
        expect(same.ok, `${id}/${path} ${name} unchanged`).toBe(true);
        if (same.ok) expect(same.files, `${id}/${name} no edit`).toEqual([]);
        // every line written afresh from its row: a trailing space in its options makes it changed, and the line is
        // written from the row (the origin stays, so no caller changes)
        const fresh: LegacyProcessForm = {
          ...form,
          inputs: form.inputs.map((r) =>
            r.kind === "qualified" ? { ...r, options: `${r.options} ` } : r,
          ),
          outputs: form.outputs.map((r) =>
            r.kind === "qualified" ? { ...r, options: `${r.options} ` } : r,
          ),
        };
        if (
          fresh.inputs.every((r) => r.kind !== "qualified") &&
          fresh.outputs.every((r) => r.kind !== "qualified")
        )
          continue;
        const result = applyCommand(
          state,
          { kind: "updateDeclaration", path, name, form: fresh },
          VENDORED,
        );
        // no call or reader changes, so nothing may refuse
        expect(
          result.ok ? "" : result.message,
          `${id}/${path} ${name} applies`,
        ).toBe("");
        if (!result.ok) continue;
        commit(state, result);
        const after = state.model.file(path)?.declarations.get(name)
          ?.declaration as LegacyProcess;
        expect(after.typed, `${id}/${name} stays legacy`).toBe(false);
        expect(
          sameOrder(structure(after.inputs)),
          `${id}/${path} ${name} inputs`,
        ).toEqual(sameOrder(structure(declaration.inputs)));
        expect(
          sameOrder(structure(after.outputs)),
          `${id}/${path} ${name} outputs`,
        ).toEqual(sameOrder(structure(declaration.outputs)));
        rewritten += 1;
        reset(state, base);
      }
      expect(found.length, `${id} has legacy processes`).toBeGreaterThan(0);
      expect(rewritten, `${id} rewrote some`).toBeGreaterThan(0);
    });
});
